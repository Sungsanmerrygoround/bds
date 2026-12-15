import { describe, expect, it } from "vitest";
import { changePct, linearY, monoWidth, placeXTicks, meanSeries, monotoneSlopes, monthEndValues, niceTicks, rebase, rebaseAt, rollingWeighted, runs, seriesPaths, spreadLabels, timeScale, toIndex, weekScale, weeklyValues } from "./chart";
import { monthsBetween } from "./range";

describe("chart", () => {
  it("niceTicks: 1·2·5 간격, 범위를 감싼다", () => {
    expect(niceTicks(6.5, 27.75, 5)).toEqual([5, 10, 15, 20, 25, 30]);
    expect(niceTicks(28.8, 53.7, 4)).toEqual([20, 30, 40, 50, 60]);
    expect(niceTicks(0, 622, 4)).toEqual([0, 200, 400, 600, 800]);
    expect(niceTicks(5, 5)).toEqual([4, 4.5, 5, 5.5, 6]);
  });

  it("runs: null로 끊긴 구간", () => {
    expect(runs([1, 2, null, 3, null, null, 4, 5])).toEqual([[0, 1], [3, 3], [6, 7]]);
    expect(runs([null, null])).toEqual([]);
  });

  it("monotoneSlopes: 극값에서 기울기 0 (넘침 없음)", () => {
    const t = monotoneSlopes([[0, 0], [1, 10], [2, 0]]);
    expect(t[1]).toBe(0);
  });

  it("toIndex: 첫 거래 3개월 평균 = 100, 빈 달은 건너뜀", () => {
    const a = toIndex([null, 90, 100, 110, 150]);
    expect(a[0]).toBeNull();
    [90, 100, 110, 150].forEach((v, i) => expect(a[i + 1]).toBeCloseTo(v, 9));
    const b = toIndex([100, 200]);
    expect(b[0]).toBeCloseTo(200 / 3, 9);
    expect(b[1]).toBeCloseTo(400 / 3, 9);
    expect(toIndex([null, null])).toEqual([null, null]);
  });

  it("rebaseAt·meanSeries: 고른 자리 = 100, 자리별 평균은 하나라도 비면 null", () => {
    expect(rebaseAt([50, 100, null, 150], 1)).toEqual([50, 100, null, 150]);
    expect(rebaseAt([50, 200, 100], 2)).toEqual([50, 200, 100]);
    expect(rebaseAt([null, 4, 6], 0)).toEqual([null, null, null]); // 기준 자리가 비면 모두 null
    expect(rebase([null, 4, 6])).toEqual([null, 100, 150]);
    expect(meanSeries([[100, 110, null], [100, 130, 120]])).toEqual([100, 120, null]);
    expect(meanSeries([])).toEqual([]);
  });

  it("monthEndValues: 지역·종류별 그달 마지막 주 값", () => {
    const rows = [
      { region_id: 1, kind: "sale", week_date: "2026-01-05", value: 100 },
      { region_id: 1, kind: "sale", week_date: "2026-01-26", value: 101 },
      { region_id: 2, kind: "sale", week_date: "2026-01-26", value: 90 },
      { region_id: 1, kind: "jeonse", week_date: "2026-01-26", value: 70 },
      { region_id: 1, kind: "sale", week_date: "2026-03-02", value: 103 },
    ];
    expect(monthEndValues(rows, 1, "sale", ["202601", "202602", "202603"])).toEqual([101, null, 103]);
    expect(monthEndValues(rows, 2, "sale", ["202601"])).toEqual([90]);
  });

  it("rollingWeighted: 최근 3개월 중위가를 거래 건수로 가중, 거래 적은 달은 덜 반영", () => {
    // 2달째: (6×10 + 9×1) / 11
    const a = rollingWeighted([6, 9, 6, 6, 6], [10, 1, 10, 10, 10]);
    expect(a[0]).toBeCloseTo(6, 9);
    expect(a[1]).toBeCloseTo(69 / 11, 9);
    expect(a[3]).toBeCloseTo(129 / 21, 9);
    expect(a[4]).toBeCloseTo(6, 9); // 9가 창에서 빠짐
    // 빈 달은 창 안 다른 달로 잇고, 창 전체가 비면 null
    expect(rollingWeighted([null, 5, null, null, null], [0, 4, 0, 0, 0])).toEqual([null, 5, 5, 5, null]);
    // 중위가가 있어도 건수 0이면 반영하지 않는다
    expect(rollingWeighted([7], [0])).toEqual([null]);
  });

  it("spreadLabels: 겹치는 라벨을 간격만큼 벌리고 순서·범위 유지", () => {
    expect(spreadLabels([100, 105, 300], 20, 0, 400)).toEqual([100, 120, 300]);
    // 원래 순서가 아닌 입력도 y 순서 기준으로 벌린다
    expect(spreadLabels([105, 100], 20, 0, 400)).toEqual([120, 100]);
    // 아래 끝에 몰리면 위로 밀어 올린다
    expect(spreadLabels([395, 398, 399], 20, 0, 400)).toEqual([360, 380, 400]);
  });

  it("seriesPaths: 집계 중 구간은 점선, 확정 구간과 한 점 겹침", () => {
    const x = (i: number) => i * 10, y = (v: number) => v;
    const p = seriesPaths([1, 2, 3, 4], x, y, 100, 2);
    expect(p.solid.startsWith("M0.0 1.0")).toBe(true);
    expect(p.solid.endsWith("20.0 3.0")).toBe(true);
    expect(p.dashed.startsWith("M20.0 3.0")).toBe(true);
    expect(p.area).toContain("L30.0 100.0 L0.0 100.0 Z");
    const all = seriesPaths([1, 2], x, y, 100, 10);
    expect(all.dashed).toBe("");
  });
});

