import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CompareCharts } from "../_components/CompareCharts";
import { PeriodOptions } from "../_components/FilterPresets";
import { Dimmed, FilterScope, OptionList, ParamSelect, RailLayout } from "../_components/Filters";
import { GapChart } from "../_components/GapChart";
import { inputCls, outlineLinkCls } from "../_components/styles";
import { Badge, Card, EmptyRow } from "../_components/ui";
import { getFavorites } from "@/lib/favorites";
import { formatCount, formatEok, formatPct, formatYm, shortDate, shortYm, signedPct } from "@/lib/format";
import { groupColor } from "@/lib/groups";
import { isAptSeq, paramStr, searchParam } from "@/lib/params";
import { getComplexes, getComplexInfo, getComplexRents, getComplexTrades, searchComplexes, type Complex, type ComplexInfo, type ComplexRent, type ComplexTrade } from "@/lib/queries";
import { addMonths, currentYm, DATA_START, lastCompleteYm, minYm, monthsBetween, partialIndex, rangeLabel, resolveRange, ymOfDate } from "@/lib/range";
import { isJeonse, isNewContract, jeonseRatio, pctChange, rollingMedian } from "@/lib/stats";
import { areaCounts, defaultArea, gapOf, peakOf, perPyeong } from "@/lib/versus";

// 단지 A·B 1:1 비교. 전용면적은 단지마다 따로 고른다 (평형이 다르면 3.3㎡당 가격으로 비교).
// 단지는 한 달 거래가 적어 가격은 모두 '그 달 포함 최근 3개월 거래의 중위값'이고, 전세는 갱신 계약을 뺀다.

const SIDES = ["a", "b"] as const;
type Side = (typeof SIDES)[number];
const DEALS = 10;

export const metadata: Metadata = { title: "단지 비교" };

/** 한쪽 단지의 화면 값 */
function summarize(trades: ComplexTrade[], rents: ComplexRent[], areaParam: string | undefined, histMonths: string[], lastDone: string) {
  const validTrades = trades.filter((r) => !r.is_cancelled && !r.missing_since);
  const jeonseAll = rents.filter((r) => isJeonse(r) && isNewContract(r));
  const counts = areaCounts(validTrades);
  // 매매가 한 건도 없는 단지(입주 초기 등)는 전세 면적으로 고른다
  const areas = counts.length ? counts : areaCounts(jeonseAll);
  const area = areas.find((c) => String(c.area) === areaParam)?.area ?? defaultArea(areas);
  const t = validTrades.filter((r) => r.area_type === area);
  const j = jeonseAll.filter((r) => r.area_type === area);
  const trade = rollingMedian(histMonths, t.map((r) => ({ ym: ymOfDate(r.deal_date), price: r.price_man })));
  const jeonse = rollingMedian(histMonths, j.map((r) => ({ ym: ymOfDate(r.deal_date), price: r.deposit_man })));

  const at = (ym: string) => histMonths.indexOf(ym);
  const recentFrom = addMonths(lastDone, -2);
  const recentN = (rows: { deal_date: string }[]) => rows.filter((r) => ymOfDate(r.deal_date) >= recentFrom && ymOfDate(r.deal_date) <= lastDone).length;
  const tradeNow = trade[at(lastDone)] ?? null;
  const jeonseNow = jeonse[at(lastDone)] ?? null;
  return {
    areas, area, t, j, trade, jeonse, tradeNow, jeonseNow,
    tradeN: recentN(t), jeonseN: recentN(j),
    ratio: jeonseRatio(tradeNow, jeonseNow),
    year: pctChange(tradeNow, trade[at(addMonths(lastDone, -12))]),
    peak: peakOf(histMonths.slice(0, at(lastDone) + 1), trade.slice(0, at(lastDone) + 1)),
  };
}

