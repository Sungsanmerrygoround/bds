// 전월세: 전세 갱신, 월세 비중·전환율
import { db } from "../db";
import { check } from "../supa";
import { cached } from "./cache";

// ---------- 전세 갱신 ----------

export interface RenewalRow {
  ym: string;
  new_count: number;
  renew_count: number;
  rr_count: number;
  jeonse_renew_count: number;
  change_median: number | null; // %, 전세→전세 갱신 전체
  down_count: number;
  up_count: number;
  free_count: number; // 갱신요구권 없이 합의한 전세 갱신
  free_change_median: number | null;
  rr_jeonse_count: number; // 갱신요구권 쓴 전세 갱신 (인상 상한 5%)
  rr_change_median: number | null;
}

export const getRenewal = cached("getRenewal", async (groupId: number | null, band: number | null, from: string, to: string): Promise<RenewalRow[]> => {
  const res = await db().rpc("renewal_monthly", { p_group_id: groupId, p_area_band: band, p_from: from, p_to: to });
  return check(res, "renewal_monthly") as RenewalRow[];
});

export interface RenewalDrop {
  id: number;
  apt_seq: string;
  apt_nm: string;
  umd_nm: string | null;
  sigungu_name: string;
  area_type: number;
  floor: number | null;
  deal_date: string;
  deposit_man: number;
  pre_deposit_man: number;
  change_pct: number;
  use_rr_right: boolean | null;
}

export const getRenewalDrops = cached("getRenewalDrops", async (groupId: number | null, band: number | null, since: string, limit: number = 50): Promise<RenewalDrop[]> => {
  const res = await db().rpc("renewal_drops", { p_group_id: groupId, p_area_band: band, p_since: since, p_limit: limit });
  return check(res, "renewal_drops") as RenewalDrop[];
});

// ---------- 월세 ----------

export interface RentMonthlyRow {
  ym: string;
  jeonse_count: number;
  wolse_count: number;
  jeonse_new_count: number; // 갱신 제외
  wolse_new_count: number;
  wolse_deposit_median: number | null; // 갱신 제외 월세의 보증금 중위
  wolse_rent_median: number | null;
  conv_rate_median: number | null; // 전월세 전환율(%) 중위
  conv_count: number; // 전환율을 계산할 수 있었던 계약 수
}

export const getRentMonthly = cached("getRentMonthly", async (groupId: number | null, band: number | null, from: string, to: string): Promise<RentMonthlyRow[]> => {
  const res = await db().rpc("rent_monthly", { p_group_id: groupId, p_area_band: band, p_from: from, p_to: to });
  return check(res, "rent_monthly") as RentMonthlyRow[];
});
