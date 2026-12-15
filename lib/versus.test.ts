import { describe, expect, it } from "vitest";
import { areaCounts, defaultArea, gapOf, peakOf, perPyeong } from "./versus";

const rows = (...areas: number[]) => areas.map((area_type) => ({ area_type }));

describe("defaultArea", () => {
  it("84㎡ 구간에서 거래가 가장 많은 타입을 고른다 (다른 구간이 더 많아도)", () => {
    expect(defaultArea(areaCounts(rows(59.9, 59.9, 59.9, 84.6, 84.9, 84.9)))).toBe(84.9);
  });
  it("84㎡ 구간이 없으면 거래가 가장 많은 타입", () => {
    expect(defaultArea(areaCounts(rows(101.9, 59.9, 59.9)))).toBe(59.9);
  });
  it("거래가 없으면 null", () => expect(defaultArea([])).toBeNull());
});

describe("gapOf", () => {
  it("A − B와 비율", () => {
    const g = gapOf(120000, 100000)!;
    expect(g.diff).toBe(20000);
    expect(g.pct).toBeCloseTo(20);
  });
  it("B가 비싸면 음수", () => expect(gapOf(80000, 100000)!.diff).toBe(-20000));
  it("한쪽이 없으면 null", () => {
    expect(gapOf(null, 1)).toBeNull();
    expect(gapOf(1, null)).toBeNull();
    expect(gapOf(1, 0)).toBeNull();
  });
});

it("perPyeong: 전용 84㎡ 8억4천 → 3.3㎡당 3,306만", () => {
  expect(perPyeong(84000, 84)).toBe(3306);
  expect(perPyeong(null, 84)).toBeNull();
  expect(perPyeong(84000, null)).toBeNull();
});

describe("peakOf", () => {
  const m = ["202601", "202602", "202603", "202604"];
  it("고점 달과 마지막 값의 비율 (빈 달은 건너뜀)", () => {
    expect(peakOf(m, [100, 200, 150, null])).toEqual({ ym: "202602", peak: 200, ratio: 75 });
  });
  it("지금이 고점이면 100%", () => expect(peakOf(m, [100, null, null, 120])).toEqual({ ym: "202604", peak: 120, ratio: 100 }));
  it("값이 없으면 null", () => expect(peakOf(m, [null, null, null, null])).toBeNull());
});
