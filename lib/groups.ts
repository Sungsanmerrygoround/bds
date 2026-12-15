// 지역 그룹 색: 그룹 정렬 순서로 고정 (필터로 개수가 바뀌어도 같은 지역은 같은 색).
// 값은 app/globals.css의 --group-1..5 (dataviz 다크 팔레트, 인접 색 구분 검증된 순서).
const GROUP_COLORS = ["var(--group-1)", "var(--group-2)", "var(--group-3)", "var(--group-4)", "var(--group-5)"];

export const groupColor = (index: number) => GROUP_COLORS[index % GROUP_COLORS.length];

// ---------- 지역이 많을 때 (수도권 로컬 DB는 83곳, 클라우드는 관심 지역 5곳) ----------

/** 지역이 이보다 많으면 버튼 목록 대신 시도별로 묶은 선택 상자를 쓰고, 화면마다 모든 지역을 한꺼번에 그리지 않는다 */
const LIST_MAX = 8;
export const isManyGroups = (groups: unknown[]) => groups.length > LIST_MAX;

/** 처음 보여 줄 관심 지역(실거래 지역 코드). 첫째가 추이 화면의 기본 지역 */
const HOME_LAWDS = ["41117", "41173", "41131", "41133", "11740"];

/** 지역 코드(앞 두 자리가 시도) → 시도 이름. 선택 상자를 시도별로 묶을 때 */
const SIDO: Record<string, string> = { "11": "서울", "28": "인천", "41": "경기" };
export const sidoOf = (lawd: string) => SIDO[lawd.slice(0, 2)] ?? "기타";

type LawdGroup = { id: number; regions: { lawd_cd: string }[] };
const byLawd = <G extends LawdGroup>(groups: G[], lawd: string) => groups.find((g) => g.regions.some((r) => r.lawd_cd === lawd));

/** 지역을 고르지 않았을 때의 기본 지역 (관심 지역이 없는 DB면 첫 지역) */
export function homeGroup<G extends LawdGroup>(groups: G[]): G | undefined {
  return HOME_LAWDS.map((c) => byLawd(groups, c)).find((g) => g != null) ?? groups[0];
}

/** 지역 비교에 한 번에 그리는 최대 지역 수 (색이 겹치지 않는 수) */
export const PICK_MAX = GROUP_COLORS.length;

/**
 * 지역 비교에 그릴 지역: ?gs=1,4,7 순서대로 최대 PICK_MAX곳. 없거나 모두 모르는 값이면
 * 지역이 PICK_MAX곳 이하일 땐 전부, 많을 땐 관심 지역.
 */
export function pickGroups<G extends LawdGroup>(groups: G[], gs: string | undefined): G[] {
  const ids = [...new Set((gs ?? "").split(","))];
  const picked = ids.map((id) => groups.find((g) => String(g.id) === id)).filter((g): g is G => g != null).slice(0, PICK_MAX);
  if (picked.length) return picked;
  if (groups.length <= PICK_MAX) return groups;
  const home = HOME_LAWDS.map((c) => byLawd(groups, c)).filter((g): g is G => g != null);
  return home.length ? home : groups.slice(0, PICK_MAX);
}
