// 거래 목록: 새로 신고된 거래, 해제된 거래
import { db } from "../db";
import { check } from "../supa";
import { addDays, kstDateOf } from "../range";
import { cached } from "./cache";

// ---------- 새로 신고된 거래 ----------

interface NewDeal {
  id: number;
  first_seen_at: string;
  apt_seq: string;
  apt_nm: string;
  umd_nm: string | null;
  sigungu_name: string;
  area_type: number;
  floor: number | null;
  deal_date: string;
}

export interface NewTrade extends NewDeal {
  price_man: number;
  is_direct: boolean;
  is_cancelled: boolean;
  prev_price: number | null; // 같은 단지·면적의 직전 유효 거래
  prev_date: string | null;
  event_type: "NEW_HIGH" | "DROP" | null;
  event_pct: number | null;
}

export interface NewRent extends NewDeal {
  deposit_man: number;
  monthly_rent_man: number;
  contract_type: string | null;
  use_rr_right: boolean | null;
  pre_deposit_man: number | null;
  pre_monthly_rent_man: number | null;
}

export const NEW_DEAL_LIMIT = 500;

/**
 * '새 신고'로 볼 첫날: 마지막 백필(과거 자료를 한꺼번에 받기)이 끝난 다음 날 (KST).
 * 백필로 처음 들어온 거래는 처음 본 시각이 받은 날이라 새 신고처럼 보이기 때문.
 * 운영 DB는 2026-09-28 한 번, 수도권 로컬 DB는 며칠에 걸친 백필이 끝나는 날. 백필 기록이 없으면 null.
 */
export const getNewDealsFloor = cached("getNewDealsFloor", async (): Promise<string | null> => {
  const res = await db().from("ingest_runs").select("finished_at")
    .eq("job", "backfill").eq("status", "ok").gt("inserted", 0)
    .order("finished_at", { ascending: false }).limit(1);
  const last = (check(res, "ingest_runs") as { finished_at: string | null }[])[0]?.finished_at;
  return last ? addDays(kstDateOf(last), 1) : null;
});

/** since(ISO 시각) 이후 수집에서 처음 본 매매, 최근 수집 순. aptSeqs를 주면 그 단지들만 (관심 단지) */
export const getNewTrades = cached("getNewTrades", async (since: string, groupId: number | null, aptSeqs?: string[]): Promise<NewTrade[]> => {
  const res = await db().rpc("new_trades", { p_since: since, p_group_id: groupId, p_limit: NEW_DEAL_LIMIT, p_apt_seqs: aptSeqs ?? null });
  return check(res, "new_trades") as NewTrade[];
});

export const getNewRents = cached("getNewRents", async (since: string, groupId: number | null, aptSeqs?: string[]): Promise<NewRent[]> => {
  const res = await db().rpc("new_rents", { p_since: since, p_group_id: groupId, p_limit: NEW_DEAL_LIMIT, p_apt_seqs: aptSeqs ?? null });
  return check(res, "new_rents") as NewRent[];
});

// ---------- 해제된 거래 ----------

export interface CancelledTrade {
  id: number;
  apt_seq: string;
  apt_nm: string;
  umd_nm: string | null;
  sigungu_name: string;
  area_type: number;
  floor: number | null;
  deal_date: string;
  cancel_date: string;
  price_man: number;
  is_direct: boolean;
  prev_max: number | null; // 계약일 직전 36개월 유효 거래 최고가
  prev_count: number;
  later_count: number; // 계약일 뒤 ~ 해제일 사이 같은 단지·면적 유효 거래
  later_max: number | null;
}

export const CANCELLED_LIMIT = 1000;

/** since(YYYY-MM-DD) 이후 해제된 매매, 최근 해제 순 */
export const getCancelledTrades = cached("getCancelledTrades", async (groupId: number | null, since: string): Promise<CancelledTrade[]> => {
  const res = await db().rpc("cancelled_trades", { p_group_id: groupId, p_since: since, p_limit: CANCELLED_LIMIT });
  return check(res, "cancelled_trades") as CancelledTrade[];
});
