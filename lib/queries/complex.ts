// 단지: 검색, 기본 정보, 거래·전월세, 관심 단지 요약, 순위, K-apt 기본정보
import { cache } from "react";
import { db } from "../db";
import { escapeLike } from "../params";
import { check, selectAll } from "../supa";
import { cached } from "./cache";

export interface ComplexSearchRow {
  apt_seq: string;
  apt_nm: string;
  umd_nm: string | null;
  build_year: number | null;
  sigungu_name: string;
  trades_12m: number;
  last_deal_date: string | null;
}

export const searchComplexes = cached("searchComplexes", async (q: string, groupId: number | null): Promise<ComplexSearchRow[]> => {
  const res = await db().rpc("complex_search", { p_q: escapeLike(q), p_group_id: groupId, p_limit: 100 });
  return check(res, "complex_search") as ComplexSearchRow[];
});

export interface Complex {
  apt_seq: string;
  apt_nm: string;
  umd_nm: string | null;
  jibun: string | null;
  road_nm: string | null;
  build_year: number | null;
  regions: { sigungu_name: string; group_id: number } | null; // complexes.region_id는 스키마상 null 가능
}

const COMPLEX_COLUMNS = "apt_seq, apt_nm, umd_nm, jibun, road_nm, build_year, regions(sigungu_name, group_id)";

/** 화면과 탭 제목(generateMetadata)이 함께 부르므로 한 요청 안에서는 한 번만 조회 */
export const getComplex = cache(cached("getComplex", async (aptSeq: string): Promise<Complex | null> => {
  const res = await db()
    .from("complexes")
    .select(COMPLEX_COLUMNS)
    .eq("apt_seq", aptSeq)
    .maybeSingle();
  return check(res, "complexes") as Complex | null;
}));

export interface ComplexTrade {
  id: number;
  deal_date: string;
  price_man: number;
  area_type: number;
  area_band: number | null; // DB 면적 구간(원래 전용면적 기준) — 추이·순위와 같은 기준
  floor: number | null;
  apt_dong: string | null;
  is_direct: boolean;
  is_cancelled: boolean;
  missing_since: string | null;
  rgst_date: string | null;
  events: { type: "NEW_HIGH" | "DROP"; change_pct: number; invalidated_at: string | null }[];
}

export interface ComplexRent {
  id: number;
  deal_date: string;
  deposit_man: number;
  monthly_rent_man: number;
  rent_type: "전세" | "월세";
  area_type: number;
  area_band: number | null;
  floor: number | null;
  contract_type: string | null;
  use_rr_right: boolean | null;
}

/** 단지 거래는 수백~수천 건이라 range로 끝까지 받는다 */
export const getComplexTrades = cached("getComplexTrades", async (aptSeq: string, from: string, to: string): Promise<ComplexTrade[]> => {
  return selectAll<ComplexTrade>(
    (a, b) =>
      db()
        .from("apt_trades")
        .select("id, deal_date, price_man, area_type, area_band, floor, apt_dong, is_direct, is_cancelled, missing_since, rgst_date, events(type, change_pct, invalidated_at)")
        .eq("apt_seq", aptSeq)
        .gte("deal_ymd", from)
        .lte("deal_ymd", to)
        .order("deal_date", { ascending: false })
        .order("id", { ascending: false })
        .range(a, b),
    "apt_trades",
  );
});

export const getComplexRents = cached("getComplexRents", async (aptSeq: string, from: string, to: string): Promise<ComplexRent[]> => {
  return selectAll<ComplexRent>(
    (a, b) =>
      db()
        .from("apt_rents")
        .select("id, deal_date, deposit_man, monthly_rent_man, rent_type, area_type, area_band, floor, contract_type, use_rr_right")
        .eq("apt_seq", aptSeq)
        .is("missing_since", null)
        .gte("deal_ymd", from)
        .lte("deal_ymd", to)
        .order("deal_date", { ascending: false })
        .order("id", { ascending: false })
        .range(a, b),
    "apt_rents",
  );
});