export default async function VersusPage({ searchParams }: PageProps<"/vs">) {
  const sp = await searchParams;
  const str = (k: string) => paramStr(sp[k]);
  const idOf = (s: Side) => { const v = str(s); return v && isAptSeq(v) ? v : null; };
  const ids = { a: idOf("a"), b: idOf("b") };
  const range = resolveRange(sp);
  const metric = str("metric") === "jeonse" ? "jeonse" : "trade";
  const perArea = str("unit") === "pyeong";
  const query = { a: searchParam(sp.qa), b: searchParam(sp.qb) };

  const favs = await getFavorites();
  const now = currentYm();
  const lastDone = lastCompleteYm();
  // 매매는 전고점 때문에 보관 기간 전체, 전세는 건수가 많아 차트와 최근 3개월에 필요한 만큼만 (이동 중위 첫 달 때문에 2개월 앞부터)
  const histFrom = minYm(addMonths(range.from, -2), DATA_START);
  const rentFrom = minYm(addMonths(range.from, -2), addMonths(lastDone, -2));
  const wanted = SIDES.map((s) => ids[s]).filter((v): v is string => v != null);
  const [complexes, infos, foundA, foundB, ...deals] = await Promise.all([
    getComplexes([...new Set([...wanted, ...favs])]),
    getComplexInfo([...new Set(wanted)]),
    query.a ? searchComplexes(query.a, null) : Promise.resolve([]),
    query.b ? searchComplexes(query.b, null) : Promise.resolve([]),
    ...SIDES.map((s) => {
      const id = ids[s];
      return id ? Promise.all([getComplexTrades(id, histFrom, now), getComplexRents(id, rentFrom, now)]) : Promise.resolve(null);
    }),
  ]);
  const byId = new Map(complexes.map((c) => [c.apt_seq, c]));
  const found = { a: foundA, b: foundB };

  const histMonths = monthsBetween(histFrom, now);
  const months = monthsBetween(range.from, range.to);
  const offset = histMonths.indexOf(range.from);
  const partialFrom = partialIndex(months);

  const sideOf = (s: Side, i: number) => {
    const id = ids[s];
    const c = id ? byId.get(id) : undefined;
    const d = deals[i];
    if (!id || !c || !d) return null;
    const v = summarize(d[0], d[1], str(`${s}a`), histMonths, lastDone);
    const series = (metric === "trade" ? v.trade : v.jeonse).slice(offset, offset + months.length);
    const perMonth = new Map<string, number>();
    for (const r of metric === "trade" ? v.t : v.j) perMonth.set(ymOfDate(r.deal_date), (perMonth.get(ymOfDate(r.deal_date)) ?? 0) + 1);
    return {
      ...v, id, c, info: infos.get(id),
      color: groupColor(i),
      name: `${s.toUpperCase()} ${c.apt_nm} ${v.area ?? "-"}㎡`,
      price: perArea ? series.map((p) => perPyeong(p, v.area)) : series,
      count: months.map((m) => perMonth.get(m) ?? 0),
    };
  };
  const A = sideOf("a", 0), B = sideOf("b", 1);
  const both = A && B ? { a: A, b: B } : null;
  const kind = metric === "trade" ? "매매" : "전세";

  /** 지금 조건에서 일부만 바꾼 주소 (검색어는 항상 지움) */
  const href = (change: Record<string, string | null>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && k !== "qa" && k !== "qb" && !(k in change)) p.set(k, v);
    for (const [k, v] of Object.entries(change)) if (v != null) p.set(k, v);
    const s = p.toString();
    return s ? `/vs?${s}` : "/vs";
  };
  const swap = href({ a: ids.b, b: ids.a, aa: str("ba") ?? null, ba: str("aa") ?? null });

  const hasData = both && [...both.a.price, ...both.b.price].some((v) => v != null);

  return (
    <FilterScope>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-title font-semibold">단지 비교</h1>
        <div className="flex gap-2">
          {both && <Link href={swap} className={outlineLinkCls}>A ↔ B 바꾸기</Link>}
          <Link href={wanted.length ? `/complex/compare?ids=${[...new Set(wanted)].map(encodeURIComponent).join(",")}` : "/complex/compare"} className={outlineLinkCls}>
            여러 단지 비교
          </Link>
        </div>
      </div>

      <div className="mb-4 grid gap-3 md:grid-cols-2">
        {SIDES.map((s, i) => {
          const side = s === "a" ? A : B;
          return (
            <Picker key={s} side={s} color={groupColor(i)} complex={side?.c} missing={ids[s] != null && !side} q={query[s]}
              hidden={Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string" && e[0] !== "qa" && e[0] !== "qb")}
              choices={found[s].slice(0, 12).map((f) => ({ id: f.apt_seq, name: f.apt_nm, where: `${f.sigungu_name} ${f.umd_nm ?? ""}`, href: href({ [s]: f.apt_seq, [`${s}a`]: null }) }))}
              favs={favs.filter((id) => id !== ids[s] && byId.has(id)).slice(0, 8).map((id) => ({ id, name: byId.get(id)!.apt_nm, href: href({ [s]: id, [`${s}a`]: null }) }))}
            >
              {side && side.area != null && (
                <ParamSelect label="전용면적" param={`${s}a`} value={String(side.area)}
                  options={side.areas.map((x) => ({ value: String(x.area), label: `${x.area}㎡ · ${x.n}건` }))} />
              )}
            </Picker>
          );
        })}
      </div>

      {!both ? (
        <p className="panel px-4 py-16 text-center text-body text-muted">두 단지를 고르면 가격을 바로 비교합니다. 같은 단지의 다른 평형끼리도 비교할 수 있습니다.</p>
      ) : (
        <RailLayout
          summary={[kind, perArea ? "3.3㎡당" : "가격", rangeLabel(range)]}
          rail={
            <>
              <OptionList label="가격" param="metric" value={metric} cols={2}
                options={[{ value: "trade", label: "매매" }, { value: "jeonse", label: "전세" }]} />
              <OptionList label="단위" param="unit" value={perArea ? "pyeong" : "price"} cols={2}
                options={[{ value: "price", label: "총액", aside: "억 원" }, { value: "pyeong", label: "3.3㎡당", aside: "전용 기준" }]} />
              <PeriodOptions range={range} />
            </>
          }
        >
          <Dimmed className="flex flex-col gap-4">
            <Headline a={both.a} b={both.b} metric={metric} perArea={perArea} lastDone={lastDone} />
            <SummaryTable a={both.a} b={both.b} lastDone={lastDone} />

            {hasData ? (
              <CompareCharts months={months} partialFrom={partialFrom} mode={perArea ? "pyeong" : "price"}
                series={[both.a, both.b].map((x, i) => ({ id: SIDES[i], name: x.name, color: x.color, price: x.price, count: x.count }))}
                labels={{ price: `${kind} 가격 (3개월 이동 중위)`, count: `월별 ${kind} 거래량`, noun: "단지" }}>
                <GapChart months={months} partialFrom={partialFrom} perArea={perArea}
                  a={{ name: both.a.name, color: both.a.color, values: both.a.price }}
                  b={{ name: both.b.name, color: both.b.color, values: both.b.price }} />
              </CompareCharts>
            ) : (
              <p className="panel py-16 text-center text-body text-muted">이 면적·기간에 {kind} 거래가 없습니다.</p>
            )}

            <div className="grid gap-x-4 xl:grid-cols-2">
              {[both.a, both.b].map((x, i) => (
                <Card key={SIDES[i]} title={<SideName color={x.color}>{x.name}</SideName>} subtitle={`최근 ${kind} ${DEALS}건${metric === "jeonse" ? " · 갱신 계약 제외" : " · 해제·정정 거래 제외"}`}>
                  {metric === "trade" ? <TradeRows rows={x.t.slice(0, DEALS)} /> : <JeonseRows rows={x.j.slice(0, DEALS)} />}
                </Card>
              ))}
            </div>

            <InfoTable a={both.a} b={both.b} />
          </Dimmed>
        </RailLayout>
      )}
    </FilterScope>
  );
}

