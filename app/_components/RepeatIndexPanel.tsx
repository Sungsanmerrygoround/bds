import { MetricChart } from "./MetricChart";
import { bandText, type AreaBand } from "@/lib/area";
import { meanSeries, monthEndValues, rebaseAt } from "@/lib/chart";
import { shortYm } from "@/lib/format";
import { getRepeatIndex, getWeeklyIndex, type RegionGroup } from "@/lib/queries";
import { byMonth, monthEnd, monthsBetween, monthStart, partialIndex } from "@/lib/range";
import { MIN_PAIRS } from "@/lib/repeatIndex";

// 추이 화면의 '같은 단지 가격 지수': 같은 단지·같은 전용면적의 이전 거래 대비 변화만 모은 반복 거래 지수(BMN)를
// 부동산원 주간 매매지수(월말 주 값)와 같은 출발점(=100)에서 겹쳐 본다. 중위가의 구성 효과(비싼 단지가 많이 팔린 달)가 빠진다.
// 설계: docs/design/repeat-sales-index.md. 수집 작업(repeat)이 매일 계산해 둔 값을 읽기만 한다.

const TITLE = "같은 단지 가격 지수";

export async function RepeatIndexPanel({ group, band, from, to }: { group: RegionGroup; band: AreaBand | null; from: string; to: string }) {
  const rows = await getRepeatIndex(group.id, band);
  if (rows.length === 0) return null; // 아직 계산 전(또는 표 없음)

  const months = monthsBetween(from, to);
  const repeat = byMonth(months, rows, (r) => r.value);
  const unit = `${group.name} · ${bandText(band)}`;

  if (repeat.every((v) => v == null)) {
    return (
      <section className="panel px-4 py-3" aria-label={TITLE}>
        <h2 className="font-semibold">{TITLE} <span className="mono font-normal text-muted">{unit}</span></h2>
        <p className="mt-1 text-muted">
          {rows.some((r) => r.value != null)
            ? "선택한 기간에는 같은 단지 거래 쌍이 적어 지수를 내지 않았습니다. 기간을 늘려 보세요."
            : band == null
              ? "이 지역은 같은 단지 거래 쌍이 적어 지수를 내지 않습니다."
              : "이 면적대는 같은 단지 거래 쌍이 적어 지수를 내지 않습니다. 전체 면적에서 보세요."}
        </p>
      </section>
    );
  }

  // 부동산원: 구마다 월말 주 값. 구성남처럼 구가 둘이면 기준 달로 맞춘 뒤 평균
  const weekly = await getWeeklyIndex(group.regions.map((r) => r.id), ["sale"], monthStart(from), monthEnd(to));
  const rone = group.regions.map((r) => monthEndValues(weekly, r.id, "sale", months));

  // 두 지수 모두 값이 있는 첫 달을 100으로. 다음 달이 비어 있으면 그 달은 선으로 그려지지 않아(점 하나)
  // 보이는 선이 100에서 시작하지 않으므로, 같은 단지 지수가 두 달 이어지는 첫 달로 잡는다
  const common = months.findIndex((_, k) => repeat[k] != null && repeat[k + 1] != null && rone.every((m) => m[k] != null));
  const base = common >= 0 ? common : repeat.findIndex((v) => v != null);
  const reb = rone.length === 0 || common < 0 ? months.map(() => null) : meanSeries(rone.map((m) => rebaseAt(m, base)));

  const partial = partialIndex(months);
  // 기본(집계 끝난 마지막 달)이 20쌍 미만이라 비어 있으면 읽기 줄이 '-'로 열리므로 값 있는 마지막 달을 고른다
  const focus = repeat.findLastIndex((v, k) => k < partial && v != null);
  const focusPairs = rows.find((r) => r.ym === months[focus])?.pairs ?? 0;

  return (
    <MetricChart
      title={TITLE}
      unit={unit}
      note={`${shortYm(months[base])} = 100`}
      months={months}
      partialFrom={partial}
      focus={focus >= 0 ? focus : undefined}
      series={[
        { key: "repeat", label: "같은 단지", color: "var(--series-1)", values: rebaseAt(repeat, base) },
        { key: "reb", label: group.regions.length > 1 ? "부동산원(구 평균)" : "부동산원", color: "var(--ink-2)", values: reb },
      ]}
      format="index"
      height={200}
    >
      같은 단지·같은 전용면적의 직전 거래 대비 가격 변화만 모은 반복 거래 지수(직거래·해제·오래된 미등기 제외). 중위가와 달리 그달 어떤 단지가 많이 팔렸는지에 흔들리지 않는다.
      거래 쌍이 {MIN_PAIRS}쌍 미만인 달은 비운다{focus >= 0 ? ` (${shortYm(months[focus])} ${focusPairs}쌍)` : ""}.
      부동산원 지수는 면적 구분 없는 구 전체 주간 지수의 월말 값.
    </MetricChart>
  );
}
