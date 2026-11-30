"use client";

import { useState, type ReactNode } from "react";
import { linearY, niceTicks, type TimeScale } from "@/lib/chart";
import {
  AxisTags, axisLayout, chartPad, chartPanel, ChartTitle, Crosshair, fx, GridLines, HoverDot, lastTags, pointerSelect, readoutRow,
  SeriesLine, Swatch, useWidth, XAxis, YearMarks,
} from "./chartKit";

// 선 차트 틀: 제목 · 읽기 줄 · 선(크로스헤어, 오른쪽 축 태그) · 날짜 줄 · 아래 설명.
// 월별 지표(MetricChart)와 주간 지수(WeeklyChart)가 같이 쓰고, 시간축·읽기 줄 글·날짜 이름만 다르게 넘긴다.

export interface LineSeries {
  key: string;
  label: string;
  color: string;
  values: (number | null)[];
  dashed?: boolean; // 선 전체 점선 (같은 색 두 번째 계열)
}

const XH = 26;
const T = 22, B = 6; // 위·아래 여백

export function LineChart({ title, unit, note, n, scale, initial, partialFrom = n, tagsUpto, series, fmt, zero = false, height, ariaLabel, heading, valueText, xLabel, children }: {
  title: string;
  unit: string;
  note?: ReactNode;
  n: number; // 시점 수
  scale: (w: number, L0: number, R0: number) => TimeScale;
  initial: number; // 마우스를 올리기 전 고른 시점
  partialFrom?: number; // 이 시점부터 선을 점선으로 (집계 중)
  tagsUpto?: number; // 오른쪽 태그는 이 시점까지 중 마지막 값
  series: LineSeries[];
  fmt: (v: number) => string; // 축 눈금·태그
  zero?: boolean; // 0 기준선 (변동률)
  height: number;
  ariaLabel: string;
  heading: (h: number) => ReactNode; // 읽기 줄 맨 앞 (고른 시점 이름)
  valueText: (s: LineSeries, h: number) => string; // 읽기 줄 계열 값
  xLabel: (h: number) => string; // 날짜 줄의 고른 시점 이름
  children?: ReactNode; // 차트 아래 부가 설명
}) {
  const { ref, w } = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const h = hover ?? initial;

  const layout = axisLayout(w);
  const { L0, R0 } = layout;
  const ts = scale(w, L0, R0);
  const pointer = pointerSelect(setHover, L0, ts.slot, n);

  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  const lo = Math.min(...all, ...(zero ? [0] : [])), hi = Math.max(...all, ...(zero ? [0] : []));
  const ticks = all.length ? niceTicks(lo, hi, 5) : [0, 1];
  const y = linearY(ticks, T, height, B);
  const hx = ts.X(h);

  const tags = lastTags(series, tagsUpto); // 오른쪽 태그: 계열별 최근 값

  return (
    <section className={chartPanel}>
      <ChartTitle title={title} unit={unit} right={note && <span className="text-caption text-muted">{note}</span>} />
      <div className={`${chartPad} ${readoutRow}`}>
        {heading(h)}
        {series.map((s) => <Swatch key={s.key} color={s.color} label={s.label} value={valueText(s, h)} />)}
      </div>
      <div ref={ref} className="w-full select-none" style={{ minHeight: height + XH }}>
        {w > 0 && all.length > 0 && (
          <>
            <svg width={w} height={height} className="block" role="img" aria-label={ariaLabel} {...pointer}>
              <GridLines ticks={ticks} y={y} x0={L0} x1={w - R0} />
              {zero && ticks[0] < 0 && <path d={`M${L0} ${fx(y(0))} H${w - R0}`} stroke="var(--muted)" strokeDasharray="4 3" />}
              <YearMarks ts={ts} height={height} />
              {series.map((s) => (
                <SeriesLine key={s.key} values={s.values} x={ts.X} y={y} base={height - B} partial={partialFrom} color={s.color}
                  dash={s.dashed ? "5 4" : undefined} />
              ))}
              <Crosshair x={hx} height={height} />
              {series.map((s) => (s.values[h] == null ? null : <HoverDot key={s.key} x={hx} y={y(s.values[h]!)} color={s.color} />))}
              <AxisTags items={tags} y={y} height={height} ticks={ticks} fmtTick={fmt} fmtTag={fmt} w={w} layout={layout} />
            </svg>
            <XAxis ts={ts} w={w} h={h} label={xLabel(h)} layout={layout} height={XH} />
          </>
        )}
        {all.length === 0 && <p className="py-12 text-center text-body text-muted">표시할 값이 없습니다.</p>}
      </div>
      {children && <div className={`${chartPad} text-meta text-muted`}>{children}</div>}
    </section>
  );
}
