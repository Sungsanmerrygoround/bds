import { describe, expect, it } from "vitest";
import { orderTasks } from "./deals";

describe("orderTasks", () => {
  it("backfill은 최근 달부터, 한 달에 모든 지역을 채운다", () => {
    const t = orderTasks("backfill", ["11740", "41117"], ["202501", "202502"], ["trade", "rent"]);
    expect(t.map((x) => `${x.ym} ${x.lawd} ${x.kind}`)).toEqual([
      "202502 11740 trade", "202502 11740 rent", "202502 41117 trade", "202502 41117 rent",
      "202501 11740 trade", "202501 11740 rent", "202501 41117 trade", "202501 41117 rent",
    ]);
  });

  it("daily는 지역마다 달 순서대로", () => {
    const t = orderTasks("daily", ["11740", "41117"], ["202501", "202502"], ["trade"]);
    expect(t.map((x) => `${x.lawd} ${x.ym}`)).toEqual(["11740 202501", "11740 202502", "41117 202501", "41117 202502"]);
  });

  it("API에 자료가 없는 달은 부르지 않는다 (전월세 2011-01 전, 매매 2006-01 전)", () => {
    const t = orderTasks("backfill", ["11740"], ["200512", "201012", "201101"], ["trade", "rent"]);
    expect(t.map((x) => `${x.ym} ${x.kind}`)).toEqual(["201101 trade", "201101 rent", "201012 trade"]);
  });
});
