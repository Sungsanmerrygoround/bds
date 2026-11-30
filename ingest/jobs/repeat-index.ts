// 같은 단지 반복 거래 지수 계산 (설계: docs/design/repeat-sales-index.md)
// 실거래 수집 뒤에 돈다: 그룹 × 면적대(전체 포함)마다 거래 쌍을 받아 BMN으로 풀고 repeat_index_monthly에 덮어쓴다.
// 외부 API를 부르지 않는 계산 작업이라 ingest_runs에는 남기지 않는다(실패하면 Actions 단계가 실패로 표시).
import { AREA_BANDS } from "../../lib/area";
import { DATA_START, partialFromYm } from "../../lib/range";
import { repeatIndex, type PairGroup } from "../../lib/repeatIndex";
import type { Args } from "../args";
import { check, selectAll, serviceClient, type Db } from "../db";

const BANDS = [null, ...AREA_BANDS] as const;

/**
 * 이번 계산 범위(first~last) 밖에 남은 행을 지우는 요청. 첫 달(=100)이 바뀌면 남은 행은 다른 기준이라 한 차트에 섞이면 안 되고,
 * 쌍이 하나도 없어진 면적대(first 없음)는 어제 값이 계속 보이면 안 되므로 전부 지운다.
 */
export function staleRows(db: Db, key: { group_id: number; area_band: number; method: string }, first?: string, last?: string) {
  const q = db.from("repeat_index_monthly").delete().match(key);
  return first && last ? q.or(`ym.lt.${first},ym.gt.${last}`) : q;
}

export async function runRepeatIndex(args: Args) {
  const db = serviceClient();
  const groups = check(await db.from("region_groups").select("id, name").order("sort_order"), "region_groups 조회") as { id: number; name: string }[];
  const now = new Date().toISOString();
  const partial = partialFromYm();
  let written = 0;
  for (const g of groups) {
    for (const band of BANDS) {
      // 나눠 받을 때 쪽마다 순서가 같도록 요청에 정렬을 명시한다 (함수 안 ORDER BY는 바깥 LIMIT/OFFSET에 보장되지 않음)
      const pairs = await selectAll<PairGroup>(
        (a, b) => db.rpc("repeat_sale_pair_groups", { p_group_id: g.id, p_area_band: band, p_from: DATA_START }).order("ym").order("ym_prev").range(a, b),
        `repeat_sale_pair_groups ${g.name} ${band ?? "전체"}`,
      );
      const pts = repeatIndex(pairs, "bmn", partial);
      const shown = pts.filter((p) => p.value != null);
      const last = shown.at(-1);
      console.log(`  ${g.name} ${band ?? "전체"}: 쌍 ${pts.reduce((n, p) => n + p.pairs, 0)}개, ${pts.length}개월 중 값 ${shown.length}개월` +
        (last ? `, 최근 ${last.ym} ${last.value!.toFixed(1)}` : shown.length === 0 && pts.length > 0 ? " (표본 부족 → 지수 없음)" : ""));
      if (args.dry) continue;
      const key = { group_id: g.id, area_band: band ?? 0, method: "bmn" };
      const rows = pts.map((p) => ({ ...key, ym: p.ym, value: p.value, pairs: p.pairs, computed_at: now }));
      if (rows.length > 0) {
        check(await db.from("repeat_index_monthly").upsert(rows, { onConflict: "group_id,area_band,method,ym" }), "repeat_index_monthly upsert");
      }
      check(await staleRows(db, key, rows[0]?.ym, rows.at(-1)?.ym), "repeat_index_monthly 정리");
      written += rows.length;
    }
  }
  console.log(args.dry ? "(--dry: 저장 안 함)" : `repeat_index_monthly ${written}행 저장`);
}
