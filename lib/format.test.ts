import { describe, expect, it } from "vitest";
import { complexFacts, deltaTone, eokNumber, eokParts, formatCount, formatDelta, formatEok, formatHouseholds, householdParts, shortDate, shortYm, shortPlace, signedPct, yearAgoDelta } from "./format";

describe("단지 기본정보 표시", () => {
  it("formatHouseholds", () => {
    expect(formatHouseholds(5678)).toBe("5,678세대");
    expect(formatHouseholds(null)).toBe("-");
  });
  it("complexFacts: 있는 값만, 주차는 세대당", () => {
    expect(complexFacts({ households: 210, dong_count: 6, top_floor: 10, use_date: "1998-10-30", heat_type: "개별난방", parking: 253 }))
      .toEqual(["210세대", "6개 동", "최고 10층", "1998.10 사용승인", "주차 세대당 1.20대", "개별난방"]);
    expect(complexFacts({ households: 210, dong_count: null, top_floor: 0, use_date: null, heat_type: null, parking: null }))
      .toEqual(["210세대"]);
  });
});

describe("변동 표시", () => {
  it("signedPct: 음수는 수학 기호 −, 자릿수 지정, 없으면 -", () => {
    expect(signedPct(1.234)).toBe("+1.2%");
    expect(signedPct(-0.456, 2)).toBe("−0.46%");
    expect(signedPct(0)).toBe("0.0%");
    expect(signedPct(null)).toBe("-");
    // 기존 renewal·MetricChart의 1자리, WeeklyChart의 2자리 표기와 같음
    expect(signedPct(-5)).toBe("−5.0%");
    expect(signedPct(0.62, 2)).toBe("+0.62%");
  });
  it("formatDelta·deltaTone: 0은 상승 쪽", () => {
    expect(formatDelta(3.21)).toBe("▲ +3.2%");
    expect(formatDelta(-1, "%p")).toBe("▼ −1.0%p");
    expect(formatDelta(0)).toBe("▲ +0.0%");
    expect(formatDelta(null)).toBeNull();
    expect([deltaTone(0), deltaTone(-0.1), deltaTone(null)]).toEqual(["up", "down", "muted"]);
  });
  it("yearAgoDelta: 1년 전과의 차이, 한쪽이 없으면 표시 없음", () => {
    expect(yearAgoDelta(46.1, 26.8)).toEqual({ sub: "▲ +19.3%p 1년 전 대비", subTone: "up" });
    expect(yearAgoDelta(3, 5, "%")).toEqual({ sub: "▼ −2.0% 1년 전 대비", subTone: "down" });
    expect(yearAgoDelta(null, 5)).toEqual({ sub: undefined, subTone: "muted" });
    expect(yearAgoDelta(5, undefined)).toEqual({ sub: undefined, subTone: "muted" });
  });
});

describe("짧은 표시", () => {
  it("formatCount: 천 단위 쉼표, 없으면 -", () => {
    expect(formatCount(1234)).toBe("1,234");
    expect(formatCount(0)).toBe("0");
    expect(formatCount(null)).toBe("-");
    expect(formatCount(undefined)).toBe("-");
  });
  it("shortDate", () => {
    expect(shortDate("2026-09-18")).toBe("26.09.18");
  });
});

describe("억·연월 표시", () => {
  it("eokNumber·formatEok: 만원 → 억 (소수 둘째 자리), 없으면 -", () => {
    expect(eokNumber(82500)).toBe("8.25");
    expect(formatEok(82500)).toBe("8.25억");
    expect(eokNumber(null)).toBe("-");
    expect(formatEok(undefined)).toBe("-");
    expect(formatEok(Number.NaN)).toBe("-");
  });
  it("shortYm", () => {
    expect(shortYm("202609")).toBe("26.09");
  });
});

describe("지표 카드 숫자·단위 나누기", () => {
  it("eokParts·householdParts: 값 없으면 단위 없이 -", () => {
    expect(eokParts(82500)).toEqual({ value: "8.25", unit: "억" });
    expect(eokParts(null)).toEqual({ value: "-" });
    expect(householdParts(6972)).toEqual({ value: "6,972", unit: "세대" });
    expect(householdParts(undefined)).toEqual({ value: "-" });
  });
});

describe("shortPlace", () => {
  it("시·도를 빼고 구와 동만 남긴다", () => {
    expect(shortPlace("수원시 영통구", "망포동")).toBe("영통구 망포동");
    expect(shortPlace("서울 강동구", "고덕동")).toBe("강동구 고덕동");
  });
  it("동이 없으면 구만", () => {
    expect(shortPlace("안양시 동안구", null)).toBe("동안구");
    expect(shortPlace("성남시 수정구", " ")).toBe("수정구");
  });
});
