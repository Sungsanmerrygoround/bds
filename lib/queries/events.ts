// 신고가·하락 이벤트와 상단 신고가 띠
import { db } from "../db";
import { RGST_PUBLISHED_FROM } from "../stats";
import { check } from "../supa";
import { cached } from "./cache";

export interface EventRow {
  id: number;
  type: "NEW_HIGH" | "DROP";
  apt_seq: string;
  area_type: number;
  deal_date: string;
  price_man: number;
  ref_price_man: number;
  ref_sample_count: number;
  change_pct: number;
  is_direct: boolean;
  detected_at: string;
  invalidated_at: string | null;
  apt_trades: { floor: number | null; rgst_date: string | null; is_cancelled: boolean } | null;
  complexes: { apt_nm: string; umd_nm: string | null; regions: { group_id: number; sigungu_name: string } };
}

/** 신고가·하락 화면 한 쪽에 보여 줄 건수 */
export const EVENT_PAGE = 200;

export interface EventFilter {
  type: "NEW_HIGH" | "DROP" | null;
  groupId: number | null;
  minSamples: number;
  includeDirect: boolean;
  includeInvalid: boolean;
  since: string;
}

/** 조건에 맞는 이벤트 조회 (select에 complexes!inner(regions!inner(group_id))가 있어야 지역 조건이 걸린다) */
function eventQuery(select: string, f: EventFilter, count?: "exact") {
  let q = db().from("events").select(select, count ? { count, head: true } : undefined)
    .gte("deal_date", f.since)
    .gte("ref_sample_count", f.minSamples);
  if (f.type) q = q.eq("type", f.type);
  if (f.groupId) q = q.eq("complexes.regions.group_id", f.groupId);
  if (!f.includeDirect) q = q.eq("is_direct", false);
  if (!f.includeInvalid) q = q.is("invalidated_at", null);
  return q;
}

/** page(0부터)번째 쪽의 이벤트, 계약일 최신순 */
export const getEvents = cached("getEvents", async (f: EventFilter, page: number): Promise<EventRow[]> => {
  const q = eventQuery(
    "id, type, apt_seq, area_type, deal_date, price_man, ref_price_man, ref_sample_count, change_pct, is_direct, detected_at, invalidated_at," +
      " apt_trades(floor, rgst_date, is_cancelled), complexes!inner(apt_nm, umd_nm, regions!inner(group_id, sigungu_name))",
    f,
  )
    .order("deal_date", { ascending: false })
    .order("id", { ascending: false })
    .range(page * EVENT_PAGE, (page + 1) * EVENT_PAGE - 1);
  return check(await q, "events") as unknown as EventRow[];
});

const COUNT_SELECT = "id, complexes!inner(regions!inner(group_id))";

async function countOf(q: PromiseLike<{ count: number | null; error: { message: string } | null }>, what: string): Promise<number> {
  const res = await q;
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.count ?? 0;
}

/**
 * 조건에 맞는 전체 건수 (쪽 나눔과 관계없이): 신고가·하락, 그리고 미등기
 * (등기일 공개 이후 ~ unregBefore 사이 계약 중 등기 정보 없고 해제되지 않은 거래 — lib/stats isUnregistered와 같은 기준).
 */
export const getEventCounts = cached("getEventCounts", async (f: EventFilter, unregBefore: string): Promise<{ highs: number; drops: number; unreg: number }> => {
  const [highs, drops, unreg] = await Promise.all([
    f.type === "DROP" ? 0 : countOf(eventQuery(COUNT_SELECT, { ...f, type: "NEW_HIGH" }, "exact"), "events count"),
    f.type === "NEW_HIGH" ? 0 : countOf(eventQuery(COUNT_SELECT, { ...f, type: "DROP" }, "exact"), "events count"),
    countOf(
      eventQuery(`${COUNT_SELECT}, apt_trades!inner(rgst_date, is_cancelled)`, f, "exact")
        .gte("deal_date", RGST_PUBLISHED_FROM)
        .lt("deal_date", unregBefore)
        .is("apt_trades.rgst_date", null)
        .eq("apt_trades.is_cancelled", false),
      "events unreg count",
    ),
  ]);
  return { highs, drops, unreg };
});

export interface TickerRow {
  id: number;
  apt_seq: string;
  area_type: number;
  deal_date: string;
  price_man: number;
  change_pct: number;
  complexes: { apt_nm: string };
}

/** 상단 티커: 유효한 최근 신고가 (비교 거래 3건 이상, 직거래 제외) */
export const getTicker = cached("getTicker", async (limit: number = 12): Promise<TickerRow[]> => {
  const res = await db()
    .from("events")
    .select("id, apt_seq, area_type, deal_date, price_man, change_pct, complexes!inner(apt_nm)")
    .eq("type", "NEW_HIGH")
    .is("invalidated_at", null)
    .eq("is_direct", false)
    .gte("ref_sample_count", 3)
    .order("deal_date", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  return check(res, "ticker") as unknown as TickerRow[];
});
