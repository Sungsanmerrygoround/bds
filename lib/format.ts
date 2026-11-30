/** 만원 → "12.35" (억 단위 숫자만, 소수 둘째 자리). 단위를 따로 작게 붙이는 통계 카드용 */
export function eokNumber(man: number | null | undefined): string {
  if (man == null || !Number.isFinite(man)) return "-";
  return (man / 10000).toFixed(2);
}

/** 만원 → "12.35억" (소수 둘째 자리) */
export function formatEok(man: number | null | undefined): string {
  const n = eokNumber(man);
  return n === "-" ? n : `${n}억`;
}

/** 지표 카드(Stat)용: 숫자와 단위를 나눠 단위를 작게 쓴다. 82500 → { value: "8.25", unit: "억" }, 값 없으면 "-"만 */
export function eokParts(man: number | null | undefined): { value: string; unit?: string } {
  const value = eokNumber(man);
  return value === "-" ? { value } : { value, unit: "억" };
}

/** 지표 카드(Stat)용: 6972 → { value: "6,972", unit: "세대" }, 값 없으면 "-"만 */
export function householdParts(n: number | null | undefined): { value: string; unit?: string } {
  return n == null ? { value: "-" } : { value: formatCount(n), unit: "세대" };
}

/** 202607 → "2026.07" */
export function formatYm(ym: string): string {
  return `${ym.slice(0, 4)}.${ym.slice(4, 6)}`;
}

/** 202607 → "26.07" */
export function shortYm(ym: string): string {
  return `${ym.slice(2, 4)}.${ym.slice(4, 6)}`;
}

/** 202607 → "2026년 7월" */
export function longYm(ym: string): string {
  return `${ym.slice(0, 4)}년 ${Number(ym.slice(4, 6))}월`;
}

export function formatPct(p: number | null | undefined): string {
  if (p == null) return "-";
  return `${p > 0 ? "+" : ""}${p.toFixed(1)}%`;
}

/** 부호를 붙인 변동률 (음수는 수학 기호 −): 1.234 → "+1.2%", -0.5 → "−0.5%", 0 → "0.0%". 값이 없으면 "-" */
export function signedPct(v: number | null | undefined, digits = 1): string {
  if (v == null) return "-";
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}%`;
}

/** 지표 카드의 변동 표시: 3.21 → "▲ +3.2%", -1 → "▼ −1.0%p" (0은 ▲). 값이 없으면 null */
export function formatDelta(v: number | null, unit = "%"): string | null {
  return v == null ? null : `${v >= 0 ? "▲ +" : "▼ −"}${Math.abs(v).toFixed(1)}${unit}`;
}

/** 변동 방향 → 글자 색 (좋고 나쁨이 아니라 오른 쪽/내린 쪽): 0 이상 up, 음수 down, 없으면 muted */
export function deltaTone(v: number | null): "up" | "down" | "muted" {
  return v == null ? "muted" : v >= 0 ? "up" : "down";
}

/** 지표 카드(Stat)의 '1년 전 대비' 표시: 둘 중 하나라도 없으면 표시하지 않는다. 비율 지표는 %p 차이. */
export function yearAgoDelta(now: number | null | undefined, ago: number | null | undefined, unit = "%p"): { sub?: string; subTone: "up" | "down" | "muted" } {
  const d = now == null || ago == null ? null : now - ago;
  return { sub: d == null ? undefined : `${formatDelta(d, unit)} 1년 전 대비`, subTone: deltaTone(d) };
}

/** 세대수 "1,234세대" */
export function formatHouseholds(n: number | null | undefined): string {
  return n == null ? "-" : `${formatCount(n)}세대`;
}

/** 단지 기본정보 한 줄: ["1,234세대", "12개 동", "최고 25층", "2009.03 사용승인", "주차 세대당 1.20대", "지역난방"] */
export function complexFacts(i: {
  households: number | null; dong_count: number | null; top_floor: number | null;
  use_date: string | null; heat_type: string | null; parking: number | null;
}): string[] {
  return [
    i.households ? formatHouseholds(i.households) : null,
    i.dong_count ? `${i.dong_count}개 동` : null,
    i.top_floor ? `최고 ${i.top_floor}층` : null,
    i.use_date ? `${i.use_date.slice(0, 4)}.${i.use_date.slice(5, 7)} 사용승인` : null,
    i.parking && i.households ? `주차 세대당 ${(i.parking / i.households).toFixed(2)}대` : null,
    i.heat_type,
  ].filter((s): s is string => !!s);
}

/** 개수 "1,234" (없으면 "-") */
export function formatCount(n: number | null | undefined): string {
  return n == null ? "-" : n.toLocaleString("ko-KR");
}

/** "2026-09-18" → "26.09.18" */
export const shortDate = (date: string) => date.slice(2).replace(/-/g, ".");

/** 좁은 화면 목록의 짧은 위치: '수원시 영통구' + '망포동' → '영통구 망포동' (시·도는 빼고 구와 동만) */
export function shortPlace(sigungu: string, umd: string | null | undefined): string {
  const gu = sigungu.trim().split(/\s+/).at(-1) ?? "";
  return [gu, umd?.trim()].filter(Boolean).join(" ");
}
