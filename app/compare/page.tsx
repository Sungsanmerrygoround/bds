import type { Metadata } from "next";
import { Dimmed, FilterScope, MultiPick, OptionList, RailLayout } from "../_components/Filters";
import { CompareCharts, type CompareSeries } from "../_components/CompareCharts";
import { PeakTable } from "../_components/PeakTable";
import { MonthLabel, TableDetails } from "../_components/ui";
import { WeeklyChart, type WeeklySeries } from "../_components/WeeklyChart";
import { BandOptions, PeriodOptions } from "../_components/FilterPresets";
import { AREA_BAND_LABEL, bandText, parseBand } from "@/lib/area";
import { formatEok, formatYm, shortYm } from "@/lib/format";
import { groupColor, PICK_MAX, pickGroups } from "@/lib/groups";
import { groupOptions, paramStr } from "@/lib/params";
import { rebase, weeklyValues } from "@/lib/chart";
import { getGroups, getTrend, getWeeklyIndex } from "@/lib/queries";
import { byMonth, DATA_START, lastCompleteYm, minYm, monthEnd, monthsBetween, monthStart, partialIndex, rangeLabel, resolveRange } from "@/lib/range";
import { peakRecovery } from "@/lib/stats";

export const metadata: Metadata = { title: "지역 비교" };

export default async function ComparePage({ searchParams }: PageProps<"/compare">) {
  const sp = await searchParams;
  const range = resolveRange(sp);
  const band = parseBand(sp.band);
  const mode = sp.view === "index" ? "index" : "price";

  const allGroups = await getGroups();
  const groups = pickGroups(allGroups, paramStr(sp.gs));
  // 전고점 대비를 위해 보관 기간 전체를 받고, 차트는 기간만 쓴다
  const histFrom = minYm(range.from, DATA_START);
  const trends = await Promise.all(groups.map((g) => getTrend(g.id, band, histFrom, range.to)));
  const histMonths = monthsBetween(histFrom, range.to);
  const lastDone = lastCompleteYm();
  const peaks = groups.map((g, i) => ({
    key: String(g.id), label: g.name, color: groupColor(i),
    peak: peakRecovery(histMonths, byMonth(histMonths, trends[i], (r) => r.trade_median), byMonth(histMonths, trends[i], (r) => r.trade_count).map((n) => n ?? 0), lastDone),
  }));

  const months = monthsBetween(range.from, range.to);
  const partialFrom = partialIndex(months);

  const series: CompareSeries[] = groups.map((g, i) => ({
    id: g.id,
    name: g.name,
    color: groupColor(i),
    price: byMonth(months, trends[i], (r) => r.trade_median),
    count: byMonth(months, trends[i], (r) => r.trade_count).map((n) => n ?? 0),
  }));
  const hasData = series.some((s) => s.price.some((v) => v != null));

  // 부동산원 주간 매매지수: 구마다 한 선, 기간 첫 주 = 100
  const weekRows = await getWeeklyIndex(groups.flatMap((g) => g.regions.map((r) => r.id)), ["sale"], monthStart(range.from), monthEnd(range.to));
  const weeks = [...new Set(weekRows.map((r) => r.week_date))].sort();
  const weekly: WeeklySeries[] = groups.flatMap((g, i) => g.regions.map((r, j) => ({
    key: String(r.id),
    label: g.regions.length > 1 ? `${g.name} ${r.sigungu_name.split(" ").at(-1)}` : g.name,
    color: groupColor(i),
    dashed: j > 0,
    values: rebase(weeklyValues(weekRows, r.id, "sale", weeks)),
  })));

  return (
    <FilterScope>
      <h1 className="sr-only">지역 비교</h1>
      <RailLayout
        summary={[...(allGroups.length > PICK_MAX ? [`지역 ${groups.length}곳`] : []), bandText(band), rangeLabel(range), mode === "price" ? "가격" : "지수"]}
        rail={
          <>
            {allGroups.length > PICK_MAX && (
              <MultiPick label="지역" param="gs" values={groups.map((g) => String(g.id))} options={groupOptions(allGroups).slice(1)} max={PICK_MAX} />
            )}
            <OptionList
              label="보기"
              param="view"
              value={mode}
              cols={2}
              options={[
                { value: "price", label: "가격", aside: "억 원" },
                { value: "index", label: "지수", aside: "첫 3개월=100" },
              ]}
            />
            <BandOptions band={band} />
            <PeriodOptions range={range} />
          </>
        }
      >
        <Dimmed className="flex flex-col gap-4">
          <p className="hidden text-body text-ink-2 lg:block">
            지역 비교 · {band == null ? "전체 면적" : AREA_BAND_LABEL[band]} ·{" "}
            <span className="mono">{formatYm(range.from)} – {formatYm(range.to)}</span>
            {mode === "index" && <span className="text-muted"> · 각 지역의 기간 첫 3개월 평균 중위가를 100으로 둔 상대 변화</span>}
          </p>

          {hasData ? (
            <CompareCharts months={months} partialFrom={partialFrom} series={series} mode={mode} />
          ) : (
            <p className="panel py-16 text-center text-body text-muted">이 조건에 해당하는 거래가 없습니다.</p>
          )}

          {weeks.length > 1 && (
            <WeeklyChart title="주간 매매가격지수" unit={`한국부동산원 · 기간 첫 주(${weeks[0].slice(2).replace(/-/g, ".")})=100`} weeks={weeks} series={weekly} height={240}
              note="매주 목요일 발표 · 괄호는 전주 대비">
              실거래보다 빠른 흐름을 봅니다.
            </WeeklyChart>
          )}

          {hasData && (
            <PeakTable title={`매매 전고점 대비 · ${bandText(band)}`} rows={peaks}
              note={`${shortYm(DATA_START)} 이후 월별 중위가의 3개월 평균(거래량 가중) 기준`} />
          )}

          <TableDetails>
              <table className="mono mt-2 w-full min-w-[720px] text-right text-meta">
                <thead className="text-muted">
                  <tr>
                    <th rowSpan={2} className="py-1.5 text-left align-bottom font-normal">월</th>
                    <th colSpan={series.length} className="border-b border-line pb-1 font-normal">매매 중위가</th>
                    <th colSpan={series.length} className="border-b border-line pb-1 font-normal">매매 거래량(건)</th>
                  </tr>
                  <tr>
                    {[...series, ...series].map((s, k) => (
                      <th key={k} className="py-1 font-sans font-normal">{s.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {months.map((m, i) => ({ m, i })).reverse().map(({ m, i }) => (
                    <tr key={m} className="border-t border-line">
                      <td className="py-1.5 text-left"><MonthLabel ym={m} partial={i >= partialFrom} /></td>
                      {series.map((s) => <td key={`p${s.id}`}>{formatEok(s.price[i])}</td>)}
                      {series.map((s) => <td key={`c${s.id}`}>{s.count[i]}</td>)}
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
