// 추이 화면의 월별·주별 지표: 실거래 중위가, 금리, 부동산원 주간 지수, 같은 단지 반복 거래 지수
import { db } from "../db";
import { check, selectAll } from "../supa";
import { cached } from "./cache";

export interface TrendRow {
  ym: string;
  trade_median: number | null;
  trade_count: number;
  jeonse_median: number | null;
  jeonse_count: number;
}

/** 전세 중위가 기준: new = 갱신 계약 제외(지금 새로 계약하는 시세), all = 갱신 포함 전체 */
export type JeonseBasis = "new" | "all";

/** jeonse_median·jeonse_count는 고른 기준의 값 (기본: 갱신 제외) */
export const getTrend = cached("getTrend", async (groupId: number, band: number | null, from: string, to: string, jeonse: JeonseBasis = "new"): Promise<TrendRow[]> => {
  const res = await db().rpc("trend_monthly", { p_group_id: groupId, p_area_band: band, p_from: from, p_to: to });
  const rows = check(res, "trend_monthly") as (TrendRow & { jeonse_new_median: number | null; jeonse_new_count: number })[];
  return rows.map(({ jeonse_new_median, jeonse_new_count, ...r }) =>
    jeonse === "new" ? { ...r, jeonse_median: jeonse_new_median, jeonse_count: jeonse_new_count } : r);
});

// ---------- 금리 (전국, 월별) ----------

export interface RateRow {
  series: "base" | "mortgage";
  ym: string;
  value: number;
}

export const getRates = cached("getRates", async (from: string, to: string): Promise<RateRow[]> => {
  const res = await db().from("rates_monthly").select("series, ym, value").gte("ym", from).lte("ym", to).order("ym");
  return check(res, "rates_monthly") as RateRow[];
});

// ---------- 부동산원 주간 지수 (시군구) ----------

export interface WeeklyIndexRow {
  region_id: number;
  kind: "sale" | "jeonse";
  week_date: string;
  value: number;
}

/** from·to는 YYYY-MM-DD. 여러 구 × 2종 × 5년이면 천 행이 넘어 나눠 받는다. */
export const getWeeklyIndex = cached("getWeeklyIndex", async (regionIds: number[], kinds: ("sale" | "jeonse")[], from: string, to: string): Promise<WeeklyIndexRow[]> => {
  return selectAll<WeeklyIndexRow>(
    (a, b) =>
      db()
        .from("price_index_weekly")
        .select("region_id, kind, week_date, value")
        .in("region_id", regionIds)
        .in("kind", kinds)
        .gte("week_date", from)
        .lte("week_date", to)
        .order("week_date")
        .order("region_id")
        .order("kind")
        .range(a, b),
    "price_index_weekly",
  );
});

// ---------- 같은 단지 반복 거래 지수 ----------

export interface RepeatIndexRow {
  ym: string;
  value: number | null; // 보관 첫 달 = 100. 표본이 모자란 달은 null
  pairs: number;
}

/**
 * 수집 작업(repeat)이 계산해 둔 지수. band null = 전체 면적(표에는 0).
 * 표가 아직 없으면(마이그레이션 22 적용 전) 빈 배열 — 화면은 패널을 숨긴다.
 */
export const getRepeatIndex = cached("getRepeatIndex", async (groupId: number, band: number | null): Promise<RepeatIndexRow[]> => {
  const res = await db()
    .from("repeat_index_monthly")
    .select("ym, value, pairs")
    .eq("group_id", groupId)
    .eq("area_band", band ?? 0)
    .eq("method", "bmn")
    .order("ym");
  if (res.error && ["PGRST205", "42P01"].includes(res.error.code)) return [];
  return check(res, "repeat_index_monthly") as RepeatIndexRow[];
});