/** 여러 단지 기본 정보 (단지 비교용) */
export const getComplexes = cached("getComplexes", async (aptSeqs: string[]): Promise<Complex[]> => {
  if (aptSeqs.length === 0) return [];
  const res = await db().from("complexes").select(COMPLEX_COLUMNS).in("apt_seq", aptSeqs);
  return check(res, "complexes") as unknown as Complex[];
});

export interface ComplexStats {
  apt_seq: string;
  apt_nm: string;
  umd_nm: string | null;
  sigungu_name: string;
  build_year: number | null;
  area_type: number | null;
  trades_12m: number | null;
  last_date: string | null;
  last_price: number | null;
  trade_median_6m: number | null;
  trade_count_6m: number | null;
  jeonse_median_6m: number | null; // 갱신 포함 전체
  jeonse_count_6m: number | null;
  jeonse_new_median_6m: number | null; // 갱신 제외
  jeonse_new_count_6m: number | null;
  peak_price: number | null;
  peak_date: string | null;
  event_type: "NEW_HIGH" | "DROP" | null;
  event_date: string | null;
  event_pct: number | null;
}

/** 관심 단지 요약: 단지마다 최근 2년 거래가 가장 많은 전용면적 기준 */
export const getComplexStats = cached("getComplexStats", async (aptSeqs: string[]): Promise<ComplexStats[]> => {
  if (aptSeqs.length === 0) return [];
  const res = await db().rpc("complex_stats", { p_apt_seqs: aptSeqs });
  return check(res, "complex_stats") as ComplexStats[];
});

// ---------- 단지 순위 ----------

export interface RankRow {
  apt_seq: string;
  apt_nm: string;
  umd_nm: string | null;
  sigungu_name: string;
  build_year: number | null;
  trades_12m: number;
  median_12m: number;
  ppa_12m: number; // 3.3㎡당 만원
  recent_median: number | null;
  recent_count: number;
  year_ago_median: number | null;
  year_ago_count: number;
  peak_price: number;
  peak_date: string;
  households: number | null; // K-apt 세대수 (짝 없는 단지는 null)
  trades_all_12m: number; // 면적 구간과 관계없이 단지 전체 12개월 매매 (회전율용)
  jeonse_median_12m: number | null; // 같은 면적 구간 12개월 전세 중위 (갱신 제외)
  jeonse_count_12m: number;
}

export const getRank = cached("getRank", async (groupId: number | null, band: number | null, end: string): Promise<RankRow[]> => {
  const res = await db().rpc("complex_rank", { p_group_id: groupId, p_area_band: band, p_end: end });
  return check(res, "complex_rank") as RankRow[];
});

// ---------- 단지 기본정보 (K-apt) ----------

export interface ComplexInfo {
  apt_seq: string;
  kapt_name: string | null;
  households: number | null;
  dong_count: number | null;
  top_floor: number | null;
  use_date: string | null;
  heat_type: string | null;
  parking: number | null;
}

/** 짝지은 K-apt 정보. 의무관리 대상이 아닌 소규모 단지 등은 결과에 없다. */
export async function getComplexInfo(aptSeqs: string[]): Promise<Map<string, ComplexInfo>> {
  if (aptSeqs.length === 0) return new Map();
  return new Map((await getComplexInfoRows(aptSeqs)).map((r) => [r.apt_seq, r]));
}

// 캐시는 JSON으로 저장되므로 Map이 아니라 행 배열을 캐시한다
const getComplexInfoRows = cached("getComplexInfoRows", async (aptSeqs: string[]): Promise<ComplexInfo[]> => {
  const res = await db()
    .from("complex_info")
    .select("apt_seq, kapt_name, households, dong_count, top_floor, use_date, heat_type, parking")
    .in("apt_seq", aptSeqs);
  return check(res, "complex_info") as ComplexInfo[];
});
