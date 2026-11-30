"use client";

import { useState } from "react";
import { barPath, linearY, niceTicks, timeScale } from "@/lib/chart";
import { formatEok, longYm, shortYm } from "@/lib/format";
import { jeonseRatio } from "@/lib/stats";
import { FONT } from "./styles";
import {
  axisLayout, chartPad, chartPanel, ChartTitle, Crosshair, fx, GridLines, HoverDot, pointerSelect, readoutRow, SeriesLine, Swatch, Tag,
  useWidth, XAxis, YearMarks, YLabel,
} from "./chartKit";

// 추이 화면의 중위가·전세가율·거래량 차트. 세 차트가 같은 시간축과 크로스헤어를 공유한다.
// 가격 축은 오른쪽(트레이딩 차트 관례), 최신 값과 크로스헤어 값은 축 위 태그로 표시.

export interface TermPoint {
  ym: string;
  trade: number | null; // 만원
  jeonse: number | null;
  tradeCount: number;
  jeonseCount: number;
  partial: boolean; // 신고 기한 안이라 집계 중
  tradeAvg: number | null; // 3개월 거래 건수 가중 평균 (만원)
  jeonseAvg: number | null;
}

type Mode = "avg" | "month";

const PH = 320, PT = 24, PB = 4; // 가격 차트
const RH = 100, RT = 22, RB = 6; // 전세가율 차트
const XH = 26; // 날짜 눈금 줄
const VH = 150, VT = 10, VB = 4; // 거래량 차트

