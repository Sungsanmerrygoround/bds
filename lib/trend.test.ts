import { describe, expect, it } from "vitest";
import { termPoints } from "./trend";

describe("termPoints", () => {
  const rows = [
    { ym: "202601", trade_median: 60000, trade_count: 10, jeonse_median: 40000, jeonse_count: 4 },
    { ym: "202603", trade_median: 90000, trade_count: 1, jeonse_median: null, jeonse_count: 0 },
  ];
  const pts = termPoints(rows, ["202601", "202602", "202603"], "202603");

  it("빠진 달은 중위가 null·건수 0, partialFrom 이후는 집계 중", () => {
    expect(pts.map((p) => [p.ym, p.trade, p.tradeCount, p.partial])).toEqual([
      ["202601", 60000, 10, false],
      ["202602", null, 0, false],
      ["202603", 90000, 1, true],
    ]);
  });

  it("3개월 평균은 건수로 가중 (거래 1건인 달은 적게 반영)", () => {
    expect(pts[1].tradeAvg).toBe(60000); // 빈 달은 앞 달로 잇는다
    expect(pts[2].tradeAvg).toBeCloseTo((60000 * 10 + 90000) / 11, 6);
    expect(pts[2].jeonseAvg).toBe(40000);
  });
});
