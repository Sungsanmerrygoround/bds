// 실거래(매매·전월세) 수집: backfill · daily · refresh, 그리고 DB 없이 결과만 보는 --dry
import { randomUUID } from "node:crypto";
import { formatEok } from "../../lib/format";
import { monthsBetween, recentMonths } from "../../lib/range";
import { isJeonse } from "../../lib/stats";
import type { Args } from "../args";
import { check, chunks, getSettingNum, loadRegions, selectAll, serviceClient, type Db } from "../db";
import { FatalApiError, type CallCounter } from "../http";
import { fetchMonth, type Kind, type RawItem } from "../molit";
import { normalizeRents, normalizeTrades, type Normalized, type Region, type RentRow, type TradeRow } from "../normalize";
import { annotateError } from "../runlog";
import { storeMonth, upsertComplexes } from "../store";

/** 종류에 맞는 정규화 */
const normalize = (kind: Kind, items: RawItem[], regions: Region[], lawd: string, ym: string) =>
  kind === "trade" ? normalizeTrades(items, regions, lawd, ym) : normalizeRents(items, regions, lawd, ym);

// ---------- --dry 출력 ----------

function printSummary(kind: Kind, lawd: string, ym: string, fetched: number, n: Normalized<unknown>) {
  console.log(`\n[${kind}] ${lawd} ${ym}: API ${fetched}건 → 저장 대상 ${n.rows.length}건, 55㎡ 미만 제외 ${n.skipped.small_area}건, 단지 ${n.complexes.length}개`);
}

const nameOf = (n: Normalized<unknown>, aptSeq: string) => n.complexes.find((c) => c.apt_seq === aptSeq)?.apt_nm;

function printTrades(n: Normalized<TradeRow>) {
  const t = n.rows;
  const cancelled = t.filter((r) => r.is_cancelled).length;
  const direct = t.filter((r) => r.dealing_type === "직거래").length;
  const dupes = t.filter((r) => !r.trade_key.endsWith("#1")).length;
  console.log(`  해제 ${cancelled}건 / 직거래 ${direct}건 / 동일 키 중복(#2 이상) ${dupes}건`);
  for (const r of t.slice(0, 5)) {
    console.log(`  ${r.deal_date} ${nameOf(n, r.apt_seq)} ${r.exclu_area}㎡ ${r.floor}층 ${formatEok(r.price_man)} ${r.dealing_type ?? ""}${r.is_cancelled ? " [해제 " + r.cancel_date + "]" : ""}  key=${r.trade_key}`);
  }
}

function printRents(n: Normalized<RentRow>) {
  const t = n.rows;
  const jeonse = t.filter(isJeonse).length;
  console.log(`  전세 ${jeonse}건 / 월세 ${t.length - jeonse}건`);
  for (const r of t.slice(0, 5)) {
    console.log(`  ${r.deal_date} ${nameOf(n, r.apt_seq)} ${r.exclu_area}㎡ ${r.floor}층 보증금 ${formatEok(r.deposit_man)} 월 ${r.monthly_rent_man}만 ${r.contract_type ?? ""}`);
  }
}

/** 주간 재수집 범위: N~M개월 전 계약월 (daily가 다시 받는 최근 달은 뺀다) */
async function refreshMonths(db: Db): Promise<string[]> {
  const from = await getSettingNum(db, "refresh_months_from", 3);
  const to = await getSettingNum(db, "refresh_months_to", 8);
  return recentMonths(to + 1).slice(0, to - from + 1);
}

/** 실거래 API가 자료를 주는 첫 계약월 (2026-12-14 확인: 그 전 달은 0건) */
export const API_START: Record<Kind, string> = { trade: "200601", rent: "201101" };

export interface DealTask {
  lawd: string;
  ym: string;
  kind: Kind;
}

/**
 * 받을 (지역, 달, 종류) 순서.
 * backfill은 최근 달부터 모든 지역을 채운다 — 호출 한도(API별 하루 약 1만 회)로 며칠에 나눠 받는 동안에도 최근 자료부터 화면에 쓸 수 있게.
 * 그 밖(daily·refresh)은 지역마다 달 순서대로.
 */
