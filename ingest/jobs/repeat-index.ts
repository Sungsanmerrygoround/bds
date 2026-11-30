// 같은 단지 반복 거래 지수 계산 (설계: docs/design/repeat-sales-index.md)
// 실거래 수집 뒤에 돈다: 그룹 × 면적대(전체 포함)마다 거래 쌍을 받아 BMN으로 풀고 repeat_index_monthly에 덮어쓴다.
// 외부 API를 부르지 않는 계산 작업이라 ingest_runs에는 남기지 않는다(실패하면 Actions 단계가 실패로 표시).
import { AREA_BANDS } from "../../lib/area";
import { DATA_START } from "../../lib/range";
import { repeatIndex, type PairGroup } from "../../lib/repeatIndex";
import type { Args } from "../args";
import { check, selectAll, serviceClient } from "../db";

const BANDS = [null, ...AREA_BANDS] as const;

export async function runRepeatIndex(args: Args) {
  const db = serviceClient();
  const groups = check(await db.from("region_groups").select("id, name").order("sort_order"), "region_groups 조회") as { id: number; name: string }[];
  const now = new Date().toISOString();
  let written = 0;
  for (const g of groups) {
    for (const band of BANDS) {
      const pairs = await selectAll<PairGroup>(
        (a, b) => db.rpc("repeat_sale_pair_groups", { p_group_id: g.id, p_area_band: band, p_from: DATA_START }).range(a, b),
        `repeat_sale_pair_groups ${g.name} ${band ?? "전체"}`,
      );
      const pts = repeatIndex(pairs, "bmn");
      const shown = pts.filter((p) => p.value != null);
      const last = shown.at(-1);
      console.log(`  ${g.name} ${band ?? "전체"}: 쌍 ${pts.reduce((n, p) => n + p.pairs, 0)}개, ${pts.length}개월 중 값 ${shown.length}개월` +
        (last ? `, 최근 ${last.ym} ${last.value!.toFixed(1)}` : shown.length === 0 && pts.length > 0 ? " (표본 부족 → 지수 없음)" : ""));
      if (args.dry || pts.length === 0) continue;
      const rows = pts.map((p) => ({ group_id: g.id, area_band: band ?? 0, method: "bmn", ym: p.ym, value: p.value, pairs: p.pairs, computed_at: now }));
      check(await db.from("repeat_index_monthly").upsert(rows, { onConflict: "group_id,area_band,method,ym" }), "repeat_index_monthly upsert");
      written += rows.length;
    }
  }
  console.log(args.dry ? "(--dry: 저장 안 함)" : `repeat_index_monthly ${written}행 저장`);
}