type SideData = ReturnType<typeof summarize> & { id: string; c: Complex; info?: ComplexInfo; color: string; name: string };

function SideName({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5">
      <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: color }} />
      <span className="min-w-0">{children}</span>
    </span>
  );
}

// ---------- 단지 고르기 ----------

function Picker({ side, color, complex, missing, q, hidden, choices, favs, children }: {
  side: Side;
  color: string;
  complex?: Complex;
  missing: boolean; // 주소에 단지 코드가 있지만 DB에 없음
  q: string;
  hidden: [string, string][];
  choices: { id: string; name: string; where: string; href: string }[];
  favs: { id: string; name: string; href: string }[];
  children?: ReactNode;
}) {
  const label = side.toUpperCase();
  const pickCls = "rounded border border-line px-2.5 py-1.5 text-body hover:bg-wash";
  return (
    <section className="panel flex min-w-0 flex-col gap-3 px-4 py-3" aria-label={`단지 ${label}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="cap mb-1 flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: color }} />단지 {label}
          </div>
          {complex ? (
            <>
              <Link href={`/complex/${encodeURIComponent(complex.apt_seq)}`} className="text-title font-semibold hover:underline">{complex.apt_nm}</Link>
              <p className="text-meta text-muted">{complex.regions?.sigungu_name} {complex.umd_nm}{complex.build_year && ` · ${complex.build_year}년 준공`}</p>
            </>
          ) : (
            <p className="text-body text-muted">{missing ? "없는 단지입니다. 다시 골라 주세요." : "단지를 검색해 고르세요."}</p>
          )}
        </div>
        {children}
      </div>
      <form action="/vs" className="flex items-center gap-2">
        {hidden.map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <input name={`q${side}`} defaultValue={q} placeholder={complex ? "다른 단지로 바꾸기" : "단지명 (예: 고덕아르테온)"} aria-label={`단지 ${label} 검색`}
          className={`${inputCls} min-w-0 flex-1`} />
        <button className="min-h-10 shrink-0 rounded border border-line px-3 text-body hover:bg-wash">검색</button>
      </form>
      {q && (
        <div className="flex flex-wrap gap-1.5">
          {choices.map((f) => (
            <Link key={f.id} href={f.href} className={pickCls}>{f.name} <span className="text-meta text-muted">{f.where}</span></Link>
          ))}
          {choices.length === 0 && <span className="text-body text-muted">&apos;{q}&apos; 검색 결과가 없습니다.</span>}
        </div>
      )}
      {!q && !complex && favs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="cap mr-1">관심 단지</span>
          {favs.map((f) => <Link key={f.id} href={f.href} className={`${pickCls} text-ink-2`}>{f.name}</Link>)}
        </div>
      )}
    </section>
  );
}

// ---------- 요약 ----------

/** 맨 위 한 줄: 지금 어느 쪽이 얼마나 비싼가 */
function Headline({ a, b, metric, perArea, lastDone }: { a: SideData; b: SideData; metric: "trade" | "jeonse"; perArea: boolean; lastDone: string }) {
  const price = (x: SideData) => {
    const v = metric === "trade" ? x.tradeNow : x.jeonseNow;
    return perArea ? perPyeong(v, x.area) : v;
  };
  const g = gapOf(price(a), price(b));
  const what = `${metric === "trade" ? "매매" : "전세"} 중위 · ${shortYm(addMonths(lastDone, -2))}–${shortYm(lastDone)}${perArea ? " · 전용 3.3㎡당" : ""}`;
  const hi = g && g.diff < 0 ? b : a, lo = hi === a ? b : a;
  const diff = g && Math.abs(g.diff);
  const pct = gapOf(price(hi), price(lo))?.pct;
  return (
    <section className="panel px-4 py-3.5" aria-label="가격 차이 요약">
      <div className="cap mb-1">{what}</div>
      {diff == null ? (
        <p className="text-body text-ink-2">최근 3개월에 한쪽 거래가 없어 지금 가격 차이를 낼 수 없습니다. 아래 최근 실거래가로 비교해 보세요.</p>
      ) : diff === 0 ? (
        <p className="text-title font-semibold">두 단지 가격이 같습니다</p>
      ) : (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <SideName color={hi.color}><span className="text-body font-semibold">{hi.name}</span></SideName>
          <span className="mono text-stat font-semibold leading-tight">+{perArea ? `${formatCount(diff)}만` : formatEok(diff)}</span>
          <span className="mono text-body text-ink-2">{signedPct(pct)} 비쌈</span>
        </div>
      )}
    </section>
  );
}

interface Cell { v: string; sub?: string }
const pct0 = (v: number | null) => (v == null ? "-" : `${Math.round(v)}%`);
const signedEok = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${formatEok(Math.abs(v))}`;
const signedMan = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${formatCount(Math.abs(v))}만`;
const signedPoint = (a: number | null, b: number | null): Cell => {
  if (a == null || b == null) return { v: "-" };
  const d = a - b;
  return { v: `${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d).toFixed(1)}%p` };
};

/** 항목마다 A | 차이(A−B) | B. 좁은 화면에서도 세 칸이 들어가게 항목 이름은 윗줄에 둔다 */
function SummaryTable({ a, b, lastDone }: { a: SideData; b: SideData; lastDone: string }) {
  const diffOf = (x: number | null | undefined, y: number | null | undefined, f: (v: number) => string): Cell => {
    const g = gapOf(x, y);
    return g ? { v: f(g.diff), sub: signedPct(g.pct) } : { v: "-" };
  };
  const last = (x: SideData): Cell => (x.t[0] ? { v: formatEok(x.t[0].price_man), sub: `${shortDate(x.t[0].deal_date)} · ${x.t[0].floor ?? "-"}층` } : { v: "-" });
  const pa = perPyeong(a.tradeNow, a.area), pb = perPyeong(b.tradeNow, b.area);
  const invest = (x: SideData) => (x.tradeNow == null || x.jeonseNow == null ? null : x.tradeNow - x.jeonseNow);
  const ia = invest(a), ib = invest(b);
  const peak = (x: SideData): Cell => (x.peak ? { v: pct0(x.peak.ratio), sub: `고점 ${formatEok(x.peak.peak)} · ${shortYm(x.peak.ym)}` } : { v: "-" });
  const man = (v: number | null) => (v == null ? "-" : `${formatCount(v)}만`);
  const rows: { label: string; a: Cell; d: Cell; b: Cell }[] = [
    { label: "최근 매매 실거래", a: last(a), d: diffOf(a.t[0]?.price_man, b.t[0]?.price_man, signedEok), b: last(b) },
    { label: "최근 3개월 매매 중위", a: { v: formatEok(a.tradeNow), sub: `${a.tradeN}건` }, d: diffOf(a.tradeNow, b.tradeNow, signedEok), b: { v: formatEok(b.tradeNow), sub: `${b.tradeN}건` } },
    { label: "전용 3.3㎡당 매매가", a: { v: man(pa) }, d: diffOf(pa, pb, signedMan), b: { v: man(pb) } },
    { label: "최근 3개월 전세 중위", a: { v: formatEok(a.jeonseNow), sub: `${a.jeonseN}건` }, d: diffOf(a.jeonseNow, b.jeonseNow, signedEok), b: { v: formatEok(b.jeonseNow), sub: `${b.jeonseN}건` } },
    { label: "전세가율", a: { v: pct0(a.ratio) }, d: signedPoint(a.ratio, b.ratio), b: { v: pct0(b.ratio) } },
    { label: "매매 − 전세 갭", a: { v: formatEok(ia) }, d: ia == null || ib == null ? { v: "-" } : { v: signedEok(ia - ib) }, b: { v: formatEok(ib) } },
    { label: "1년 전 대비 매매", a: { v: formatPct(a.year) }, d: signedPoint(a.year, b.year), b: { v: formatPct(b.year) } },
    { label: "전고점 대비 매매", a: peak(a), d: signedPoint(a.peak?.ratio ?? null, b.peak?.ratio ?? null), b: peak(b) },
  ];
  const cell = (c: Cell, cls = "") => (
    <td className={`w-1/3 px-2 pb-2.5 text-center align-top ${cls}`}>
      <div className="text-body">{c.v}</div>
      {c.sub && <div className="whitespace-normal text-caption text-muted">{c.sub}</div>}
    </td>
  );
  return (
    <section className="panel px-2 pb-2 sm:px-4">
      <table className="mono w-full table-fixed">
        <caption className="sr-only">단지 A와 B의 가격 비교</caption>
        <thead>
          <tr className="text-meta text-ink-2">
            <th scope="col" className="px-2 py-2.5 font-sans font-medium"><SideName color={a.color}>{a.name}</SideName></th>
            <th scope="col" className="px-2 font-sans font-normal text-muted">차이 (A − B)</th>
            <th scope="col" className="px-2 font-sans font-medium"><SideName color={b.color}>{b.name}</SideName></th>
          </tr>
        </thead>
        {rows.map((r) => (
          <tbody key={r.label}>
            <tr className="border-t border-line"><th scope="rowgroup" colSpan={3} className="pt-2 text-center font-sans text-caption font-normal text-muted">{r.label}</th></tr>
            <tr>{cell(r.a, "font-medium")}{cell(r.d, "text-ink-2")}{cell(r.b, "font-medium")}</tr>
          </tbody>
        ))}
      </table>
      <p className="border-t border-line px-2 pt-2 text-caption text-muted">
        최근 3개월 = 집계가 끝난 {formatYm(addMonths(lastDone, -2))}–{formatYm(lastDone)}. 전세는 갱신 계약 제외. 전고점은 {formatYm(DATA_START)} 이후 3개월 이동 중위의 최고값 대비 마지막 값.
      </p>
    </section>
  );
}

function InfoTable({ a, b }: { a: SideData; b: SideData }) {
  const rows: [string, (x: SideData) => string][] = [
    ["위치", (x) => `${x.c.regions?.sigungu_name ?? ""} ${x.c.umd_nm ?? ""}`.trim() || "-"],
    ["준공", (x) => (x.c.build_year ? `${x.c.build_year}년` : "-")],
    ["세대수", (x) => (x.info?.households ? `${formatCount(x.info.households)}세대` : "-")],
    ["동 수", (x) => (x.info?.dong_count ? `${x.info.dong_count}개 동` : "-")],
    ["최고층", (x) => (x.info?.top_floor ? `${x.info.top_floor}층` : "-")],
    ["세대당 주차", (x) => (x.info?.parking && x.info.households ? `${(x.info.parking / x.info.households).toFixed(2)}대` : "-")],
    ["난방", (x) => x.info?.heat_type ?? "-"],
  ];
  return (
    <Card title="기본정보" subtitle="세대수·주차·난방은 K-apt 공개 자료 (소규모 단지는 없을 수 있음)">
      <table className="w-full table-fixed text-meta">
        <thead>
          <tr className="text-ink-2">
            <th scope="col" className="w-20 py-1.5 text-left font-normal text-muted sm:w-28">항목</th>
            <th scope="col" className="px-2 text-left font-medium"><SideName color={a.color}>A {a.c.apt_nm}</SideName></th>
            <th scope="col" className="px-2 text-left font-medium"><SideName color={b.color}>B {b.c.apt_nm}</SideName></th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, f]) => (
            <tr key={label} className="border-t border-line">
              <th scope="row" className="py-2 text-left font-normal text-muted">{label}</th>
              <td className="px-2">{f(a)}</td>
              <td className="px-2">{f(b)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

// ---------- 최근 거래 ----------

const dealHead = (price: string, note?: string) => (
  <thead className="text-muted">
    <tr className="text-right">
      <th className="py-1 text-left font-normal">계약일</th>
      <th className="font-normal">층</th>
      <th className="font-normal">{price}</th>
      {note && <th className="pl-3 text-left font-normal">{note}</th>}
    </tr>
  </thead>
);

function TradeRows({ rows }: { rows: ComplexTrade[] }) {
  return (
    <table className="mono w-full text-meta">
      {dealHead("거래가", "비고")}
      <tbody>
        {rows.map((r) => {
          const ev = r.events.find((e) => !e.invalidated_at);
          return (
            <tr key={r.id} className="border-t border-line text-right">
              <td className="py-1.5 text-left">{r.deal_date}</td>
              <td>{r.floor ?? "-"}</td>
              <td className="font-medium">{formatEok(r.price_man)}</td>
              <td className="pl-3 text-left">
                <span className="inline-flex flex-wrap gap-1">
                  {ev && (ev.type === "NEW_HIGH" ? <Badge tone="up">▲ 신고가</Badge> : <Badge tone="down">▼ 하락</Badge>)}
                  {r.is_direct && <Badge>직거래</Badge>}
                </span>
              </td>
            </tr>
          );
        })}
        {rows.length === 0 && <EmptyRow cols={4} className="py-8">매매 거래가 없습니다.</EmptyRow>}
      </tbody>
    </table>
  );
}

function JeonseRows({ rows }: { rows: ComplexRent[] }) {
  return (
    <table className="mono w-full text-meta">
      {dealHead("보증금")}
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-t border-line text-right">
            <td className="py-1.5 text-left">{r.deal_date}</td>
            <td>{r.floor ?? "-"}</td>
            <td className="font-medium">{formatEok(r.deposit_man)}</td>
          </tr>
        ))}
        {rows.length === 0 && <EmptyRow cols={3} className="py-8">전세 거래가 없습니다.</EmptyRow>}
      </tbody>
    </table>
  );
}