describe("주간 차트", () => {
  // 2025-12-01 ~ 2026-02-23 매주 월요일 13주
  const weeks = Array.from({ length: 13 }, (_, k) => new Date(Date.UTC(2025, 11, 1 + 7 * k)).toISOString().slice(0, 10));

  it("weekScale: 달이 바뀐 첫 주에 눈금, 1월 첫 주에 연도 구분", () => {
    const s = weekScale(weeks, 1000, 10, 66);
    expect(weeks[s.jans[0]]).toBe("2026-01-05");
    expect(s.xTicks.map((t) => weeks[t.i])).toEqual(["2026-01-05", "2026-02-02"]);
    expect(s.xTicks[0].label).toBe("1월");
    expect(s.X(0)).toBe(10);
    expect(s.X(12)).toBe(1000 - 66);
    expect(s.yearLabels.map((y) => y.label)).toEqual(["2025", "2026"]);
  });

  it("weekScale: 좁으면 눈금 간격을 늘리고 연.월 라벨", () => {
    const long = Array.from({ length: 262 }, (_, k) => new Date(Date.UTC(2021, 8, 20 + 7 * k)).toISOString().slice(0, 10));
    const s = weekScale(long, 360, 12, 46);
    expect(s.xTicks.every((t) => /^\d\d\.\d\d$/.test(t.label))).toBe(true);
    const gaps = s.xTicks.slice(1).map((t, k) => s.X(t.i) - s.X(s.xTicks[k].i));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(40);
  });

  it("changePct·rebase", () => {
    expect(changePct([100, 101, null, 102], 1)).toBeCloseTo(1);
    expect(changePct([100, 101, null, 102], 3)).toBeNull();
    expect(changePct([100, 101, 102, 104], 3, 3)).toBeCloseTo(4);
    expect(changePct([100], 0)).toBeNull();
    const r = rebase([null, 50, 55, null]);
    expect(r[0]).toBeNull();
    expect(r[1]).toBe(100);
    expect(r[2]).toBeCloseTo(110);
    expect(r[3]).toBeNull();
  });
});

describe("linearY", () => {
  it("눈금 아래 끝 = 높이 − 아래 여백, 위 끝 = 위 여백", () => {
    const y = linearY([0, 50, 100], 24, 320, 4);
    expect(y(0)).toBe(316);
    expect(y(100)).toBe(24);
    expect(y(50)).toBe(170);
    // 기존 식과 같은 값
    const t = [2.5, 3, 3.5], T = 22, H = 180, B = 6;
    for (const v of [2.5, 2.75, 3.1, 3.5]) expect(linearY(t, T, H, B)(v)).toBe(T + (H - T - B) * (1 - (v - t[0]) / (t[t.length - 1] - t[0])));
  });
});

