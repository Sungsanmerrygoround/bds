import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Dimmed, FilterScope, OptionList, ParamSelect, RailLayout } from "./_components/Filters";
import { PeakTable } from "./_components/PeakTable";
import { RateChart } from "./_components/RateChart";
import { RepeatIndexPanel } from "./_components/RepeatIndexPanel";
import { WeeklyIndexPanel } from "./_components/WeeklyIndexPanel";
import { TrendTerminal } from "./_components/TrendTerminal";
import { MonthLabel, Spark, SparkBars, Stat, TableDetails, toneText } from "./_components/ui";
import { BandOptions, PeriodOptions } from "./_components/FilterPresets";
import { AREA_BAND_LABEL, bandText, parseBand } from "@/lib/area";
import { deltaTone, eokNumber, formatDelta, formatEok, formatYm, shortYm } from "@/lib/format";
import { homeGroup, isManyGroups } from "@/lib/groups";
import { findGroup, groupOptions } from "@/lib/params";
import { getGroups, getTrend } from "@/lib/queries";
import { addMonths, DATA_START, lastCompleteYm, minYm, monthsBetween, partialFromYm, rangeLabel, resolveRange } from "@/lib/range";
import { jeonseRatio, pctChange, peakRecovery } from "@/lib/stats";
import { termPoints, type TermPoint } from "@/lib/trend";

const ratioOf = (d?: TermPoint) => jeonseRatio(d?.trade, d?.jeonse);

// 레이아웃의 제목 틀(%s · BDS)은 같은 단계의 첫 화면에는 적용되지 않아 직접 적는다
export const metadata: Metadata = { title: { absolute: "추이 · BDS" } };

