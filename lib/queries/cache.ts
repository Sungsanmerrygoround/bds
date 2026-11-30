// 화면용 DB 조회 공통: 서버 전용 + 조회 결과 캐시.
// numeric 열은 PostgREST가 JSON 숫자로 주므로 그대로 number로 쓴다
// (마이그레이션 테스트의 PGlite는 numeric을 문자열로 주지만 화면 조회와는 관계없다).
import "server-only";
import { unstable_cache } from "next/cache";

/**
 * 조회 결과 캐시. 데이터는 하루 한 번 수집되므로 결과를 Vercel 데이터 캐시에 두고(배포가 바뀌어도 유지),
 * 수집이 끝나면 /api/revalidate가 DATA_TAG를 비운다. 그 호출이 없어도 REVALIDATE_S가 지나면
 * 다음 요청이 이전 결과를 바로 받고 뒤에서 새로 조회한다. 오류(던짐)는 캐시하지 않는다.
 * 인자는 JSON으로 캐시 키가 되고, 결과도 JSON으로 저장되므로 Map·Date를 돌려주면 안 된다.
 */
export const DATA_TAG = "bds-data";
const REVALIDATE_S = 3600;

export function cached<A extends unknown[], R>(name: string, fn: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return unstable_cache(fn, ["q", name], { tags: [DATA_TAG], revalidate: REVALIDATE_S });
}
