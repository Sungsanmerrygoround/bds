import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Dimmed, FilterScope, OptionList, RailLayout, RangeList } from "../../_components/Filters";
import { DealScatter, Legend, type DealDot } from "../../_components/Charts";
import { FavButton } from "../../_components/FavButton";
import { outlineLinkCls } from "../../_components/styles";
import { Badge, Card, Stat } from "../../_components/ui";
import { getFavorites } from "@/lib/favorites";
import { complexFacts, formatEok, formatPct } from "@/lib/format";
import { isAptSeq, paramStr, safeDecode } from "@/lib/params";
import { getComplex, getComplexInfo, getComplexRents, getComplexTrades } from "@/lib/queries";
import { currentYm, monthsAgo, rangeLabel, resolveRange, todayKst } from "@/lib/range";
import { isNewContract, isUnregistered, jeonseRatio, median, UNREGISTERED_DAYS } from "@/lib/stats";

const TABLE_ROWS = 50;
const ts = (date: string) => Date.parse(`${date}T00:00:00Z`);

/** 전용면적 타입별 건수 */
function countByArea(rows: { area_type: number }[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const r of rows) out.set(r.area_type, (out.get(r.area_type) ?? 0) + 1);
  return out;
}

export async function generateMetadata({ params }: PageProps<"/complex/[aptSeq]">): Promise<Metadata> {
  const aptSeq = safeDecode((await params).aptSeq);
  const complex = aptSeq && isAptSeq(aptSeq) ? await getComplex(aptSeq) : null;
  return { title: complex?.apt_nm ?? "단지" };
}

