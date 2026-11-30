// 지역 그룹(영통·평촌·구성남·강동)과 속한 시군구
import { db } from "../db";
import { check } from "../supa";
import { cached } from "./cache";

export interface RegionGroup {
  id: number;
  name: string;
  regions: { id: number; sigungu_name: string }[];
}

export const getGroups = cached("getGroups", async (): Promise<RegionGroup[]> => {
  const res = await db()
    .from("region_groups")
    .select("id, name, regions(id, sigungu_name, sort_order)")
    .order("sort_order")
    .order("sort_order", { referencedTable: "regions" });
  return check(res, "region_groups") as RegionGroup[];
});
