"use client";

import type { ReactNode } from "react";
import { changePct, weekScale } from "@/lib/chart";
import { signedPct } from "@/lib/format";
import { LineChart, type LineSeries } from "./LineChart";

// 주간 지수 선 차트 (부동산원). 주간 지수는 발표되면 확정이라 "집계 중" 점선이 없다.
// dashed는 같은 지역 그룹의 두 번째 구(구성남 중원구)를 같은 색 점선으로 구분할 때 쓴다.

export type WeeklySeries = LineSeries;

const fmt = (v: number) => v.toFixed(1);
const longWeek = (d: string) => `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일 주`;

export function WeeklyChart({ title, unit, note, weeks, series, height = 200, children }: {
  title: string;
  unit: string;
  note?: ReactNode;
  weeks: string[]; // 월요일 날짜 오름차순
  series: WeeklySeries[];
  height?: number;
  children?: ReactNode;
}) {
  const n = weeks.length;
  return (
    <LineChart
      title={title}
      unit={unit}
      note={note}
      n={n}
      scale={(w, L0, R0) => weekScale(weeks, w, L0, R0)}
      initial={n - 1}
      series={series}
      fmt={fmt}
      height={height}
      ariaLabel={`${title} 주간 차트`}
      heading={(h) => <span className="font-semibold text-ink">{n ? longWeek(weeks[h]) : "-"}</span>}
      valueText={(s, h) => {
        const v = s.values[h];
        const c = changePct(s.values, h);
        return v == null ? "-" : `${fmt(v)}${c == null ? "" : ` (${signedPct(c, 2)})`}`;
      }}
      xLabel={(h) => `${weeks[h].slice(5, 7)}.${weeks[h].slice(8)}`}
    >
      {children}
    </LineChart>
  );
}