export function TrendTerminal({ data, title }: { data: TermPoint[]; title: string }) {
  const { ref, w } = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  // 기본은 3개월 평균선: 월별 중위가는 거래가 적은 달에 어떤 단지가 팔렸는지에 따라 크게 튄다
  const [mode, setMode] = useState<Mode>("avg");
  const avg = mode === "avg";

  const months = data.map((d) => d.ym);
  const firstPartial = data.findIndex((d) => d.partial);
  const P = firstPartial < 0 ? data.length : firstPartial;
  const lastDone = data.findLastIndex((d, i) => i < P && (avg ? d.tradeAvg : d.trade) != null);
  const h = hover ?? (lastDone >= 0 ? lastDone : data.length - 1);

  const eok = (v: number | null) => (v == null ? null : v / 10000);
  // 선으로 그리는 값(평균 또는 월별)과, 평균일 때 옅은 점으로 깔아 두는 월별 중위가
  const rawTrade = data.map((d) => eok(d.trade));
  const rawJeon = data.map((d) => eok(d.jeonse));
  const trade = avg ? data.map((d) => eok(d.tradeAvg)) : rawTrade;
  const jeon = avg ? data.map((d) => eok(d.jeonseAvg)) : rawJeon;
  const ratio = data.map((d) => (avg ? jeonseRatio(d.tradeAvg, d.jeonseAvg) : jeonseRatio(d.trade, d.jeonse)));
  const hd = data[h];

  const layout = axisLayout(w);
  const { L0, R0, font } = layout;
  const ts = timeScale(months, w, L0, R0);
  const { X } = ts;
  const pointer = pointerSelect(setHover, L0, ts.slot, ts.n);

  // 축 범위는 월별 점까지 담는다 (평균선만 기준으로 잡으면 튀는 달의 점이 잘린다)
  const priceVals = [...trade, ...jeon, ...(avg ? [...rawTrade, ...rawJeon] : [])].filter((v): v is number => v != null);
  const pt = niceTicks(Math.min(...priceVals), Math.max(...priceVals), 5);
  const py = linearY(pt, PT, PH, PB);

  const ratioVals = ratio.filter((v): v is number => v != null);
  const rt = ratioVals.length ? niceTicks(Math.min(...ratioVals), Math.max(...ratioVals), 2) : [];
  const ry = linearY(rt, RT, RH, RB);

  const vt = niceTicks(0, Math.max(1, ...data.map((d) => Math.max(d.tradeCount, d.jeonseCount))), 4);
  const vy = linearY(vt, VT, VH, VB); // 거래량 눈금은 0부터

  const hx = X(h);
  const tagX = w - R0 + 4;
  const lastT = trade.findLastIndex((v) => v != null);
  const lastJ = jeon.findLastIndex((v) => v != null);
  // 크로스헤어 값 태그: 최신값 태그와 20px 안으로 붙으면 위/아래로 비켜 놓는다
  const hoverTagY = (() => {
    if (trade[h] == null) return null;
    const y = py(trade[h]!), ly = lastT >= 0 ? py(trade[lastT]!) : -99;
    return Math.abs(y - ly) < 20 ? ly + (y >= ly ? 20 : -20) : y;
  })();
  // 넓은 화면에서는 오른쪽 축의 눈금 라벨이 태그와 겹치면 숨긴다 (좁은 화면은 라벨이 왼쪽이라 겹치지 않음)
  const tagYs = [lastT >= 0 ? py(trade[lastT]!) : null, lastJ >= 0 ? py(jeon[lastJ]!) : null, hoverTagY].filter((v): v is number => v != null);
  // 좁은 화면은 라벨이 차트 안쪽 왼쪽이라 맨 위 연도 라벨(y≈14)과 겹치는 눈금만 뺀다
  const showTick = (y: number) => (layout.compact ? y - 4 > 26 : tagYs.every((t) => Math.abs(t - y) >= 14));

  return (
    <>
      <section className={chartPanel}>
        <ChartTitle
          title={avg ? "중위가 3개월 평균" : "월별 중위가"}
          unit={title}
          right={<ModeToggle mode={mode} onChange={setMode} />}
        />
        <p className={`${chartPad} mono text-caption leading-relaxed text-muted`}>
          {/* 375px에서 한 줄(약 37자)에 들어가게. 평균은 월별 중위가의 거래 건수 가중 평균이라 '중위가'가 아니라 '평균' */}
          {avg ? "선 3개월 평균(거래량 가중) · 점 그달 중위가 · 점선 집계 중" : "점선 집계 중(신고 30일 이내)"}
        </p>
        <div className={`${chartPad} ${readoutRow}`}>
          <span className="font-semibold text-ink">{longYm(hd.ym)}</span>
          <Swatch color="var(--series-1)" label="매매" value={formatEok(avg ? hd.tradeAvg : hd.trade)} />
          <Swatch color="var(--series-2)" label="전세" value={formatEok(avg ? hd.jeonseAvg : hd.jeonse)} />
          {avg && <span className="text-muted">그달 {formatEok(hd.trade)} / {formatEok(hd.jeonse)}</span>}
          <Swatch color="var(--series-3)" label="전세가율" value={ratio[h] == null ? "-" : `${Math.round(ratio[h]!)}%`} />
          <span>거래 <span className="text-ink">{hd.tradeCount}</span> / <span className="text-ink">{hd.jeonseCount}</span>건</span>
          {hd.partial && <span className="text-s2">집계 중</span>}
        </div>
        <div ref={ref} className="relative w-full select-none" style={{ height: PH + RH + XH + 4 }}>
          {w > 0 && priceVals.length > 0 && (
            <>
              <svg width={w} height={PH} className="absolute left-0 top-0 block" role="img" aria-label={avg ? "매매·전세 중위가 3개월 평균 차트" : "월별 매매·전세 중위가 차트"} {...pointer}>
                <GridLines ticks={pt} y={py} x0={L0} x1={w - R0} />
                <YearMarks ts={ts} height={PH} />
                {avg && <MonthDots values={rawJeon} x={X} y={py} partial={P} color="var(--series-2)" />}
                {avg && <MonthDots values={rawTrade} x={X} y={py} partial={P} color="var(--series-1)" />}
                <SeriesLine values={jeon} x={X} y={py} base={PH - PB} partial={P} color="var(--series-2)" area="grad-s2" width={2.25} />
                <SeriesLine values={trade} x={X} y={py} base={PH - PB} partial={P} color="var(--series-1)" area="grad-s1" width={2.25} />
                <Crosshair x={hx} height={PH} />
                {trade[h] != null && (
                  <>
                    <path d={`M${L0} ${fx(py(trade[h]!))} H${w - R0}`} stroke="#6b7280" strokeDasharray="3 3" />
                    <circle cx={hx} cy={py(trade[h]!)} r={10} fill="var(--series-1)" fillOpacity={0.18} />
                    <HoverDot x={hx} y={py(trade[h]!)} color="var(--series-1)" r={4.5} />
                  </>
                )}
                {jeon[h] != null && <HoverDot x={hx} y={py(jeon[h]!)} color="var(--series-2)" r={4.5} />}
                {pt.slice(layout.compact ? 1 : 0).filter((v) => showTick(py(v))).map((v) => (
                  <YLabel key={v} y={py(v)} text={`${v}억`} w={w} layout={layout} />
                ))}
                {lastJ >= 0 && <Tag x={tagX} y={py(jeon[lastJ]!)} text={jeon[lastJ]!.toFixed(2)} bg="var(--series-2)" fg="var(--page)" font={font} />}
                {lastT >= 0 && <Tag x={tagX} y={py(trade[lastT]!)} text={trade[lastT]!.toFixed(2)} bg="var(--series-1)" fg="var(--page)" font={font} />}
                {hoverTagY != null && h !== lastT && <Tag x={tagX} y={hoverTagY} text={trade[h]!.toFixed(2)} bg="var(--tag)" fg="var(--ink)" font={font} />}
              </svg>

              {rt.length > 0 && (
                <svg width={w} height={RH} className="absolute left-0 block" style={{ top: PH + 4, ...pointer.style }} aria-hidden="true"
                  onPointerMove={pointer.onPointerMove} onPointerDown={pointer.onPointerDown} onPointerLeave={pointer.onPointerLeave}>
                  <path d={`M0 0.5 H${w}`} stroke="var(--axis)" />
                  <GridLines ticks={rt} y={ry} x0={L0} x1={w - R0} />
                  <YearMarks ts={ts} height={RH} labels={false} />
                  <text x={L0} y={15} fontSize={FONT.caption} letterSpacing="0.08em" fill="var(--muted)">전세가율</text>
                  <SeriesLine values={ratio} x={X} y={ry} base={RH - RB} partial={P} color="var(--series-3)" area="grad-s3" width={1.75} />
                  <Crosshair x={hx} height={RH} />
                  {ratio[h] != null && <HoverDot x={hx} y={ry(ratio[h]!)} color="var(--series-3)" />}
                  {rt.map((v) => (
                    // 좁은 화면에서도 전세가율 라벨은 오른쪽(왼쪽 위에 '전세가율' 제목이 있음)
                    <text key={v} x={w - R0 + (layout.compact ? 6 : 10)} y={ry(v) + 4} className="mono" fontSize={font} fill="var(--muted)">{v}%</text>
                  ))}
                </svg>
              )}

              <div className="absolute left-0" style={{ top: PH + RH + 6 }}>
                <XAxis ts={ts} w={w} h={h} label={shortYm(months[h])} layout={layout} height={XH} />
              </div>
            </>
          )}
        </div>
      </section>

      <section className={chartPanel}>
        <div className={`${chartPad} flex flex-wrap items-center justify-between gap-2`}>
          <h2 className="text-body font-semibold">월별 거래량</h2>
          <div className="mono flex gap-4 text-meta text-ink-2">
            <Swatch color="var(--series-1)" label="매매" value={`${hd.tradeCount}`} />
            <Swatch color="var(--series-2)" label="전세" value={`${hd.jeonseCount}`} />
          </div>
        </div>
        <div className="relative w-full select-none" style={{ height: VH }}>
          {w > 0 && (
            <svg width={w} height={VH} className="block" role="img" aria-label="월별 거래량 차트: 매매는 막대, 전세는 선" {...pointer}>
              <GridLines ticks={vt.slice(1)} y={vy} x0={L0} x1={w - R0} />
              <rect x={hx - ts.slot / 2} y={0} width={ts.slot} height={VH - VB} rx={3} fill="#fff" fillOpacity={0.035} />
              <Bars data={data} x={X} y={vy} base={VH - VB} slot={ts.slot} h={h} partial={P} />
              <path d={`M${L0} ${VH - VB + 0.5} H${w - R0}`} stroke="var(--axis)" />
              {vt.slice(1, -1).map((v) => <YLabel key={v} y={vy(v)} text={String(v)} w={w} layout={layout} />)}
            </svg>
          )}
        </div>
      </section>
    </>
  );
}

