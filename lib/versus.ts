// 단지 A·B 비교(/vs) 계산용 순수 함수
import { areaBand, DEFAULT_BAND } from "./area";

/** 1평(3.3㎡)의 정확한 크기: 400/121 ㎡ */
const PYEONG_M2 = 400 / 121;

/** 전용면적 3.3㎡당 가격(만원, 반올림). 흔히 말하는 평당가는 공급면적 기준이라 이 값이 더 크다 */
export const perPyeong = (man: number | null | undefined, area: number | null | undefined): number | null =>
  man == null || !area ? null : Math.round((man / area) * PYEONG_M2);

/** 전용면적 타입별 건수, 면적 순 */
export function areaCounts(rows: { area_type: number }[]): { area: number; n: number }[] {
  const m = new Map<number, number>();
  for (const r of rows) m.set(r.area_type, (m.get(r.area_type) ?? 0) + 1);
  return [...m].map(([area, n]) => ({ area, n })).sort((a, b) => a.area - b.area);
}

/** 처음 보여 줄 전용면적 타입: 84㎡ 구간(80~89㎡)에서 거래가 가장 많은 것, 그 구간이 없으면 전체에서 가장 많은 것 */
export function defaultArea(counts: { area: number; n: number }[]): number | null {
  const most = (xs: typeof counts) => xs.reduce<(typeof counts)[number] | null>((m, x) => (!m || x.n > m.n ? x : m), null);
  return (most(counts.filter((c) => areaBand(c.area) === DEFAULT_BAND)) ?? most(counts))?.area ?? null;
}

export interface Gap {
  /** A − B (만원) */
  diff: number;
  /** A ÷ B − 1 (%) */
  pct: number;
}

/** A가 B보다 얼마나 비싼가 (음수면 B가 비쌈). 한쪽이라도 값이 없으면 null */
export const gapOf = (a: number | null | undefined, b: number | null | undefined): Gap | null =>
  a == null || !b ? null : { diff: a - b, pct: (a / b - 1) * 100 };

/** 월별 가격에서 고점(같은 값이면 먼저 온 달)과, 마지막 값이 고점의 몇 %인지 */
export function peakOf(months: string[], values: (number | null)[]): { ym: string; peak: number; ratio: number } | null {
  const last = values.findLast((v) => v != null);
  if (last == null) return null;
  let at = -1;
  values.forEach((v, i) => {
    if (v != null && (at < 0 || v > values[at]!)) at = i;
  });
  return { ym: months[at], peak: values[at]!, ratio: (last / values[at]!) * 100 };
}
