import { describe, expect, it } from "vitest";
import { homeGroup, isManyGroups, PICK_MAX, pickGroups, sidoOf } from "./groups";

const g = (id: number, lawd_cd: string) => ({ id, regions: [{ lawd_cd }] });
const cloud = [g(4, "11740"), g(1, "41117"), g(3, "41131"), g(6, "41133"), g(2, "41173")];
const others = ["11110", "11140", "11170", "11200", "11215"].map((c, i) => g(100 + i, c));
const local = [...others, ...cloud];
const ids = (xs: { id: number }[]) => xs.map((x) => x.id);

describe("지역이 많을 때의 기본값", () => {
  it("기본 지역은 정렬과 관계없이 영통구, 없으면 첫 지역", () => {
    expect(homeGroup(cloud)?.id).toBe(1);
    expect(homeGroup(local)?.id).toBe(1);
    expect(homeGroup(others)?.id).toBe(100);
    expect(homeGroup([])).toBeUndefined();
  });
  it("isManyGroups: 클라우드 5곳은 목록, 그보다 훨씬 많으면 선택 상자", () => {
    expect(isManyGroups(cloud)).toBe(false);
    expect(isManyGroups(local)).toBe(true);
  });
});

it("sidoOf: 지역 코드 앞 두 자리", () => {
  expect(["11740", "28185", "41117", "26110"].map(sidoOf)).toEqual(["서울", "인천", "경기", "기타"]);
});

describe("pickGroups", () => {
  it("고르지 않으면: 적으면 전부, 많으면 관심 지역", () => {
    expect(ids(pickGroups(cloud, undefined))).toEqual([4, 1, 3, 6, 2]);
    expect(ids(pickGroups(local, undefined))).toEqual([1, 2, 3, 6, 4]);
    expect(ids(pickGroups(others.concat(g(105, "11230")), undefined))).toHaveLength(PICK_MAX);
  });
  it("고른 순서대로, 중복·모르는 값은 빼고 최대 개수까지", () => {
    expect(ids(pickGroups(local, "102,1,1,zzz,9999"))).toEqual([102, 1]);
    expect(ids(pickGroups(local, "100,101,102,103,104,1"))).toEqual([100, 101, 102, 103, 104]);
    expect(ids(pickGroups(local, "zzz"))).toEqual([1, 2, 3, 6, 4]);
  });
});
