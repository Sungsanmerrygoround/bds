import { describe, expect, it } from "vitest";
import { MIN_PAIRS, repeatIndex, type PairGroup } from "./repeatIndex";
import { monthsBetween } from "./range";

/** 재현 가능한 난수 (mulberry32) */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(r() || 1e-12)) * Math.cos(2 * Math.PI * r());

/**
 * 알려진 지수 trueLog(달별 로그 수준)로 가짜 거래를 만든다: 칸(단지·면적)마다 수준이 다르고(구성 효과의 원인),
 * 칸마다 거래가 띄엄띄엄 생기며, 쌍은 같은 칸의 직전 거래와 짓는다. outlier 비율만큼 큰 오차를 섞는다.
 */
function simulate(trueLog: number[], months: string[], opts: { cells: number; perMonth: number; noise: number; outlier: number; seed: number }): PairGroup[] {
  const r = rng(opts.seed);
  const last = new Map<number, number>(); // 칸 → 직전 거래 달
  const groups = new Map<string, number[]>();
  for (let k = 0; k < months.length; k++) {
    for (let j = 0; j < opts.perMonth; j++) {
      const cell = Math.floor(r() * opts.cells);
      const prev = last.get(cell);
      last.set(cell, k);
      if (prev == null || prev === k || k - prev > 36) continue;
      let v = trueLog[k] - trueLog[prev] + opts.noise * normal(r);
      if (r() < opts.outlier) v += (r() < 0.5 ? -1 : 1) * 0.6;
      const key = `${months[prev]}|${months[k]}`;
      groups.set(key, [...(groups.get(key) ?? []), v]);
    }
  }
  return [...groups].map(([key, log_ratios]) => {
    const [ym_prev, ym] = key.split("|");
    return { ym_prev, ym, log_ratios };
  });
}

const months = monthsBetween("202101", "202612");
// 2년 오르고(+20%), 1년 내리고(−10%), 한 달 반짝 뛰었다 돌아오는 달(+6%)이 있는 지수
const trueLog = months.map((_, k) => Math.log(k < 24 ? 1 + 0.2 * (k / 24) : k < 36 ? 1.2 - 0.1 * ((k - 24) / 12) : 1.1 + 0.002 * (k - 36)) + (k === 50 ? Math.log(1.06) : 0));
const want = (k: number) => 100 * Math.exp(trueLog[k] - trueLog[0]);
/**
 * 모양 오차: 모든 값이 첫 달 기준이라 첫 달 추정 잡음이 전체를 같이 올리거나 내린다(화면은 기간 첫 달로 다시 맞추므로 상관없음).
 * 그 공통 수준(로그 평균 차)을 뺀 뒤 달마다의 최대 상대 오차
 */
function shapeError(pts: { value: number | null }[]): number {
  const ks = pts.map((_, k) => k).filter((k) => k >= WARM && pts[k].value != null);
  const d = ks.map((k) => Math.log(pts[k].value!) - Math.log(want(k)));
  const off = d.reduce((a, b) => a + b, 0) / d.length;
  return Math.max(...d.map((v) => Math.abs(Math.exp(v - off) - 1)));
}

describe("repeatIndex", () => {
  const groups = simulate(trueLog, months, { cells: 400, perMonth: 150, noise: 0.04, outlier: 0.03, seed: 7 });

  it("BMN: 잡음·이상치가 섞여도 알려진 지수의 모양을 1.5% 안으로 되찾는다", () => {
    const pts = repeatIndex(groups, "bmn");
    expect(pts.map((p) => p.ym)).toEqual(months);
    expect(pts.slice(WARM).every((p) => p.value != null)).toBe(true);
    expect(shapeError(pts)).toBeLessThan(0.015);
    // 한 달 반짝 뛴 달도 잡는다
    expect(pts[50].value! / pts[49].value!).toBeGreaterThan(1.04);
  });

  it("중위 연쇄도 모양은 따라가지만 오차가 쌓여 BMN보다 크다", () => {
    const b = repeatIndex(groups, "bmn"), c = repeatIndex(groups, "chain");
    expect(shapeError(c)).toBeLessThan(0.08);
    expect(shapeError(b)).toBeLessThan(shapeError(c));
  });

  it("쌍 수는 그달에 끝나는 쌍, MIN_PAIRS 미만인 달은 비운다(첫 달은 쌍이 없어 비어 있음)", () => {
    const pts = repeatIndex(groups, "bmn");
    expect(pts[0].pairs).toBe(0);
    expect(pts[0].value).toBeNull();
    const total = groups.reduce((n, g) => n + g.log_ratios.length, 0);
    expect(pts.reduce((n, p) => n + p.pairs, 0)).toBe(total);
    for (const p of pts) if (p.pairs < MIN_PAIRS) expect(p.value).toBeNull();
  });

  it("거래가 적은 면적대는 지수를 내지 않는다(모두 null)", () => {
    const thin = simulate(trueLog, months, { cells: 40, perMonth: 8, noise: 0.04, outlier: 0, seed: 3 });
    const pts = repeatIndex(thin, "bmn");
    expect(pts.length).toBeGreaterThan(0);
    expect(pts.every((p) => p.value == null)).toBe(true);
  });

  it("면적대 제공 판단에서 집계 중인 달(partialFrom~)은 빼고 본다", () => {
    // 14개월: 앞 6달은 판단 제외, 6~8월 30쌍, 9~13월 5쌍. 12~13월이 집계 중이면 판단 6달 중 3달 통과 → 절반이라 제공
    const ms = monthsBetween("202401", "202502");
    const n = (k: number) => (k <= 8 ? 30 : 5);
    const g: PairGroup[] = ms.slice(1).map((ym, i) => ({ ym_prev: ms[i], ym, log_ratios: new Array(n(i + 1)).fill(0) }));
    expect(repeatIndex(g, "bmn").every((p) => p.value == null)).toBe(true); // 8달 중 3달 → 미제공
    const pts = repeatIndex(g, "bmn", ms[12]);
    expect(pts[8].value).toBeCloseTo(100, 6);
    expect(pts[9].value).toBeNull(); // 제공해도 20쌍 미만인 달은 비움
  });

  it("빈 입력, 변화 없음", () => {
    expect(repeatIndex([])).toEqual([]);
    const flat: PairGroup[] = months.slice(1).map((ym, k) => ({ ym_prev: months[k], ym, log_ratios: new Array(30).fill(0) }));
    const pts = repeatIndex(flat, "bmn");
    for (const p of pts.slice(1)) expect(p.value).toBeCloseTo(100, 6);
  });
});

const WARM = 3; // 시뮬레이션 첫 몇 달은 직전 거래가 없어 쌍이 적다
