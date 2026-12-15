// 조회 기간(YYYYMM) 계산. URL: ?range=1y 또는 ?from=202301&to=202609
import { shortYm } from "./format";

/** URL·환경변수의 YYYYMM 검사: 연도 1900~2099, 월 01~12 (from=100001 같은 값이 수천 개월 계산이 되지 않게) */
const isYm = (v: unknown): v is string =>
  typeof v === "string" && /^(19|20)\d{4}$/.test(v) && Number(v.slice(4)) >= 1 && Number(v.slice(4)) <= 12;

/**
 * 보관 중인 실거래 첫 달. 클라우드 DB는 5년치(2021-10~).
 * 수도권 로컬 DB는 .env.localdb의 NEXT_PUBLIC_DATA_START=200601 (매매 2006-01~, 전월세 2011-01~).
 * 필터(클라이언트)도 쓰므로 NEXT_PUBLIC_이고, 빌드 때 값이 박히게 process.env를 그대로 적는다.
 */
export const DATA_START = isYm(process.env.NEXT_PUBLIC_DATA_START) ? process.env.NEXT_PUBLIC_DATA_START : "202110";

/** 기간 프리셋. 10년·전체는 자료가 그만큼 있는 DB에서만 (months가 Infinity면 보관 시작부터) */
export const rangePresets = (dataStart: string): { key: string; label: string; months: number }[] => [
  { key: "6m", label: "6개월", months: 6 },
  { key: "1y", label: "1년", months: 12 },
  { key: "2y", label: "2년", months: 24 },
  { key: "3y", label: "3년", months: 36 },
  { key: "5y", label: "5년", months: 60 },
  ...(dataStart < "201701" ? [{ key: "10y", label: "10년", months: 120 }, { key: "all", label: "전체", months: Infinity }] : []),
];
export const RANGE_PRESETS = rangePresets(DATA_START);
export const DEFAULT_RANGE = "3y";

export interface MonthRange {
  from: string;
  to: string;
  /** 프리셋 key 또는 'custom' */
  key: string;
}

/** KST 기준 이번 달 YYYYMM */
export function currentYm(now = new Date()): string {
  const kst = new Date(now.getTime() + 9 * 3600_000);
  return `${kst.getUTCFullYear()}${String(kst.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** KST 기준 오늘 YYYY-MM-DD */
export function todayKst(now = new Date()): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

/** ISO 시각 → KST 날짜 YYYY-MM-DD */
export const kstDateOf = (iso: string) => todayKst(new Date(iso));

/** YYYY-MM-DD에 n일을 더한 날짜 */
export function addDays(date: string, n: number): string {
  return new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);
}

/** 두 날짜(YYYY-MM-DD) 사이 일수: to − from */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export function addMonths(ym: string, n: number): string {
  const idx = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(4)) - 1 + n;
  return `${String(Math.floor(idx / 12)).padStart(4, "0")}${String((idx % 12) + 1).padStart(2, "0")}`;
}

/** from~to 모든 달 (양 끝 포함) */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let ym = from; ym <= to; ym = addMonths(ym, 1)) out.push(ym);
  return out;
}

/** 월별 행(ym)을 months 순서의 값 배열로 맞춘다. 행이 없는 달은 null */
export function byMonth<T extends { ym: string }, V>(months: string[], rows: T[], pick: (r: T) => V): (V | null)[] {
  const at = new Map(rows.map((r) => [r.ym, r]));
  return months.map((m) => {
    const r = at.get(m);
    return r ? pick(r) : null;
  });
}

/**
 * 신고 기한(계약 후 30일) 때문에 이번 달과 지난달 거래는 아직 덜 집계돼 있다.
 * 이 달부터(포함) 집계 중으로 본다.
 */
export function partialFromYm(now = new Date()): string {
  return addMonths(currentYm(now), -1);
}

/** KST 기준 이번 달까지 최근 n개월 (오래된 순): 3 → [지지난달, 지난달, 이번 달] */
export function recentMonths(n: number, now = new Date()): string[] {
  const to = currentYm(now);
  return monthsBetween(addMonths(to, -(n - 1)), to);
}

/** months에서 집계 중인 첫 달의 인덱스 (없으면 months.length): 차트 점선 시작 위치 */
export function partialIndex(months: string[], now = new Date()): number {
  const from = partialFromYm(now);
  const i = months.findIndex((m) => m >= from);
  return i < 0 ? months.length : i;
}

/** 집계가 끝난 가장 최근 달 */
export function lastCompleteYm(now = new Date()): string {
  return addMonths(currentYm(now), -2);
}

/** 화면 표시용 기간 이름: '3년' 또는 '24.01–24.06' */
export function rangeLabel(r: MonthRange): string {
  const preset = RANGE_PRESETS.find((p) => p.key === r.key);
  return preset ? preset.label : `${shortYm(r.from)}–${shortYm(r.to)}`;
}

/** 프리셋 N개월 = 이번 달 포함 N개월. 직접 지정은 보관 시작(DATA_START) 앞을 잘라낸다. 잘못된 값은 기본(3년)으로. */
export function resolveRange(
  sp: { range?: string | string[]; from?: string | string[]; to?: string | string[] },
  now = new Date(),
): MonthRange {
  const to = currentYm(now);
  if (isYm(sp.from)) {
    const end = isYm(sp.to) && sp.to <= to ? sp.to : to;
    const from = sp.from < DATA_START ? DATA_START : sp.from; // 보관 시작보다 앞은 데이터가 없다
    if (from <= end) return { from, to: end, key: "custom" };
  }
  const preset = RANGE_PRESETS.find((p) => p.key === sp.range) ?? RANGE_PRESETS.find((p) => p.key === DEFAULT_RANGE)!;
  return { from: preset.months === Infinity ? DATA_START : addMonths(to, -(preset.months - 1)), to, key: preset.key };
}

/** 202609 → "2026-09-01" */
export function monthStart(ym: string): string {
  return `${ym.slice(0, 4)}-${ym.slice(4)}-01`;
}

/** 202609 → "2026-09-30" (그달 마지막 날) */
export function monthEnd(ym: string): string {
  return new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(4)), 0)).toISOString().slice(0, 10);
}

/** "2026-09-18" → "202609" */
export const ymOfDate = (date: string) => date.slice(0, 4) + date.slice(5, 7);

/** 둘 중 이른 달 / 늦은 달 (YYYYMM은 문자열 비교가 곧 시간 순) */
export const minYm = (a: string, b: string) => (a < b ? a : b);
export const maxYm = (a: string, b: string) => (a < b ? b : a);

/**
 * KST 오늘에서 n개월 전 날짜 YYYY-MM-DD. 그 달에 같은 날이 없으면 말일:
 * 10-31의 1개월 전 → 09-30 (서버 시간대·Date.setMonth의 넘침과 관계없이)
 */
export function monthsAgo(n: number, now = new Date()): string {
  const today = todayKst(now);
  const end = monthEnd(addMonths(ymOfDate(today), -n));
  return today.slice(8) < end.slice(8) ? `${end.slice(0, 8)}${today.slice(8)}` : end;
}
