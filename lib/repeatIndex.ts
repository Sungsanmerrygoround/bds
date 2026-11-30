// 같은 단지 반복 거래 지수 계산 (설계: docs/design/repeat-sales-index.md)
// 입력은 SQL repeat_sale_pair_groups의 결과: (이전 달, 이번 달)마다 로그 가격 변화 ln(이번/이전) 배열.
import { monthsBetween } from "./range";

export interface PairGroup {
  ym_prev: string;
  ym: string;
  log_ratios: number[];
}

export type RepeatMethod = "bmn" | "chain";

export interface RepeatPoint {
  ym: string;
  value: number | null; // 첫 달 = 100. 표본이 모자란 달은 null
  pairs: number; // 그달에 끝나는 쌍 수
}

/** 그달에 끝나는 쌍이 이보다 적으면 값을 비운다 */
export const MIN_PAIRS = 20;
/** 앞 몇 달은 이전 거래를 찾을 기간이 짧아 쌍이 적다 — 면적대 제공 여부 판단에서 뺀다 */
const WARMUP = 6;

const monthNo = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(4)) - 1;

/**
 * 반복 거래 지수. 반환은 첫 쌍의 이전 달부터 마지막 달까지 빠짐없는 달 목록.
 * 달의 절반 이상이 MIN_PAIRS 미만이면 그 면적대는 지수를 내지 않는다(모두 null).
 * 이 판단에서는 앞 WARMUP달(이전 거래를 찾을 기간이 짧음)과 partialFrom 이후(신고 기한 안이라 덜 집계됨)를 뺀다.
 */
export function repeatIndex(groups: PairGroup[], method: RepeatMethod = "bmn", partialFrom?: string): RepeatPoint[] {
  const valid = groups.filter((g) => g.log_ratios.length > 0 && g.ym_prev < g.ym);
  if (valid.length === 0) return [];
  const months = monthsBetween(valid.reduce((m, g) => (g.ym_prev < m ? g.ym_prev : m), valid[0].ym_prev), valid.reduce((m, g) => (g.ym > m ? g.ym : m), valid[0].ym));
  const base = monthNo(months[0]);
  const s: number[] = [], t: number[] = [], y: number[] = [];
  for (const g of valid) {
    for (const v of g.log_ratios) {
      s.push(monthNo(g.ym_prev) - base);
      t.push(monthNo(g.ym) - base);
      y.push(v);
    }
  }
  const T = months.length;
  const pairs = new Array<number>(T).fill(0);
  for (const k of t) pairs[k]++;

  const logIdx = method === "bmn" ? bmn(s, t, y, T) : chain(s, t, y, T);

  const done = partialFrom == null ? T : months.filter((ym) => ym < partialFrom).length;
  const judged = pairs.slice(WARMUP, done);
  const supported = judged.length > 0 && judged.filter((n) => n >= MIN_PAIRS).length * 2 >= judged.length;
  return months.map((ym, k) => ({
    ym,
    pairs: pairs[k],
    value: supported && pairs[k] >= MIN_PAIRS ? Math.round(100 * Math.exp(logIdx[k]) * 1000) / 1000 : null,
  }));
}

/**
 * BMN(Bailey·Muth·Nourse) 회귀: ln(이번/이전) = β[이번 달] − β[이전 달] + 오차, β[0] = 0.
 * Case-Shiller처럼 간격이 긴 쌍의 분산이 크다고 보고(잔차² = a + b·간격) 가중을 낮추고,
 * Huber 가중 반복으로 이상치(정정 전 값, 특이 거래)의 영향을 줄인다.
 */
