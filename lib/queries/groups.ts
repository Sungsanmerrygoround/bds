// 지역(시군구) 목록. 그룹 하나 = 시군구 하나 (2026-12-14부터).
// 수집 대상(is_active)인 지역만: 클라우드는 관심 지역 몇 곳, 수도권 로컬 DB는 서울·인천·경기 전체.
import { db } from "../db";
import { sidoOf } from "../groups";
import { check } from "../supa";
import { cached } from "./cache";

export interface RegionGroup {
  id: number;
  name: string;
  regions: { id: number; sigungu_name: string; lawd_cd: string; sido: string }[];
}

export const getGroups = cached("getGroups", async (): Promise<RegionGroup[]> => {
  const res = await db()
    .from("region_groups")
    .select("id, name, regions!inner(id, sigungu_name, lawd_cd, sort_order)")
    .eq("regions.is_active", true)
    .order("sort_order")
    .order("sort_order", { referencedTable: "regions" });
  const groups = check(res, "region_groups") as { id: number; name: string; regions: { id: number; sigungu_name: string; lawd_cd: string }[] }[];
  return groups.map((g) => ({ ...g, regions: g.regions.map((r) => ({ ...r, sido: sidoOf(r.lawd_cd) })) }));
});