/** 3개월 평균 화면에서 그달 중위가를 옅은 점으로. 신고 기한 안인 달(partial~)은 선처럼 '덜 집계됨'이 보이게 속을 비운다 */
function MonthDots({ values, x, y, partial, color }: {
  values: (number | null)[];
  x: (i: number) => number;
  y: (v: number) => number;
  partial: number;
  color: string;
}) {
  return (
    <g aria-hidden="true">
      {values.map((v, i) => (v == null ? null : i < partial
        ? <circle key={i} cx={fx(x(i))} cy={fx(y(v))} r={2.25} fill={color} fillOpacity={0.45} />
        : <circle key={i} cx={fx(x(i))} cy={fx(y(v))} r={2.25} fill="none" stroke={color} strokeOpacity={0.6} />))}
    </g>
  );
}

function ModeToggle({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const opts: [Mode, string][] = [["avg", "3개월 평균"], ["month", "월별"]];
  return (
    <div role="group" aria-label="중위가 표시 방식" className="mono flex rounded-md border border-[var(--axis)] p-0.5 text-caption">
      {opts.map(([m, label]) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={() => onChange(m)}
          className={`min-h-7 rounded px-2.5 ${mode === m ? "bg-surface-2 text-ink" : "text-muted hover:text-ink-2"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * 월별 거래량: 매매는 막대, 전세는 선으로 겹친다.
 * (얇은 막대 두 개를 번갈아 두면 서로 구분이 어렵고, 쌓으면 전세 칸의 바닥이 매달마다 달라 비교가 어렵다)
 */
function Bars({ data, x, y, base, slot, h, partial }: {
  data: TermPoint[];
  x: (i: number) => number;
  y: (v: number) => number;
  base: number;
  slot: number;
  h: number;
  partial: number;
}) {
  const bw = Math.max(2, Math.min(18, slot * 0.62));
  let t = "", th = "";
  data.forEach((d, i) => {
    const a = barPath(x(i) - bw / 2, bw, y(d.tradeCount), base);
    if (i === h) th = a;
    else t += a;
  });
  return (
    <g>
      <path d={t} fill="var(--series-1)" fillOpacity={0.42} />
      <path d={th} fill="var(--series-1)" />
      <SeriesLine values={data.map((d) => d.jeonseCount)} x={x} y={y} base={base} partial={partial} color="var(--series-2)" width={2} />
      <HoverDot x={x(h)} y={y(data[h].jeonseCount)} color="var(--series-2)" />
    </g>
  );
}
