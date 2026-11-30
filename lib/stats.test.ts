import { describe, expect, it } from "vitest";
import { isNewContract, isUnregistered, jeonseRatio, median, peakRecovery, pctChange, rollingMedian, sharePct } from "./stats";

describe("sharePct", () => {
  it("비중(%), 표본이 최소 건수보다 적거나 0이면 null", () => {
    expect(sharePct(1, 4)).toBe(25);
    expect(sharePct(0, 0)).toBeNull();
    expect(sharePct(2, 4, 5)).toBeNull();
    expect(sharePct(2, 5, 5)).toBe(40);
  });
});

describe("isNewContract", () => {
  it("갱신만 제외, 구분이 없는 계약은 신규로 본다", () => {
    expect(isNewContract({ contract_type: "신규" })).toBe(true);
    expect(isNewContract({ contract_type: null })).toBe(true);
    expect(isNewContract({ contract_type: "갱신" })).toBe(false);
  });
});

describe("median", () => {
  it("홀수·짝수·빈 배열", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe("peakRecovery", () => {
  const months = ["202101", "202102", "202103", "202104", "202105", "202106", "202107"];
  it("거래 건수 가중 3개월 평균의 고점과 집계 끝난 최근 달 (차트 선과 같은 값)", () => {
    // 값  9 10 11 15  7  5 99 / 건수 1 1 2 2 1 1 50 → 가중 평균: 9, 9.5, 10.25, 12.4, 11.8, 10.5 (202107은 집계 중이라 제외)
    const p = peakRecovery(months, [9, 10, 11, 15, 7, 5, 99], [1, 1, 2, 2, 1, 1, 50], "202106")!;
    expect(p.peakYm).toBe("202104");
    expect(p.peak).toBeCloseTo(12.4);
    expect(p.nowYm).toBe("202106");
    expect(p.now).toBeCloseTo(10.5);
    expect(p.ratio).toBeCloseTo((10.5 / 12.4) * 100);
  });
  it("가중 평균이므로 거래가 많은 달이 더 반영된다 (단순 평균과 다름)", () => {
    // 202103~202105: 단순 평균 (10+20+30)/3=20, 가중 (10*8+20*1+30*1)/10=13
    const p = peakRecovery(months.slice(0, 5), [10, 10, 10, 20, 30], [8, 8, 8, 1, 1], "202105")!;
    expect(p.now).toBeCloseTo((10 * 8 + 20 + 30) / 10);
  });
  it("값이 없으면 null", () => {
    expect(peakRecovery(months, months.map(() => null), months.map(() => 0), "202106")).toBeNull();
  });
});

describe("rollingMedian", () => {
  it("그 달 포함 3개월 거래를 모아 중위", () => {
    const months = ["202101", "202102", "202103", "202104", "202105"];
    const deals = [
      { ym: "202101", price: 10 },
      { ym: "202102", price: 20 },
      { ym: "202102", price: 30 },
    ];
    expect(rollingMedian(months, deals)).toEqual([10, 20, 20, 25, null]);
  });
});

describe("isUnregistered", () => {
  it("180일 넘게 등기일 없음, 해제 거래는 제외", () => {
    expect(isUnregistered({ deal_date: "2026-01-01", rgst_date: null, is_cancelled: false }, "2026-09-30")).toBe(true);
    expect(isUnregistered({ deal_date: "2026-06-01", rgst_date: null, is_cancelled: false }, "2026-09-30")).toBe(false);
    expect(isUnregistered({ deal_date: "2026-01-01", rgst_date: "2026-03-01", is_cancelled: false }, "2026-09-30")).toBe(false);
    expect(isUnregistered({ deal_date: "2026-01-01", rgst_date: null, is_cancelled: true }, "2026-09-30")).toBe(false);
  });
  it("등기일이 공개되기 전(2022년 이전) 계약은 등기일이 없어도 미등기가 아니다", () => {
    expect(isUnregistered({ deal_date: "2022-12-31", rgst_date: null, is_cancelled: false }, "2026-09-30")).toBe(false);
    expect(isUnregistered({ deal_date: "2023-01-01", rgst_date: null, is_cancelled: false }, "2026-09-30")).toBe(true);
  });
});

describe("pctChange", () => {
  it("a/b-1", () => {
    expect(pctChange(110, 100)).toBeCloseTo(10);
    expect(pctChange(null, 100)).toBeNull();
    expect(pctChange(100, 0)).toBeNull();
    expect(pctChange(0, 50000)).toBeNull();
    expect(pctChange(90, 100)).toBeCloseTo(-10);
  });
});

describe("jeonseRatio", () => {
  it("전세 ÷ 매매 × 100, 둘 중 하나라도 없거나 0이면 null", () => {
    expect(jeonseRatio(100000, 60000)).toBe(60);
    expect(jeonseRatio(null, 60000)).toBeNull();
    expect(jeonseRatio(100000, null)).toBeNull();
    expect(jeonseRatio(0, 60000)).toBeNull();
    expect(jeonseRatio(undefined, undefined)).toBeNull();
  });
});
