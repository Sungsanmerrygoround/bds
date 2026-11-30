"use client";

import type { ReactNode } from "react";
import { timeScale } from "@/lib/chart";
import { longYm, shortYm, signedPct } from "@/lib/format";
import { LineChart, type LineSeries } from "./LineChart";

// 월별 지표 선 차트 (전세 갱신 등). 같은 단위의 계열만 한 차트에 — 단위가 다르면 차트를 나눈다.

export type MetricSeries = Omit<LineSeries, "dashed">;

// 서버 컴포넌트에서 함수를 넘길 수 없어 형식은 이름으로 받는다
const FORMATS = {
  pct: (v: number) => `${v.toFixed(0)}%`,
  signedPct: (v: number) => signedPct(v),
  rate: (v: number) => `${v.toFixed(2)}%`,
  index: (v: number) => v.toFixed(1),
} as const;
export type MetricFormat = keyof typeof FORMATS;

export function MetricChart({ title, unit, note, months, partialFrom, partialLabel = "집계 중", focus, series, format, height = 220, zero = false, children }: {
  title: string;
  unit: string;
  note?: ReactNode;
  months: string[];
  partialFrom: number; // 이 인덱스부터 집계 중(점선)
  partialLabel?: string; // partialFrom 이후 달 이름 옆 표시 (금리는 "발표 전")
  focus?: number; // 처음 선택해 둘 달 (기본: 집계 끝난 마지막 달)
  series: MetricSeries[];
  format: MetricFormat;
  height?: number;
  zero?: boolean; // 0 기준선 (변동률)
  children?: ReactNode; // 차트 아래 부가 설명
}) {
  const fmt = FORMATS[format];
  const n = months.length;
  const lastDone = Math.max(0, Math.min(partialFrom, n) - 1);
  return (
    <LineChart
      title={title}
      unit={unit}
      note={note}
      n={n}
      scale={(w, L0, R0) => timeScale(months, w, L0, R0)}
      initial={focus ?? lastDone}
      partialFrom={partialFrom}
      tagsUpto={lastDone} // 오른쪽 태그: 계열별 집계 끝난 최근 값
      series={series}
      fmt={fmt}
      zero={zero}
      height={height}
      ariaLabel={`${title} 월별 차트`}
      heading={(h) => (
        <span className="font-semibold text-ink">
          {longYm(months[h])}
          {h >= partialFrom && <span className="ml-2 font-normal text-s2">{partialLabel}</span>}
        </span>
      )}
      valueText={(s, h) => (s.values[h] == null ? "-" : fmt(s.values[h]!))}
      xLabel={(h) => shortYm(months[h])}
    >
      {children}
    </LineChart>
  );
}
