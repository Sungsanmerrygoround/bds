import type { Metadata } from "next";
import { Dimmed, FilterScope, RailLayout } from "../_components/Filters";
import { MetricChart } from "../_components/MetricChart";
import { RateChart } from "../_components/RateChart";
import { DealEmpty, DealItem, DealList } from "../_components/DealList";
import { Badge, ComplexLink, EmptyRow, MonthLabel, Stat, TableDetails } from "../_components/ui";
import { BandOptions, GroupOptions, PeriodOptions } from "../_components/FilterPresets";
import { bandText, parseBand } from "@/lib/area";
import { formatEok, formatYm, shortDate, shortPlace, shortYm, signedPct, yearAgoDelta } from "@/lib/format";
import { sharePct } from "@/lib/stats";
import { getGroups, getRenewal, getRenewalDrops, type RenewalRow } from "@/lib/queries";
import { findGroup, groupLabel } from "@/lib/params";
import { addMonths, currentYm, lastCompleteYm, minYm, monthsBetween, monthStart, partialFromYm, partialIndex, rangeLabel, resolveRange } from "@/lib/range";

// 전세 갱신 분석: 국토부 전월세 신고의 계약 구분(신규/갱신)·갱신요구권·종전 보증금으로
// 갱신 비중과 갱신 때 보증금이 얼마나 오르내렸는지 본다. 감액 갱신이 늘면 역전세 신호.

const MIN_N = 5; // 한 달 표본이 이보다 적으면 비율을 그리지 않는다
const share = (a: number, b: number) => sharePct(a, b, MIN_N);

export const metadata: Metadata = { title: "전세 갱신" };