export default async function TrendPage({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const range = resolveRange(sp);
  const band = parseBand(sp.band);
  const groups = await getGroups();
  const group = findGroup(groups, sp.g) ?? homeGroup(groups);
  if (!group) notFound(); // 지역 그룹이 하나도 없으면(시드 전 DB) 그릴 것이 없다
  // 전세 기준: 기본은 갱신 제외(새로 계약하는 시세). 갱신 계약은 종전 보증금에 묶여 중위가를 낮춘다.
  const jeonseBasis = sp.jb === "all" ? "all" : "new";

  const partialFrom = partialFromYm();
  const lastDone = lastCompleteYm();

  // 전고점 대비를 위해 보관 기간 전체를 받는다 (1년 전 비교·12개월 스파크라인도 여기서)
  const fetchFrom = minYm(range.from, DATA_START);
  // 지역 목록 옆의 최근 중위가는 지역이 적을 때만 (많으면 선택 상자라 보여 줄 곳이 없다)
  const many = isManyGroups(groups);
  const [rows, groupLatest] = await Promise.all([
    getTrend(group.id, band, fetchFrom, range.to, jeonseBasis),
    Promise.all((many ? [] : groups).map((g) => getTrend(g.id, band, lastDone, lastDone).then((r) => r[0]?.trade_median ?? null))),
  ]);
  // 보관 기간 전체로 만들어야 3개월 평균의 선택 기간 첫 달도 앞 두 달을 반영한다
  const full = termPoints(rows, monthsBetween(fetchFrom, range.to), partialFrom);
  const chart = full.filter((d) => d.ym >= range.from);
  // 보관 기간엔 거래가 있어도 선택 기간엔 없을 수 있다 (중위가·건수 모두 없을 때만 빈 기간)
  const chartEmpty = chart.every((d) => d.trade == null && d.jeonse == null && d.tradeCount === 0 && d.jeonseCount === 0);

  // 요약: 기간 끝 기준 집계가 끝난 최근 달, 1년 전 같은 달과 비교
  const latest = [...full].reverse().find((d) => !d.partial && d.trade != null);
  const yearAgo = latest && full.find((d) => d.ym === addMonths(latest.ym, -12));
  const last12 = full.slice(-12);
  const partialIn12 = last12.filter((d) => d.partial).length;
  const done12 = full.filter((d) => !d.partial).slice(-12);
  const avg = (k: "tradeCount" | "jeonseCount") => Math.round(done12.reduce((s, d) => s + d[k], 0) / Math.max(1, done12.length));
  const tp = pctChange(latest?.trade, yearAgo?.trade);
  const jp = pctChange(latest?.jeonse, yearAgo?.jeonse);
  const rNow = ratioOf(latest), rAgo = ratioOf(yearAgo);
  const fullMonths = full.map((d) => d.ym);
  const peaks = [
    { key: "t", label: "매매", color: "var(--series-1)", peak: peakRecovery(fullMonths, full.map((d) => d.trade), full.map((d) => d.tradeCount), lastDone) },
    { key: "j", label: "전세", color: "var(--series-2)", peak: peakRecovery(fullMonths, full.map((d) => d.jeonse), full.map((d) => d.jeonseCount), lastDone) },
  ];
  const rd = rNow != null && rAgo != null ? rNow - rAgo : null;

  return (
    <FilterScope>
      <h1 className="sr-only">매매·전세 추이</h1>
      <RailLayout
        summary={[group.name, bandText(band), rangeLabel(range), ...(jeonseBasis === "all" ? ["전세 갱신 포함"] : [])]}
        rail={
          <>
            {many ? (
              <ParamSelect label="지역" param="g" value={String(group.id)} options={groupOptions(groups).slice(1)} wide />
            ) : (
              <OptionList
                label={`지역 · ${shortYm(lastDone)} 매매 중위`}
                param="g"
                value={String(group.id)}
                cols={1}
                options={groups.map((g, i) => ({ value: String(g.id), label: g.name, aside: formatEok(groupLatest[i]) }))}
              />
            )}
            <BandOptions band={band} />
            <OptionList label="전세 기준" param="jb" value={jeonseBasis} cols={2}
              options={[{ value: "new", label: "신규 계약", aside: "갱신 제외" }, { value: "all", label: "전체", aside: "갱신 포함" }]} />
            <PeriodOptions range={range} />
          </>
        }
      >
        <Dimmed className="flex flex-col gap-4">
          <p className="hidden text-body text-ink-2 lg:block">
            {group.name} · {band == null ? "전체 면적" : AREA_BAND_LABEL[band]} ·{" "}
            <span className="mono">{formatYm(range.from)} – {formatYm(range.to)}</span>
            <span className="text-muted"> · 전세는 {jeonseBasis === "new" ? "신규 계약 기준(갱신 제외)" : "갱신 포함 전체 계약 기준"}</span>
          </p>

          {latest && (
            <>
              {/* 좁은 화면: 매매 중위가를 크게, 나머지는 작은 3칸 */}
              <section className="flex flex-col gap-2.5 sm:hidden" aria-label="요약">
                <div className="cap">{group.name} · {bandText(band)} · {shortYm(latest.ym)} 매매 중위</div>
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <div className="mono text-hero font-semibold leading-none">
                      {eokNumber(latest.trade)}<span className="text-title text-ink-2">억</span>
                    </div>
                    {formatDelta(tp) && (
                      <div className={`mono mt-1.5 text-meta ${toneText[deltaTone(tp)]}`}>
                        {formatDelta(tp)} <span className="text-muted">1년 전 {formatEok(yearAgo?.trade)}</span>
                      </div>
                    )}
                  </div>
                  <div className="w-28 shrink-0">
                    <Spark values={last12.map((d) => d.trade)} color="var(--series-1)" gradient="grad-s1" partial={partialIn12} />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <MiniStat label="전세 중위" value={latest.jeonse ? eokNumber(latest.jeonse) : "-"} unit={latest.jeonse ? "억" : ""} sub={formatDelta(jp)} tone={deltaTone(jp)} />
                  <MiniStat label="전세가율" value={rNow == null ? "-" : String(Math.round(rNow))} unit={rNow == null ? "" : "%"} sub={formatDelta(rd, "%p")} tone={deltaTone(rd)} />
                  <MiniStat label="거래 매매/전세" value={String(latest.tradeCount)} unit={`/${latest.jeonseCount}`} sub={`평균 ${avg("tradeCount")}/${avg("jeonseCount")}`} tone="muted" />
                </div>
              </section>

              <div className="hidden grid-cols-2 gap-3 sm:grid xl:grid-cols-4">
                <Stat label={`매매 중위 · ${shortYm(latest.ym)}`} value={eokNumber(latest.trade)} unit="억"
                  sub={vsYearAgo(tp)} subTone={deltaTone(tp)}>
                  <Spark values={last12.map((d) => d.trade)} color="var(--series-1)" gradient="grad-s1" partial={partialIn12} />
                </Stat>
                <Stat label={`전세 중위 · ${shortYm(latest.ym)}`} value={latest.jeonse ? eokNumber(latest.jeonse) : "-"} unit={latest.jeonse ? "억" : undefined}
                  sub={vsYearAgo(jp)} subTone={deltaTone(jp)}>
                  <Spark values={last12.map((d) => d.jeonse)} color="var(--series-2)" gradient="grad-s2" partial={partialIn12} />
                </Stat>
                <Stat label={`전세가율 · ${shortYm(latest.ym)}`} value={rNow == null ? "-" : String(Math.round(rNow))} unit={rNow == null ? undefined : "%"}
                  sub={vsYearAgo(rd, "%p")} subTone={deltaTone(rd)}>
                  <Spark values={last12.map(ratioOf)} color="var(--series-3)" gradient="grad-s3" partial={partialIn12} />
                </Stat>
                <Stat label={`거래 매매 / 전세 · ${shortYm(latest.ym)}`} value={String(latest.tradeCount)} unit={` / ${latest.jeonseCount}`}
                  sub={<>12개월 평균 {avg("tradeCount")} / {avg("jeonseCount")}</>}>
                  <SparkBars values={last12.map((d) => d.tradeCount)} color="var(--series-1)" />
                </Stat>
              </div>
            </>
          )}

          {chartEmpty ? (
            <p className="panel py-16 text-center text-body text-muted">이 조건에 해당하는 거래가 없습니다.</p>
          ) : (
            <TrendTerminal data={chart} title={`${group.name} · ${bandText(band)}`} />
          )}

          {rows.length > 0 && (
            <PeakTable title={`전고점 대비 · ${group.name} · ${bandText(band)}`} rows={peaks}
              note={`${shortYm(DATA_START)} 이후 · 차트 선과 같은 3개월 평균(거래량 가중) 기준`} />
          )}

          <RepeatIndexPanel group={group} band={band} from={range.from} to={range.to} />
          <WeeklyIndexPanel group={group} from={range.from} to={range.to} />
          <RateChart months={chart.map((d) => d.ym)} />

          <TableDetails>
            <table className="mono mt-2 w-full min-w-[480px] text-right text-meta">
              <thead className="text-muted">
                <tr>
                  <th className="py-1.5 text-left font-normal">월</th>
                  <th className="font-normal">매매 중위</th>
                  <th className="font-normal">건수</th>
                  <th className="font-normal">전세 중위</th>
                  <th className="font-normal">건수</th>
                  <th className="font-normal">전세가율</th>
                </tr>
              </thead>
              <tbody>
                {[...chart].reverse().map((d) => (
                  <tr key={d.ym} className="border-t border-line">
                    <td className="py-1.5 text-left"><MonthLabel ym={d.ym} partial={d.partial} /></td>
                    <td>{formatEok(d.trade)}</td>
                    <td>{d.tradeCount}</td>
                    <td>{formatEok(d.jeonse)}</td>
                    <td>{d.jeonseCount}</td>
                    <td>{ratioOf(d) == null ? "-" : `${Math.round(ratioOf(d)!)}%`}</td>
                  </tr>
                ))}
              </tbody>
              </table>
          </TableDetails>
        </Dimmed>
      </RailLayout>
    </FilterScope>
  );
}

/** 통계 카드의 '▲ +3.1% 1년 전 대비' (값이 없으면 표시 안 함) */
function vsYearAgo(v: number | null, unit = "%") {
  const d = formatDelta(v, unit);
  return d && <>{d} <span className="text-muted">1년 전 대비</span></>;
}

function MiniStat({ label, value, unit, sub, tone: t }: { label: string; value: string; unit: string; sub: string | null; tone: "up" | "down" | "muted" }) {
  return (
    <div className="panel min-w-0 px-2.5 py-2.5">
      <div className="cap truncate">{label}</div>
      <div className="mono mt-0.5 text-title font-semibold">
        {value}<span className="text-meta text-ink-2">{unit}</span>
      </div>
      {sub && <div className={`mono truncate text-caption ${toneText[t]}`}>{sub}</div>}
    </div>
  );
}
