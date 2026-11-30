// 추이 화면의 월별 점: DB 월별 행 → 빠진 달 없는 점 목록 + 3개월 거래 건수 가중 평균
import { rollingWeighted } from "./chart";

export interface TermPoint {
  ym: string;
  trade: number | null; // 만원
  jeonse: number | null;
  tradeCount: number;
  jeonseCount: number;
  partial: boolean; // 신고 기한 안이라 집계 중
  tradeAvg: number | null; // 3개월 거래 건수 가중 평균 (만원)
  jeonseAvg: number | null;
}

/**
 * months 순서대로 점을 만든다(행이 없는 달은 중위가 null·건수 0). partialFrom 이후 달은 집계 중.
 * 3개월 평균은 넘겨 준 달 전체로 계산하므로, 보관 기간 전체를 넘겨야 선택 기간 첫 달도 앞 두 달을 반영한다.
 */
export function termPoints(
  rows: { ym: string; trade_median: number | null; trade_count: number; jeonse_median: number | null; jeonse_count: number }[],
  months: string[],
  partialFrom: string,
): TermPoint[] {
  const byYm = new Map(rows.map((r) => [r.ym, r]));
  const base = months.map((ym) => {
    const r = byYm.get(ym);
    return {
      ym,
      trade: r?.trade_median ?? null,
      jeonse: r?.jeonse_median ?? null,
      tradeCount: r?.trade_count ?? 0,
      jeonseCount: r?.jeonse_count ?? 0,
      partial: ym >= partialFrom,
    };
  });
  const tradeAvg = rollingWeighted(base.map((d) => d.trade), base.map((d) => d.tradeCount));
  const jeonseAvg = rollingWeighted(base.map((d) => d.jeonse), base.map((d) => d.jeonseCount));
  return base.map((d, i) => ({ ...d, tradeAvg: tradeAvg[i], jeonseAvg: jeonseAvg[i] }));
}