export function bmn(s: number[], t: number[], y: number[], T: number): number[] {
  const n = y.length;
  const gap = s.map((v, i) => t[i] - v);
  const fit = (w: ArrayLike<number>) => solveTimeDummies(s, t, y, w, T);
  const resid = (b: number[]) => y.map((v, i) => v - (b[t[i]] - b[s[i]]));

  // 1) 같은 가중으로 풀고 2) 잔차²를 간격에 회귀해 간격별 분산을 잡는다
  let beta = fit(new Float64Array(n).fill(1));
  const r0 = resid(beta);
  const varOf = gapVariance(gap, r0.map((r) => r * r));
  const wGap = gap.map((g) => 1 / varOf(g));

  // 3) Huber: 간격 분산으로 나눈 잔차의 MAD 척도 기준
  let w = Float64Array.from(wGap);
  for (let it = 0; it < 20; it++) {
    const r = resid(beta);
    const z = r.map((v, i) => v * Math.sqrt(wGap[i]));
    const scale = 1.4826 * median(z.map(Math.abs)) || 1e-9;
    const k = 1.345 * scale;
    w = Float64Array.from(z, (v, i) => wGap[i] * (Math.abs(v) <= k ? 1 : k / Math.abs(v)));
    const next = fit(w);
    const moved = next.reduce((m, v, i) => Math.max(m, Math.abs(v - beta[i])), 0);
    beta = next;
    if (moved < 1e-9) break;
  }
  return beta;
}

/** 잔차² = a + b·간격 (최소제곱). 너무 작거나 음수가 되지 않게 평균의 10%를 바닥으로 */
function gapVariance(gap: number[], r2: number[]): (g: number) => number {
  const n = gap.length;
  const mg = gap.reduce((a, b) => a + b, 0) / n, mr = r2.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (gap[i] - mg) * (r2[i] - mr);
    sxx += (gap[i] - mg) ** 2;
  }
  const b = sxx > 0 ? Math.max(0, sxy / sxx) : 0;
  const a = mr - b * mg;
  const floor = Math.max(mr * 0.1, 1e-12);
  return (g) => Math.max(a + b * g, floor);
}

/** 가중 최소제곱 β (β[0] = 0 고정). 정규방정식은 T−1차 대칭 양정치 행렬 → 촐레스키 */
function solveTimeDummies(s: number[], t: number[], y: number[], w: ArrayLike<number>, T: number): number[] {
  const m = T - 1;
  const A = Array.from({ length: m }, () => new Float64Array(m));
  const rhs = new Float64Array(m);
  for (let i = 0; i < y.length; i++) {
    const a = s[i] - 1, b = t[i] - 1, wi = w[i]; // 인덱스 −1 = 기준 달(빠짐)
    if (b >= 0) { A[b][b] += wi; rhs[b] += wi * y[i]; }
    if (a >= 0) { A[a][a] += wi; rhs[a] -= wi * y[i]; }
    if (a >= 0 && b >= 0) { A[a][b] -= wi; A[b][a] -= wi; }
  }
  // 쌍이 하나도 닿지 않는 달은 행렬이 특이해지므로 아주 작은 능선 값을 더한다(그 달은 0으로 남고 표본 부족으로 비워진다)
  for (let k = 0; k < m; k++) A[k][k] += 1e-9;
  const L = cholesky(A);
  const z = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    let v = rhs[i];
    for (let k = 0; k < i; k++) v -= L[i][k] * z[k];
    z[i] = v / L[i][i];
  }
  const x = new Float64Array(m);
  for (let i = m - 1; i >= 0; i--) {
    let v = z[i];
    for (let k = i + 1; k < m; k++) v -= L[k][i] * x[k];
    x[i] = v / L[i][i];
  }
  return [0, ...x];
}

function cholesky(A: Float64Array[]): Float64Array[] {
  const n = A.length;
  const L = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let v = A[i][j];
      for (let k = 0; k < j; k++) v -= L[i][k] * L[j][k];
      L[i][j] = i === j ? Math.sqrt(Math.max(v, 1e-18)) : v / L[j][j];
    }
  }
  return L;
}

/**
 * 중위 변화율 연쇄(비교용): 그달 쌍의 이전 가격을 직전 달 수준으로 옮긴 뒤(이미 구한 지수로) 변화율의 중위를 곱해 나간다.
 * 그달 쌍이 없으면 앞 달 값을 잇는다.
 */
export function chain(s: number[], t: number[], y: number[], T: number): number[] {
  const byMonth: number[][] = Array.from({ length: T }, () => []);
  for (let i = 0; i < y.length; i++) byMonth[t[i]].push(i);
  const I = new Array<number>(T).fill(0);
  for (let k = 1; k < T; k++) {
    const adj = byMonth[k].map((i) => y[i] - (I[k - 1] - I[s[i]]));
    I[k] = I[k - 1] + (adj.length ? median(adj) : 0);
  }
  return I;
}

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const a = [...xs].sort((p, q) => p - q);
  const h = a.length >> 1;
  return a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2;
}