export function orderTasks(job: Args["job"], lawdCodes: string[], months: string[], kinds: Kind[]): DealTask[] {
  const tasks: DealTask[] = [];
  if (job === "backfill") {
    for (const ym of [...months].reverse()) for (const lawd of lawdCodes) for (const kind of kinds) tasks.push({ lawd, ym, kind });
  } else {
    for (const lawd of lawdCodes) for (const ym of months) for (const kind of kinds) tasks.push({ lawd, ym, kind });
  }
  return tasks.filter((t) => t.ym >= API_START[t.kind]);
}

async function dealTasks(db: Db, args: Args, lawdCodes: string[], months: string[]): Promise<DealTask[]> {
  const tasks = orderTasks(args.job, lawdCodes, months, args.kinds);
  if (!args.resume) return tasks;
  if (args.job !== "backfill") throw new Error("--resume 은 backfill 에서만 씁니다");
  const done = await selectAll<{ source: string; lawd_cd: string; deal_ymd: string }>(
    (a, b) => db.from("ingest_runs").select("source, lawd_cd, deal_ymd")
      .eq("job", "backfill").eq("status", "ok").in("source", args.kinds).in("lawd_cd", lawdCodes)
      .order("id").range(a, b),
    "이전 backfill 기록",
  );
  const key = (kind: string, lawd: string, ym: string) => `${kind}|${lawd}|${ym}`;
  const doneKeys = new Set(done.map((r) => key(r.source, r.lawd_cd, r.deal_ymd)));
  return tasks.filter((t) => !doneKeys.has(key(t.kind, t.lawd, t.ym)));
}

export async function runDry(args: Args) {
  if (!args.lawd || !args.from) throw new Error("--dry 에는 --lawd 와 --from 이 필요합니다");
  const counter: CallCounter = { calls: 0 };
  const months = monthsBetween(args.from, args.to ?? args.from);
  for (const lawd of args.lawd) {
    // DB 없이: 법정동 필터 없는 임시 region (창곡동 제외 등은 실제 실행에서 적용됨)
    const regions: Region[] = [{ id: 0, lawd_cd: lawd, include_dongs: [], exclude_dongs: [], supply_address_patterns: [] }];
    for (const ym of months) {
      for (const kind of args.kinds) {
        const items = await fetchMonth(kind, lawd, ym, counter);
        if (kind === "trade") {
          const n = normalizeTrades(items, regions, lawd, ym);
          printSummary(kind, lawd, ym, items.length, n);
          printTrades(n);
        } else {
          const n = normalizeRents(items, regions, lawd, ym);
          printSummary(kind, lawd, ym, items.length, n);
          printRents(n);
        }
      }
    }
  }
  console.log(`\nAPI 호출 ${counter.calls}회`);
}