export default async function RenewalPage({ searchParams }: PageProps<"/renewal">) {
  const sp = await searchParams;
  const range = resolveRange(sp);
  const band = parseBand(sp.band);
  const groups = await getGroups();
  const group = findGroup(groups, sp.g) ?? null;
  const groupId = group?.id ?? null;

  const lastDone = lastCompleteYm();
  const fetchFrom = minYm(range.from, addMonths(lastDone, -12)); // 1년 전 비교용
  const dropsSince = monthStart(addMonths(currentYm(), -3));
  const [rows, drops] = await Promise.all([
    getRenewal(groupId, band, fetchFrom, range.to),
    getRenewalDrops(groupId, band, dropsSince, 40),
  ]);

  const months = monthsBetween(range.from, range.to);
  const partialYm = partialFromYm();
  const partialFrom = partialIndex(months);
  const byYm = new Map(rows.map((r) => [r.ym, r]));
  const at = (m: string) => byYm.get(m);

  const renewShare = (r?: RenewalRow) => (r ? share(r.renew_count, r.new_count + r.renew_count) : null);
  const rrShare = (r?: RenewalRow) => (r ? share(r.rr_count, r.renew_count) : null);
  const freeChange = (r?: RenewalRow) => (r && r.free_count >= MIN_N ? r.free_change_median : null);
  const rrChange = (r?: RenewalRow) => (r && r.rr_jeonse_count >= MIN_N ? r.rr_change_median : null);
  const downShare = (r?: RenewalRow) => (r ? share(r.down_count, r.jeonse_renew_count) : null);

  const now = at(lastDone), ago = at(addMonths(lastDone, -12));

  const where = `${groupLabel(group)} · ${bandText(band)}`;

  return (
    <FilterScope>
      <h1 className="sr-only">전세 갱신</h1>
      <RailLayout
        summary={[groupLabel(group), bandText(band), rangeLabel(range)]}
        rail={
          <>
            <GroupOptions groups={groups} groupId={groupId} />
            <BandOptions band={band} />
            <PeriodOptions range={range} />
          </>
        }
      >
        <Dimmed className="flex flex-col gap-4">
          <p className="text-body text-ink-2">
            {where} · <span className="mono">{formatYm(range.from)} – {formatYm(range.to)}</span>
            <span className="text-muted"> · 전월세 신고의 계약 구분(신규·갱신)이 있는 계약 기준. 보증금 변동은 전세→전세 갱신만.</span>
          </p>

          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat label={`갱신 비중 · ${shortYm(lastDone)}`} value={renewShare(now) == null ? "-" : renewShare(now)!.toFixed(0)} unit={renewShare(now) == null ? undefined : "%"}
              {...yearAgoDelta(renewShare(now), renewShare(ago))} />
            <Stat label={`갱신요구권 사용 · ${shortYm(lastDone)}`} value={rrShare(now) == null ? "-" : rrShare(now)!.toFixed(0)} unit={rrShare(now) == null ? undefined : "%"}
              {...yearAgoDelta(rrShare(now), rrShare(ago))} />
            <Stat label={`합의 갱신 보증금 변동 · ${shortYm(lastDone)}`} value={signedPct(freeChange(now))}
              {...yearAgoDelta(freeChange(now), freeChange(ago))} />
            <Stat label={`감액 갱신 비중 · ${shortYm(lastDone)}`} value={downShare(now) == null ? "-" : downShare(now)!.toFixed(0)} unit={downShare(now) == null ? undefined : "%"}
              {...yearAgoDelta(downShare(now), downShare(ago))} />
          </div>

          <MetricChart
            title="갱신 계약 비중" unit="%" months={months} partialFrom={partialFrom} format="pct"
            note={`한 달 ${MIN_N}건 미만은 표시 안 함`}
            series={[
              { key: "renew", label: "갱신 / 전체 계약", color: "var(--series-2)", values: months.map((m) => renewShare(at(m))) },
              { key: "rr", label: "갱신요구권 / 갱신", color: "var(--series-3)", values: months.map((m) => rrShare(at(m))) },
            ]}
          />
          <MetricChart
            title="갱신 때 보증금 변동률" unit="% · 종전 대비 중위, 전세→전세" months={months} partialFrom={partialFrom} format="signedPct" zero height={200}
            series={[
              { key: "free", label: "합의 갱신", color: "var(--series-2)", values: months.map((m) => freeChange(at(m))) },
              { key: "rr", label: "갱신요구권", color: "var(--series-3)", values: months.map((m) => rrChange(at(m))) },
            ]}
          >
            합의 갱신 = 갱신요구권을 쓰지 않은 갱신으로, 시장 흐름이 그대로 드러납니다. 갱신요구권 갱신은 인상 상한이 5%라 +5% 근처에 모입니다.
            0 아래면 보증금을 낮춰 갱신한 계약이 더 많다는 뜻입니다.
          </MetricChart>
          <MetricChart
            title="감액 갱신 비중" unit="% · 전세→전세 갱신 중 보증금을 낮춘 계약" months={months} partialFrom={partialFrom} format="pct" height={180}
            series={[{ key: "down", label: "감액 / 전세 갱신", color: "var(--down)", values: months.map((m) => downShare(at(m))) }]}
          />
          <RateChart months={months} />

          <section className="panel px-4 pb-3 pt-3.5">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-body font-semibold">최근 3개월 감액 갱신 <span className="text-meta font-normal text-muted">감액 폭 큰 순 {drops.length}건</span></h2>
            </div>
            <DealList label="최근 3개월 감액 갱신" framed={false}>
              {drops.map((r) => (
                <DealItem
                  key={r.id}
                  aptSeq={r.apt_seq}
                  name={r.apt_nm}
                  area={r.area_type}
                  value={formatEok(r.deposit_man)}
                  change={`${r.change_pct.toFixed(1)}%`}
                  changeTone="down"
                  meta={<>{r.area_type}㎡{r.floor != null && ` · ${r.floor}층`} · {shortPlace(r.sigungu_name, r.umd_nm)}</>}
                  extra={
                    <>
                      {r.use_rr_right && <Badge>갱신요구권</Badge>}
                      <span className="tnum">계약 {shortDate(r.deal_date)} · 종전 {formatEok(r.pre_deposit_man)}</span>
                    </>
                  }
                />
              ))}
              {drops.length === 0 && <DealEmpty>최근 3개월에 보증금을 낮춘 갱신이 없습니다.</DealEmpty>}
            </DealList>
            <div className="hidden overflow-x-auto lg:block">
              <table className="mono w-full min-w-[640px] text-meta">
                <thead className="text-meta text-muted">
                  <tr className="text-right">
                    <th className="py-1 text-left font-normal">계약일</th>
                    <th className="text-left font-normal">단지</th>
                    <th className="font-normal">전용</th>
                    <th className="font-normal">층</th>
                    <th className="font-normal">종전</th>
                    <th className="font-normal">갱신</th>
                    <th className="font-normal">변동</th>
                  </tr>
                </thead>
                <tbody>
                  {drops.map((r) => (
                    <tr key={r.id} className="border-t border-line text-right hover:bg-wash">
                      <td className="py-1.5 text-left">{r.deal_date}</td>
                      <td className="text-left font-sans">
                        <ComplexLink aptSeq={r.apt_seq} name={r.apt_nm} where={`${r.sigungu_name} ${r.umd_nm ?? ""}`} area={r.area_type} />
                        {r.use_rr_right && <span className="ml-1.5"><Badge>갱신요구권</Badge></span>}
                      </td>
                      <td>{r.area_type}㎡</td>
                      <td>{r.floor ?? "-"}</td>
                      <td className="text-ink-2">{formatEok(r.pre_deposit_man)}</td>
                      <td className="font-medium">{formatEok(r.deposit_man)}</td>
                      <td className="text-down">{r.change_pct.toFixed(1)}%</td>
                    </tr>
                  ))}
                  {drops.length === 0 && <EmptyRow cols={7} className="py-10">최근 3개월에 보증금을 낮춘 갱신이 없습니다.</EmptyRow>}
                </tbody>
              </table>
            </div>
          </section>

          <TableDetails>
              <table className="mono mt-2 w-full min-w-[720px] text-right text-meta">
                <thead className="text-muted">
                  <tr>
                    <th className="py-1.5 text-left font-normal">월</th>
                    <th className="font-normal">신규</th>
                    <th className="font-normal">갱신</th>
                    <th className="font-normal">갱신요구권</th>
                    <th className="font-normal">전세 갱신</th>
                    <th className="font-normal">합의 변동</th>
                    <th className="font-normal">요구권 변동</th>
                    <th className="font-normal">감액</th>
                    <th className="font-normal">증액</th>
                  </tr>
                </thead>
                <tbody>
                  {[...months].reverse().map((m) => {
                    const r = at(m);
                    return (
                      <tr key={m} className="border-t border-line">
                        <td className="py-1.5 text-left"><MonthLabel ym={m} partial={m >= partialYm} /></td>
                        <td>{r?.new_count ?? 0}</td>
                        <td>{r?.renew_count ?? 0}</td>
                        <td>{r?.rr_count ?? 0}</td>
                        <td>{r?.jeonse_renew_count ?? 0}</td>
                        <td>{signedPct(r?.free_change_median)}</td>
                        <td>{signedPct(r?.rr_change_median)}</td>
                        <td>{r?.down_count ?? 0}</td>
                        <td>{r?.up_count ?? 0}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
          </TableDetails>
        </Dimmed>
      </RailLayout>
    </FilterScope>
  );
}