describe("timeScale (월 단위 시간축)", () => {
  it("넓으면 매달 눈금(\"n월\"), 1월에 연도 구분, 첫 연도 라벨은 다음 1월과 48px 이상 떨어질 때만", () => {
    // 12개월, 폭 542px → 한 달 49px ≥ 44 → 매달
    const s = timeScale(monthsBetween("202510", "202609"), 600, 12, 46);
    expect(s.n).toBe(12);
    expect(s.slot).toBeCloseTo(542 / 11);
    expect(s.X(0)).toBe(12);
    expect(s.X(11)).toBeCloseTo(554);
    expect(s.xTicks.map((t) => t.label)).toEqual(["10월", "11월", "12월", "1월", "2월", "3월", "4월", "5월", "6월", "7월", "8월", "9월"]);
    expect(s.jans).toEqual([3]);
    expect(s.yearLabels).toEqual([{ i: 0, label: "2025" }, { i: 3, label: "2026" }]);
  });
  it("3개월 간격: 한 달 15px → 3개월 46px", () => {
    const s = timeScale(monthsBetween("202110", "202610"), 1000, 10, 66);
    expect(s.xTicks.slice(0, 4)).toEqual([{ i: 0, label: "10월" }, { i: 3, label: "1월" }, { i: 6, label: "4월" }, { i: 9, label: "7월" }]);
    expect(s.jans).toEqual([3, 15, 27, 39, 51]);
  });
  it("좁으면 12개월 간격 \"연.월\" 라벨, 첫 1월이 너무 가까우면 맨 앞 연도 라벨 생략", () => {
    const s = timeScale(monthsBetween("202110", "202610"), 360, 12, 46);
    expect(s.xTicks).toEqual([
      { i: 3, label: "22.01" }, { i: 15, label: "23.01" }, { i: 27, label: "24.01" }, { i: 39, label: "25.01" }, { i: 51, label: "26.01" },
    ]);
    expect(s.yearLabels.map((y) => y.label)).toEqual(["2022", "2023", "2024", "2025", "2026"]);
  });
  it("20년치: 눈금·연도 라벨이 겹치지 않게 여러 해마다", () => {
    for (const [w, L, R] of [[360, 12, 50], [1000, 10, 66]]) {
      const s = timeScale(monthsBetween("200601", "202612"), w, L, R);
      const gaps = (xs: { i: number }[]) => xs.slice(1).map((t, k) => s.X(t.i) - s.X(xs[k].i));
      expect(Math.min(...gaps(s.xTicks))).toBeGreaterThanOrEqual(43);
      expect(Math.min(...gaps(s.yearLabels))).toBeGreaterThanOrEqual(35);
      expect(s.xTicks.every((t) => t.label.endsWith(".01"))).toBe(true);
    }
  });
  it("한 달뿐이면 가운데, 연도 라벨은 그 달", () => {
    const s = timeScale(["202609"], 1000, 10, 66);
    expect(s.X(0)).toBe(472);
    expect(s.xTicks).toEqual([{ i: 0, label: "9월" }]);
    expect(s.jans).toEqual([]);
    expect(s.yearLabels).toEqual([{ i: 0, label: "2026" }]);
  });
  it("주 단위: 해를 넘기는 두 주 — 둘째 주가 새 달·새해 첫 주", () => {
    const s = weekScale(["2025-12-29", "2026-01-05"], 1000, 10, 66);
    expect(s.xTicks).toEqual([{ i: 1, label: "1월" }]);
    expect(s.jans).toEqual([1]);
    expect(s.yearLabels).toEqual([{ i: 0, label: "2025" }, { i: 1, label: "2026" }]);
  });
});

describe("weeklyValues", () => {
  it("한 지역·한 종류의 값을 주 순서로, 없는 주는 null", () => {
    const rows = [
      { region_id: 1, kind: "sale", week_date: "2026-10-12", value: 101 },
      { region_id: 1, kind: "jeonse", week_date: "2026-10-12", value: 90 },
      { region_id: 2, kind: "sale", week_date: "2026-10-12", value: 50 },
      { region_id: 1, kind: "sale", week_date: "2026-10-05", value: 100 },
    ];
    const weeks = ["2026-10-05", "2026-10-12", "2026-10-19"];
    expect(weeklyValues(rows, 1, "sale", weeks)).toEqual([100, 101, null]);
    expect(weeklyValues(rows, 1, "jeonse", weeks)).toEqual([null, 90, null]);
    expect(weeklyValues(rows, 3, "sale", weeks)).toEqual([null, null, null]);
  });
});

describe("placeXTicks", () => {
  const font = 10; // 글자 폭 6.2px → '24.01' 31px
  it("가운데 정렬, 양 끝에서는 안쪽으로 밀어 잘리지 않는다", () => {
    expect(monoWidth("24.01", font)).toBeCloseTo(31);
    const out = placeXTicks([{ x: 12, label: "24.01" }, { x: 150, label: "25.01" }, { x: 295, label: "26.01" }], 300, font);
    expect(out.map((t) => t.x)).toEqual([0, 134.5, 269]);
    expect(out.every((t) => t.x >= 0 && t.x + monoWidth(t.label, font) <= 300)).toBe(true);
  });
  it("선택 시점 태그와 겹치는 라벨은 뺀다 (여유 gap 포함)", () => {
    const ticks = [{ x: 100, label: "25.07" }, { x: 200, label: "26.01" }, { x: 260, label: "26.07" }];
    // 태그 [230, 280]: 26.07(244.5~275.5)은 겹치고, 26.01(184.5~215.5)은 4px 여유 밖
    expect(placeXTicks(ticks, 300, font, { x0: 230, x1: 280 }).map((t) => t.label)).toEqual(["25.07", "26.01"]);
    expect(placeXTicks(ticks, 300, font, { x0: 218, x1: 280 }).map((t) => t.label)).toEqual(["25.07"]);
  });
});