export async function runDeals(args: Args) {
  const db = serviceClient();
  const batchId = randomUUID();
  const counter: CallCounter = { calls: 0 };
  const allRegions = await loadRegions(db);
  const regions = allRegions.filter((r) => r.is_active);
  const lawdCodes = [...new Set(regions.map((r) => r.lawd_cd))].filter((c) => !args.lawd || args.lawd.includes(c));

  const months =
    args.from ? monthsBetween(args.from, args.to ?? args.from)
    : args.job === "daily" ? recentMonths(await getSettingNum(db, "daily_lookback_months", 3))
    : args.job === "refresh" ? await refreshMonths(db)
    : recentMonths(36);

  console.log(`[${args.job}] batch=${batchId} 지역 ${lawdCodes.join(",")} / ${months[0]}~${months.at(-1)} / ${args.kinds.join("+")}`);
  const tasks = await dealTasks(db, args, lawdCodes, months);
  console.log(`  받을 (지역·달·종류) ${tasks.length}개${args.resume ? " (이전 backfill에서 성공한 것 제외)" : ""}`);
  const changedTradeIds: number[] = [];
  let errors = 0;

  // 반복 중에 치명 오류(키 오류·호출 한도·DB 오류)로 던져도 이미 저장한 거래의 판단은 하고 나서 다시 던진다
  let failure: unknown = null;
  try {
    for (const { lawd, ym, kind } of tasks) {
      const run = check(
        await db.from("ingest_runs")
          .insert({ batch_id: batchId, job: args.job, source: kind, lawd_cd: lawd, deal_ymd: ym })
          .select("id").single(),
        "ingest_runs insert",
      ) as { id: number };
      const callsBefore = counter.calls;
      try {
        const items = await fetchMonth(kind, lawd, ym, counter);
        const n = normalize(kind, items, regions, lawd, ym);
        await upsertComplexes(db, n.complexes, kind);
        const r = await storeMonth(db, kind, lawd, ym, n.rows);
        if (kind === "trade") changedTradeIds.push(...r.changedIds);
        const skipped = n.skipped.small_area + n.skipped.out_of_region;
        check(await db.from("ingest_runs").update({
          status: "ok", finished_at: new Date().toISOString(),
          fetched: items.length, skipped, upserted: r.upserted, inserted: r.inserted,
          marked_missing: r.markedMissing, api_calls: counter.calls - callsBefore,
          error: r.missingGuardTripped ? "기존 행 20% 이상이 응답에서 사라져 missing 처리를 건너뜀" : null,
        }).eq("id", run.id), "ingest_runs update");
        console.log(`  ${kind} ${lawd} ${ym}: 응답 ${items.length} / 저장 ${r.upserted} (신규 ${r.inserted}) / 제외 ${skipped} / missing ${r.markedMissing}${r.missingGuardTripped ? " ⚠가드" : ""}`);
      } catch (e) {
        errors++;
        const msg = (e as Error).message;
        console.error(`  ✗ ${kind} ${lawd} ${ym}: ${msg}`);
        annotateError(`${kind} ${lawd} ${ym}: ${msg}`);
        await db.from("ingest_runs").update({
          status: "error", finished_at: new Date().toISOString(),
          api_calls: counter.calls - callsBefore, error: msg,
        }).eq("id", run.id);
        if (e instanceof FatalApiError) throw e; // 키 오류·호출 한도 초과: 계속해도 의미 없음
      }
    }
  } catch (e) {
    failure = e;
  }

  // 이벤트: 백필은 기준선이라 판단하지 않음. daily에서만 새로 들어온/바뀐 거래를 판단.
  // 메모리의 이번 실행 목록만 쓰면, 저장 후 판단 전에 끊긴 실행의 거래가 다음 실행에서는 '기존 행'이라 영원히 빠진다(감사 M1).
  // 그래서 최근 3일 안에 처음 본 거래도 함께 넘긴다. detect_events는 (거래, 종류)마다 on conflict do nothing이라 다시 넘겨도 중복이 없다.
  // 단 이번에 받은 달의 거래만: 같은 3일 안에 backfill로 처음 들어온 과거 거래(수도권 로컬 DB는 수백만 건)는 판단하지 않는 기준선이다.
  const validity = check(await db.rpc("refresh_event_validity"), "refresh_event_validity") as number;
  let created = 0;
  if (args.job === "daily") {
    const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
    const recent = await selectAll<{ id: number }>(
      (a, b) => db.from("apt_trades").select("id").gte("first_seen_at", since).gte("deal_date", `${months[0].slice(0, 4)}-${months[0].slice(4)}-01`).order("id").range(a, b),
      "최근 수집 거래",
    );
    const ids = [...new Set([...changedTradeIds, ...recent.map((r) => r.id)])];
    for (const part of chunks(ids, 1000)) {
      created += check(await db.rpc("detect_events", { p_trade_ids: part }), "detect_events") as number;
    }
  }
  if (created > 0) {
    await db.from("ingest_runs").insert({
      batch_id: batchId, job: args.job, source: "trade", status: "ok",
      finished_at: new Date().toISOString(), events_created: created,
    });
  }
  console.log(`\n완료: API 호출 ${counter.calls}회, 오류 ${errors}건, 이벤트 신규 ${created}건, 유효성 갱신 ${validity}건`);
  if (failure) throw failure;
  if (errors > 0) process.exitCode = 1;
}
