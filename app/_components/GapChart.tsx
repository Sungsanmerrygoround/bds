"use client";

import { useContext, useId } from "react";
import { linearY, niceTicks, seriesPaths, timeScale } from "@/lib/chart";
import { formatCount, longYm, shortYm, signedPct } from "@/lib/format";
import { gapOf } from "@/lib/versus";
import { HoverContext } from "./CompareCharts";
import {
  AxisTags, axisLayout, chartPad, chartPanel, ChartTitle, Crosshair, fx, GridLines, HoverDot, pointerSelect, readoutRow, SeriesLine, useWidth, XAxis, YearMarks,
} from "./chartKit";

// 두 단지의 가격 차(A − B) 추이. CompareCharts 안에 넣어 가격·거래량 차트와 고른 달을 같이 쓴다.
// 0 위는 A가 비싼 때(A 색 영역), 아래는 B가 비싼 때(B 색 영역).

const H = 220, T = 24, B = 10, XH = 26;

export interface GapSide {
  name: string;
  color: string;
  values: (number | null)[]; // 만원, months와 같은 길이
}

export function GapChart({ months, partialFrom, a, b, perArea }: {
  months: string[];
  partialFrom: number; // 이 인덱스부터 집계 중(점선)
  a: GapSide;
  b: GapSide;
  perArea: boolean; // 값이 3.3㎡당 가격인가 (만 원 단위로 표시)
}) {
  const { ref, w } = useWidth();
  const clip = useId();
  const [hover, setHover] = useContext(HoverContext);

  const n = months.length;
  const gaps = months.map((_, i) => gapOf(a.values[i], b.values[i]));
  const k = perArea ? 1 : 10000;
  const vals = gaps.map((g) => (g ? g.diff / k : null));
  const nums = vals.filter((v): v is number => v != null);
  if (nums.length === 0) return null;

  // 기본 선택: 집계가 끝난 달 중 값이 있는 마지막 달
  const lastDone = vals.slice(0, partialFrom).findLastIndex((v) => v != null);
  const rest = lastDone >= 0 ? lastDone : vals.findLastIndex((v) => v != null);
  const h = hover ?? rest;
  const g = gaps[h];

  const layout = axisLayout(w);
  const { L0, R0 } = layout;
  const ts = timeScale(months, w, L0, R0);
  const ticks = niceTicks(Math.min(0, ...nums), Math.max(0, ...nums), 4);
  const y = linearY(ticks, T, H, B);
  const zero = y(0);
  const num = (v: number) => (perArea ? formatCount(Math.round(v)) : v.toFixed(2));
  const unit = perArea ? "만" : "억";
  const side = !g || g.diff === 0 ? null : g.diff > 0 ? a : b;

  return (
    <section className={chartPanel}>
      <ChartTitle title="가격 차 추이" unit={perArea ? "만 원 · 전용 3.3㎡당" : "억 원"}
        right={<span className="text-caption text-muted">0보다 위 = A가 비쌈 · 아래 = B가 비쌈</span>} />
      <div className={`${chartPad} ${readoutRow}`}>
        <span className="font-semibold text-ink">
          {longYm(months[h])}
          {h >= partialFrom && <span className="ml-2 font-normal text-s2">집계 중</span>}
        </span>
        {!g ? (
          <span className="font-sans">한쪽 거래가 없어 비교할 수 없음</span>
        ) : !side ? (
          <span className="font-sans">가격이 같음</span>
        ) : (
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="inline-block h-2 w-2 shrink-0 rounded-[2px]" style={{ background: side.color }} />
            <span className="min-w-0 truncate font-sans">{side.name}</span>
            <span className="shrink-0 text-ink">+{num(Math.abs(g.diff) / k)}{unit}</span>
            <span className="shrink-0">({signedPct(gapOf(side.values[h], (side === a ? b : a).values[h])?.pct)} 비쌈)</span>
          </span>
        )}
      </div>
      <div ref={ref} className="w-full select-none" style={{ minHeight: H + XH }}>
        {w > 0 && (
          <>
            <svg width={w} height={H} className="block" role="img" aria-label={`${a.name}와 ${b.name}의 가격 차 추이`} {...pointerSelect(setHover, L0, ts.slot, n)}>
              <defs>
                <clipPath id={`${clip}-up`}><rect x={0} y={0} width={w} height={Math.max(0, zero)} /></clipPath>
                <clipPath id={`${clip}-dn`}><rect x={0} y={zero} width={w} height={Math.max(0, H - zero)} /></clipPath>
              </defs>
              <GridLines ticks={ticks.filter((v) => v !== 0)} y={y} x0={L0} x1={w - R0} />
              <YearMarks ts={ts} height={H} />
              <GapArea id={`${clip}-up`} values={vals} x={ts.X} y={y} zero={zero} color={a.color} />
              <GapArea id={`${clip}-dn`} values={vals} x={ts.X} y={y} zero={zero} color={b.color} />
              <path d={`M${L0} ${fx(zero)} H${w - R0}`} stroke="var(--muted)" />
              <SeriesLine values={vals} x={ts.X} y={y} base={zero} partial={partialFrom} color="var(--ink-2)" />
              <Crosshair x={ts.X(h)} height={H} />
              {vals[h] != null && <HoverDot x={ts.X(h)} y={y(vals[h]!)} color="var(--ink)" />}
              <AxisTags items={[{ key: "gap", value: vals[rest]!, color: "var(--ink-2)" }]} y={y} height={H} ticks={ticks}
                fmtTick={(v) => (perArea ? formatCount(v) : `${v}억`)} fmtTag={num} w={w} layout={layout} />
            </svg>
            <XAxis ts={ts} w={w} h={h} label={shortYm(months[h])} layout={layout} height={XH} />
          </>
        )}
      </div>
    </section>
  );
}

/** 선과 0 기준선 사이를 옅게 채운다 (clip으로 위·아래 색을 나눔) */
function GapArea({ id, values, x, y, zero, color }: {
  id: string;
  values: (number | null)[];
  x: (i: number) => number;
  y: (v: number) => number;
  zero: number;
  color: string;
}) {
  return <g clipPath={`url(#${id})`} style={{ fill: color, fillOpacity: 0.22 }}><path d={seriesPaths(values, x, y, zero, values.length).area} /></g>;
}