export default async function ComplexPage({ params, searchParams }: PageProps<"/complex/[aptSeq]">) {
  const { aptSeq: raw } = await params;
  // 단지 코드 형식이 아닌 주소는 DB 조회 없이 404
  const aptSeq = safeDecode(raw);
  if (!aptSeq || !isAptSeq(aptSeq)) notFound();
  const sp = await searchParams;
  const range = resolveRange(sp);

  // 단지가 있는지 먼저 본다: 형식만 맞는 없는 코드에 거래·전월세·기본정보 조회가 나가지 않게 (getComplex는 메타데이터와 react cache로 공유)
  const complex = await getComplex(aptSeq);
  if (!complex) notFound();
  const [trades, rents, favs, infos] = await Promise.all([
    getComplexTrades(aptSeq, range.from, range.to),
    getComplexRents(aptSeq, range.from, range.to),
    getFavorites(),
    getComplexInfo([aptSeq]),
  ]);
  const info = infos.get(aptSeq);

  // 면적 타입: 기간 내 거래 수 많은 순. 기본값은 매매가 가장 많은 타입.
  const counts = countByArea([...trades, ...rents]);
  const areas = [...counts.keys()].sort((a, b) => a - b);
  const defaultArea = [...countByArea(trades).entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? areas[0];
  const areaParam = paramStr(sp.area);
  const area = areaParam === "all" ? null : areas.find((a) => String(a) === areaParam) ?? defaultArea ?? null;

  const t = trades.filter((r) => area == null || r.area_type === area);
  const rt = rents.filter((r) => area == null || r.area_type === area);
  const validTrades = t.filter((r) => !r.is_cancelled && !r.missing_since);
  const jeonse = rt.filter((r) => r.rent_type === "전세");

  const tradeDots: DealDot[] = validTrades.map((r) => {
    const ev = r.events.find((e) => !e.invalidated_at);
    return {
      t: ts(r.deal_date), price: r.price_man, kind: "매매", date: r.deal_date, floor: r.floor, direct: r.is_direct,
      tag: ev ? `${ev.type === "NEW_HIGH" ? "신고가" : "하락"} ${formatPct(ev.change_pct)}` : undefined,
    };
  });
  const jeonseDots: DealDot[] = jeonse.map((r) => ({
    t: ts(r.deal_date), price: r.deposit_man, kind: "전세", date: r.deal_date, floor: r.floor, direct: false, renewal: !isNewContract(r),
    tag: r.contract_type ? `${r.contract_type}${r.use_rr_right ? "(갱신요구권)" : ""}` : undefined,
  }));

  const today = todayKst();
  const unregistered = validTrades.filter((r) => isUnregistered(r, today)).length;

  // 요약
  const lastTrade = validTrades[0];
  const maxTrade = validTrades.reduce<number | null>((m, r) => (m == null || r.price_man > m ? r.price_man : m), null);
  const recentCut = monthsAgo(3);
  // 전세 중위는 갱신 제외: 갱신 계약은 종전 보증금에 묶여 지금 시세보다 낮다
  const recentJeonseAll = jeonse.filter((r) => r.deal_date >= recentCut);
  const recentJeonseNew = recentJeonseAll.filter(isNewContract);
  const recentJeonse = median(recentJeonseNew.map((r) => r.deposit_man));
  const recentRenewals = recentJeonseAll.length - recentJeonseNew.length;
  const recentTrade = median(validTrades.filter((r) => r.deal_date >= recentCut).map((r) => r.price_man));
  const ratio = jeonseRatio(recentTrade, recentJeonse);

  return (
    <FilterScope>
      <Link href="/complex" className="py-1.5 text-body text-ink-2 hover:underline">← 단지 목록</Link>
      <div className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-1">
        <h1 className="text-title font-semibold">{complex.apt_nm}</h1>
        <FavButton aptSeq={complex.apt_seq} on={favs.includes(complex.apt_seq)} name={complex.apt_nm} size="lg" />
        <Link href={`/complex/compare?ids=${encodeURIComponent(complex.apt_seq)}`} className={`ml-auto ${outlineLinkCls}`}>
          다른 단지와 비교
        </Link>
      </div>
      <p className={`text-body text-ink-2 ${info ? "" : "mb-4"}`}>
        {complex.regions?.sigungu_name} {complex.umd_nm} {complex.jibun}
        {complex.road_nm && ` · ${complex.road_nm}`}
        {complex.build_year && ` · ${complex.build_year}년 준공`}
      </p>
      {info && (
        <p className="mb-4 mt-0.5 text-body text-ink-2" data-testid="complex-facts">
          {complexFacts(info).join(" · ")}
          <span className="ml-1.5 text-meta text-muted">K-apt{info.kapt_name && info.kapt_name !== complex.apt_nm ? ` ‘${info.kapt_name}’` : ""}</span>
        </p>
      )}

      <RailLayout
        summary={[area == null ? "전체 면적" : `${area}㎡`, rangeLabel(range)]}
        rail={
          <>
            <RangeList rangeKey={range.key} from={range.from} to={range.to} max={currentYm()} />
            <OptionList
              label="전용면적 · 기간 내 거래"
              param="area"
              value={area == null ? "all" : String(area)}
              options={[
                ...areas.map((a) => ({ value: String(a), label: `${a}㎡`, aside: `${counts.get(a)}건` })),
                { value: "all", label: "전체" },
              ]}
            />
          </>
        }
      >
      <Dimmed>
        <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Stat label="최근 매매" value={formatEok(lastTrade?.price_man)} sub={lastTrade ? `${lastTrade.deal_date} · ${lastTrade.floor ?? "-"}층` : undefined} />
          <Stat label="기간 내 최고가" value={formatEok(maxTrade)} />
          <Stat label="최근 3개월 매매 중위" value={formatEok(recentTrade)} />
          <Stat
            label="최근 3개월 전세 중위"
            value={formatEok(recentJeonse)}
            sub={[
              ratio == null ? null : `전세가율 ${Math.round(ratio)}%`,
              recentJeonseAll.length > 0 ? `신규 ${recentJeonseNew.length}건${recentRenewals > 0 ? ` (갱신 ${recentRenewals}건 제외)` : ""}` : null,
            ].filter(Boolean).join(" · ") || undefined}
          />
        </div>

        <Card
          title="거래 분포"
          subtitle="점 하나가 거래 한 건. 해제·정정 거래 제외."
          right={<Legend items={[{ color: "var(--series-1)", label: "매매" }, { color: "var(--series-2)", label: "전세" }, { color: "var(--series-2)", label: "전세 갱신", hollow: true }, { color: "var(--series-1)", label: "직거래", hollow: true }]} />}
        >
          {tradeDots.length + jeonseDots.length === 0 ? (
            <p className="py-16 text-center text-body text-muted">이 기간에 거래가 없습니다.</p>
          ) : (
            <DealScatter trades={tradeDots} jeonse={jeonseDots} from={range.from} to={range.to} />
          )}
        </Card>

        <div className="grid gap-4 xl:grid-cols-2">
          <Card
            title={`매매 ${t.length}건`}
            subtitle={
              [
                t.length > TABLE_ROWS ? `최근 ${TABLE_ROWS}건` : null,
                unregistered ? `미등기 ${unregistered}건: 계약 후 ${UNREGISTERED_DAYS}일이 지나도 등기 정보가 없는 거래` : null,
              ].filter(Boolean).join(" · ") || undefined
            }
          >
            <table className="mono w-full text-meta">
              <thead className="text-meta text-muted">
                <tr className="text-right">
                  <th className="py-1 text-left font-normal">계약일</th>
                  <th className="font-normal">전용</th>
                  <th className="font-normal">층</th>
                  <th className="font-normal">거래가</th>
                  <th className="text-left font-normal"><span className="pl-3">비고</span></th>
                </tr>
              </thead>
              <tbody>
                {t.slice(0, TABLE_ROWS).map((r) => {
                  const bad = r.is_cancelled || !!r.missing_since;
                  const ev = r.events.find((e) => !e.invalidated_at);
                  return (
                    <tr key={r.id} className={`border-t border-line text-right ${bad ? "text-muted line-through" : ""}`}>
                      <td className="py-1.5 text-left">{r.deal_date}</td>
                      <td>{r.area_type}</td>
                      <td>{r.floor ?? "-"}</td>
                      <td className="font-medium">{formatEok(r.price_man)}</td>
                      <td className="text-left">
                        <span className="inline-flex flex-wrap gap-1 pl-3">
                          {ev && (ev.type === "NEW_HIGH" ? <Badge tone="up">▲ 신고가</Badge> : <Badge tone="down">▼ 하락</Badge>)}
                          {r.is_direct && <Badge>직거래</Badge>}
                          {!bad && isUnregistered(r, today) && <Badge tone="warn">미등기</Badge>}
                          {r.is_cancelled && <Badge>해제</Badge>}
                          {r.missing_since && !r.is_cancelled && <Badge>정정·삭제</Badge>}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          <Card title={`전월세 ${rt.length}건`} subtitle={rt.length > TABLE_ROWS ? `최근 ${TABLE_ROWS}건` : undefined}>
            <table className="mono w-full text-meta">
              <thead className="text-meta text-muted">
                <tr className="text-right">
                  <th className="py-1 text-left font-normal">계약일</th>
                  <th className="font-normal">전용</th>
                  <th className="font-normal">층</th>
                  <th className="font-normal">보증금</th>
                  <th className="font-normal">월세</th>
                  <th className="text-left font-normal"><span className="pl-3">구분</span></th>
                </tr>
              </thead>
              <tbody>
                {rt.slice(0, TABLE_ROWS).map((r) => (
                  <tr key={r.id} className="border-t border-line text-right">
                    <td className="py-1.5 text-left">{r.deal_date}</td>
                    <td>{r.area_type}</td>
                    <td>{r.floor ?? "-"}</td>
                    <td className="font-medium">{formatEok(r.deposit_man)}</td>
                    <td>{r.monthly_rent_man ? `${r.monthly_rent_man}만` : "-"}</td>
                    <td className="text-left">
                      <span className="inline-flex gap-1 pl-3">
                        <Badge>{r.rent_type}</Badge>
                        {r.contract_type && <Badge>{r.contract_type}</Badge>}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      </Dimmed>
      </RailLayout>
    </FilterScope>
  );
}
