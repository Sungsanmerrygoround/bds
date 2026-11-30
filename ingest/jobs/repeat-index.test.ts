import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { staleRows } from "./repeat-index";

// 실제로 보내지는 PostgREST 요청(주소)만 확인한다 — 보내지는 않음
const db = createClient("http://localhost", "test-key", { auth: { persistSession: false } });
const key = { group_id: 3, area_band: 84, method: "bmn" };

describe("repeat 작업: 범위 밖 행 정리", () => {
  it("계산 범위가 있으면 같은 그룹·면적대·방식에서 첫 달 앞·마지막 달 뒤만 지운다", () => {
    const q = staleRows(db, key, "202109", "202611") as unknown as { method: string; url: URL };
    expect(q.method).toBe("DELETE");
    const p = q.url.searchParams;
    expect([p.get("group_id"), p.get("area_band"), p.get("method")]).toEqual(["eq.3", "eq.84", "eq.bmn"]);
    expect(p.get("or")).toBe("(ym.lt.202109,ym.gt.202611)");
  });

  it("쌍이 없어 계산 결과가 비면 그 그룹·면적대의 행을 모두 지운다", () => {
    const q = staleRows(db, key) as unknown as { url: URL };
    expect(q.url.searchParams.get("or")).toBeNull();
    expect(q.url.searchParams.get("group_id")).toBe("eq.3");
  });
});
