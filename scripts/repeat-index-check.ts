// 같은 단지 반복 거래 지수를 운영 반영 전에 실제 데이터로 확인한다 (운영 DB는 건드리지 않음).
//   npx tsx scripts/repeat-index-check.ts [백업 폴더] [--dump 파일.json]   (기본: 가장 최근 백업)
//   --dump: 계산한 BMN 지수(그룹·면적대별)를 repeat_index_monthly 행 모양으로 저장 (화면 확인용)
// 백업을 PGlite에 복원(마이그레이션 22 포함) → 그룹 × 면적대마다 BMN·중위 연쇄·저층 제외 BMN을 계산 →
// 부동산원 주간 매매지수(월말 주 값)와 월간 변화의 방향·상관, 누적 변화를 비교하고, 기존 월별 중위가와도 견준다.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_START, partialFromYm } from "../lib/range";
import { repeatIndex, type PairGroup, type RepeatMethod } from "../lib/repeatIndex";
import { latestBackup, restoreIntoPglite } from "./db-backup";

type Series = (number | null)[];

async function main() {
  const argv = process.argv.slice(2);
  const di = argv.indexOf("--dump");
  const dumpTo = di >= 0 ? argv[di + 1] : undefined;
  const pos = argv.filter((a, i) => !a.startsWith("--") && (di < 0 || i !== di + 1));
  const dir = pos[0] ?? latestBackup();
  const dump: { group_id: number; area_band: number; ym: string; value: number | null; pairs: number }[] = [];
  const started = Date.now();
  const { db } = await restoreIntoPglite(dir);
  console.log(`복원: ${dir} (${((Date.now() - started) / 1000).toFixed(0)}초)\n`);

  // 비교안: 1~2층 거래를 아예 뺀 쌍 (저층 할인이 섞이는지). 함수 본문을 복사해 조건 한 줄만 더한다
  // 함수를 마지막으로 정의한 마이그레이션에서 복사한다 (22번 뒤에 23번이 규칙을 바꿨다)
  const migDir = join(__dirname, "..", "supabase", "migrations");
  const mig = readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(join(migDir, f), "utf8"))
    .filter((t) => /create (or replace )?function repeat_sale_pairs\(/.test(t)).at(-1)!;
  const start = mig.search(/create (or replace )?function repeat_sale_pairs\(/);
  const body = mig.slice(start, mig.indexOf("$$;", start) + 3)
    .replace(/create (or replace )?function repeat_sale_pairs\(/, "create function repeat_sale_pairs_nolow(")
    .replace("and a.is_direct is not true", "and a.is_direct is not true and coalesce(a.floor, 99) > 2");
  await db.exec(body);

  const groups = (await db.query<{ id: number; name: string }>("select id, name from region_groups order by sort_order")).rows;
  const partial = partialFromYm();
  const pairsOf = async (fn: string, g: number, band: number | null): Promise<PairGroup[]> =>
    (await db.query<{ ym_prev: string; ym: string; log_ratios: number[] }>(
      `select ym_prev, ym, array_agg(log_ratio order by log_ratio) log_ratios from ${fn}($1, $2, $3) group by 1, 2 order by 2, 1`,
      [g, band, DATA_START])).rows;

  const report: string[][] = [];
  for (const g of groups) {
    // 부동산원: 구마다 월말 주 값, 구가 둘이면 첫 공통 달로 맞춘 뒤 평균
    const w = (await db.query<{ region_id: number; ym: string; value: string }>(
      `select p.region_id, to_char(p.week_date, 'YYYYMM') ym, p.value::text value
       from price_index_weekly p join regions r on r.id = p.region_id
       where r.group_id = $1 and p.kind = 'sale' order by p.week_date`, [g.id])).rows;
    const rebMonth = new Map<number, Map<string, number>>();
    for (const r of w) {
      const m = rebMonth.get(r.region_id) ?? new Map();
      m.set(r.ym, Number(r.value));
      rebMonth.set(r.region_id, m);
    }

    for (const band of [null, 59, 84] as const) {
      const label = `${g.name} ${band ?? "전체"}`;
      const runs: [string, PairGroup[], RepeatMethod][] = [];
      const pg = await pairsOf("repeat_sale_pairs", g.id, band);
      runs.push(["BMN", pg, "bmn"], ["중위 연쇄", pg, "chain"], ["BMN 저층 제외", await pairsOf("repeat_sale_pairs_nolow", g.id, band), "bmn"]);

      const bmnPts = repeatIndex(pg, "bmn", partial);
      for (const p of bmnPts) dump.push({ group_id: g.id, area_band: band ?? 0, ym: p.ym, value: p.value, pairs: p.pairs });
      const months = bmnPts.map((p) => p.ym).filter((ym) => ym < partial);
      const reb = avgRebased([...rebMonth.values()].map((m) => months.map((ym) => m.get(ym) ?? null)));
      const med = (await db.query<{ ym: string; trade_median: number | null }>(
        "select ym, trade_median from trend_monthly($1, $2, $3, $4)", [g.id, band, months[0], months.at(-1)])).rows;
      const medMap = new Map(med.map((r) => [r.ym, r.trade_median]));
      const median = months.map((ym) => medMap.get(ym) ?? null);

      const rowsFor = (name: string, s: Series) => {
        const c = compare(s, reb);
        report.push([label, name, `${c.n}`, pct(c.sign), c.corr1.toFixed(2), c.corr3.toFixed(2), cum(s, 12), cum(reb, 12), cum(s, 36), cum(reb, 36), c.vol.toFixed(2)]);
      };
      for (const [name, pairs, method] of runs) {
        const pts = repeatIndex(pairs, method, partial);
        const byYm = new Map(pts.map((p) => [p.ym, p.value]));
        rowsFor(name, months.map((ym) => byYm.get(ym) ?? null));
      }
      rowsFor("월별 중위가", median);

      if (g.name === "영통" && band === 84) {
        const pts = new Map(repeatIndex(pg, "bmn", partial).map((p) => [p.ym, p]));
        console.log("영통 84㎡, 2025-04~08: 중위가 vs 같은 단지 지수(BMN)");
        for (const ym of ["202504", "202505", "202506", "202507", "202508"]) {
          const p = pts.get(ym)!;
          console.log(`  ${ym}  중위 ${(medMap.get(ym)! / 10000).toFixed(2)}억  지수 ${p.value?.toFixed(1)}  쌍 ${p.pairs}`);
        }
        console.log("");
      }
    }
  }
  const head = ["지역·면적", "방식", "달", "방향 일치", "상관(1개월)", "상관(3개월)", "12개월 누적", "R-ONE 12개월", "36개월 누적", "R-ONE 36개월", "월 변동(표준편차 %)"];
  console.log(`| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|`);
  for (const r of report) console.log(`| ${r.join(" | ")} |`);
  if (dumpTo) writeFileSync(dumpTo, JSON.stringify(dump));
  console.log(`\n집계 중인 달(${partial}~)은 뺐다. 방향 일치·상관은 두 지수 모두 값이 있는 달의 월간(3개월) 로그 변화로 계산.`);
  await db.close();
}

/** 구마다 첫 공통 달 = 100으로 맞춘 뒤 평균 */
function avgRebased(list: Series[]): Series {
  if (list.length === 0) return [];
  const n = list[0].length;
  const b = [...Array(n).keys()].find((k) => list.every((s) => s[k] != null));
  if (b == null) return new Array(n).fill(null);
  return [...Array(n).keys()].map((k) => (list.every((s) => s[k] != null) ? list.reduce((a, s) => a + (s[k]! / s[b]!) * 100, 0) / list.length : null));
}

function changes(s: Series, lag: number): Series {
  return s.map((v, k) => (k < lag || v == null || s[k - lag] == null ? null : Math.log(v / s[k - lag]!)));
}

function compare(a: Series, b: Series) {
  const pairsOf = (x: Series, y: Series) => x.map((v, k) => [v, y[k]] as const).filter(([p, q]) => p != null && q != null) as [number, number][];
  const p1 = pairsOf(changes(a, 1), changes(b, 1));
  const p3 = pairsOf(changes(a, 3), changes(b, 3));
  const sign = p1.filter(([x, y]) => Math.sign(x) === Math.sign(y)).length / Math.max(1, p1.length);
  const a1 = changes(a, 1).filter((v): v is number => v != null);
  const mean = a1.reduce((s, v) => s + v, 0) / Math.max(1, a1.length);
  const vol = 100 * Math.sqrt(a1.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, a1.length - 1));
  return { n: p1.length, sign, corr1: corr(p1), corr3: corr(p3), vol };
}

function corr(p: [number, number][]): number {
  const n = p.length;
  if (n < 3) return NaN;
  const mx = p.reduce((s, [x]) => s + x, 0) / n, my = p.reduce((s, [, y]) => s + y, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of p) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
/** 마지막 값 있는 달 기준 n개월 전 대비 누적 변화 */
function cum(s: Series, n: number): string {
  const last = s.findLastIndex((v) => v != null);
  if (last < n || s[last - n] == null) return "-";
  return `${((s[last]! / s[last - n]! - 1) * 100).toFixed(1)}%`;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
