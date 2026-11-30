// 입주 물량: 청약홈 공고 + 직접 입력
import { db } from "../db";
import { check } from "../supa";
import { cached } from "./cache";

export interface SupplyProject {
  house_manage_no: string;
  house_nm: string;
  address: string;
  region_id: number;
  households: number;
  total_households_override: number | null;
  move_in_ym: string;
  announce_date: string | null;
  pblanc_url: string | null;
  is_excluded: boolean;
  exclude_reason: string | null;
  house_secd_nm: string | null;
  rent_secd_nm: string | null;
}

export interface ManualSupply {
  id: number;
  region_id: number;
  name: string;
  ym: string;
  households: number;
  kind: "입주" | "이주";
  note: string | null;
}

export const getSupply = cached("getSupply", async (from: string, to: string): Promise<{ projects: SupplyProject[]; manual: ManualSupply[] }> => {
  const [p, m] = await Promise.all([
    db()
      .from("supply_projects")
      .select("house_manage_no, house_nm, address, region_id, households, total_households_override, move_in_ym, announce_date, pblanc_url, is_excluded, exclude_reason, house_secd_nm, rent_secd_nm")
      .gte("move_in_ym", from)
      .lte("move_in_ym", to)
      .order("move_in_ym"),
    db().from("manual_supply").select("id, region_id, name, ym, households, kind, note").gte("ym", from).lte("ym", to).order("ym"),
  ]);
  return { projects: check(p, "supply_projects") as SupplyProject[], manual: check(m, "manual_supply") as ManualSupply[] };
});
