import { MetricChart } from "./MetricChart";
import { bandText, type AreaBand } from "@/lib/area";
import { getRepeatIndex, getWeeklyIndex, type RegionGroup } from "@/lib/queries";
import { monthEnd, monthsBetween, monthStart } from "@/lib/range";
import { MIN_PAIRS } from "@/lib/repeatIndex";

// 추이 화면의 '같은 단지 가격 지수': 같은 단지·같은 전용면적의 이전 거래 대비 변화만 모은 반복 거래 지수(BMN)를
// 부동산원 주간 매매지수(월말 주 값)와 같은 출발점(=100)에서 겹쳐 본다. 중위가의 구성 효과(비싼 단지가 많이 팔린 달)가 빠진다.
// 설계: docs/design/repeat-sales-index.md. 수집 작업(repeat)이 매일 계산해 둔 값을 읽기만 한다.

export async function RepeatIndexPanel({ group, band, from, to, partialFrom }: {
  group: RegionGroup;
  band: AreaBand | null;
  from: string;
  to: string;
  partialFrom: string; // 이 달부터 신고 기한 안(점선)
}) {
  const rows = await getRepeatIndex(group.id, band);
  if (rows.length === 0) return null; // 아직 계산 전(또는 표 없음)

  const months = monthsBetween(from, to);
  const rs = new Map(rows.map((r) => [r.ym, r]));
  const repeat = months.map((ym) => rs.get(ym)?.value ?? null);
  const title = "같은 단지 가격 지수";
  const unit = `${group.name} · ${bandText(band)}`;

  if (repeat.every((v) => v == null)) {
    const anyValue = rows.some((r) => r.value != null);
    return (
      <section className="panel px-4 py-3" aria-label={title}>
        <h2 className="font-semibold">{title} <span className="mono font-normal text-muted">{unit}</span></h2>
        <p className="mt-1 text-muted">
          {anyValue
            ? "선택한 기간에는 같은 단지 거래 쌍이 적어 지수를 내지 않았습니다. 기간을 늘려 보세요."
            : band == null
              ? "이 지역은 같은 단지 거래 쌍이 적어 지수를 내지 않습니다."
              : "이 면적대는 같은 단지 거래 쌍이 적어 지수를 내지 않습니다. 전체 면적에서 보세요."}
        </p>
      </section>
    );
  }

  // 부동산원: 구마다 월말 주(그달 마지막 월요일 기준 주) 값. 구성남처럼 구가 둘이면 기준 달로 맞춘 뒤 평균
  const weekly = await getWeeklyIndex(group.regions.map((r) => r.id), ["sale"], monthStart(from), monthEnd(to));
  const monthly = group.regions.map((r) => {
    const last = new Map<string, number>();
    for (const w of weekly) if (w.region_id === r.id) last.set(w.week_date.slice(0, 7).replace("-", ""), w.value); // 정렬돼 있어 마지막 주가 남는다
    return months.map((ym) => last.get(ym) ?? null);
  });

  // 두 지수 모두 값이 있는 첫 달을 100으로. 다음 달이 비어 있으면 그 달은 선으로 그려지지 않아(점 하나)
  // 보이는 선이 100에서 시작하지 않으므로, 같은 단지 지수가 두 달 이어지는 첫 달로 잡는다
  const both = (k: number) => repeat[k] != null && monthly.every((m) => m[k] != null);
  const base = months.findIndex((_, k) => both(k) && repeat[k + 1] != null);
  const b = base >= 0 ? base : repeat.findIndex((v) => v != null);
  const rebase = (vals: (number | null)[]) => vals.map((v) => (v == null || vals[b] == null ? null : (v / vals[b]!) * 100));
  const reb = monthly.length === 0 || base < 0 ? months.map(() => null) : months.map((_, k) => {
    const vs = monthly.map((m) => rebase(m)[k]);
    return vs.every((v) => v != null) ? vs.reduce((s, v) => s + v!, 0) / vs.length : null;
  });
  const pi = months.findIndex((ym) => ym >= partialFrom);
  const last = [...months.keys()].reverse().find((k) => k < (pi < 0 ? months.length : pi) && repeat[k] != null);

  return (
    <MetricChart
      title={title}
      unit={unit}
      note={`${months[b].slice(2, 4)}.${months[b].slice(4)} = 100`}
      months={months}
      partialFrom={pi < 0 ? months.length : pi}
      focus={last} // 기본(집계 끝난 마지막 달)이 20쌍 미만이라 비어 있으면 읽기 줄이 '-'로 열리므로 값 있는 마지막 달
      series={[
        { key: "repeat", label: "같은 단지", color: "var(--series-1)", values: rebase(repeat) },
        { key: "reb", label: group.regions.length > 1 ? "부동산원(구 평균)" : "부동산원", color: "var(--ink-2)", values: reb },
      ]}
      format="index"
      height={200}
    >
      같은 단지·같은 전용면적의 직전 거래 대비 가격 변화만 모은 반복 거래 지수(직거래·해제·오래된 미등기 제외). 중위가와 달리 그달 어떤 단지가 많이 팔렸는지에 흔들리지 않는다.
      거래 쌍이 {MIN_PAIRS}쌍 미만인 달은 비운다{last != null ? ` (${months[last].slice(2, 4)}.${months[last].slice(4)} ${rs.get(months[last])?.pairs ?? 0}쌍)` : ""}.
      부동산원 지수는 면적 구분 없는 구 전체 주간 지수의 월말 값.
    </MetricChart>
  );
}
