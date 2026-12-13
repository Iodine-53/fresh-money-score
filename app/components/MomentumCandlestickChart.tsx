"use client";

import { useMemo, useState } from "react";
import type { OhlcvCandle } from "@/lib/coingecko";
import type { BuyMarker, BuyMarkerKind, MomentumChartData } from "@/lib/score-service";
import { formatPrice, formatSharePct, formatUsdCompact, shortAddress } from "@/lib/format";

const MARKER_META: Record<
  BuyMarkerKind,
  { label: string; fill: string; textClass: string; dotClass: string; order: number }
> = {
  unclassified: {
    label: "Unclassified",
    fill: "#94A3B8",
    textClass: "text-slate-300",
    dotClass: "bg-slate-400",
    order: 0,
  },
  experienced: {
    label: "Experienced",
    fill: "#38BDF8",
    textClass: "text-sky-300",
    dotClass: "bg-sky-400",
    order: 1,
  },
  new: {
    label: "New",
    fill: "#B8F53B",
    textClass: "text-fresh",
    dotClass: "bg-fresh",
    order: 2,
  },
  recycled: {
    label: "Recycled",
    fill: "#FF5A5F",
    textClass: "text-dangerish",
    dotClass: "bg-dangerish",
    order: 3,
  },
};

function formatAxisTime(tsMs: number, spanMs: number): string {
  const d = new Date(tsMs);
  const hhmm = d.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  if (spanMs > 24 * 3_600_000) {
    const md = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return `${md} ${hhmm}`;
  }
  return hhmm;
}

const SVG_W = 600;
const SVG_H = 220;
const PAD_L = 8;
const PAD_R = 8;
const PAD_T = 12;
const PAD_B = 12;
const PLOT_W = SVG_W - PAD_L - PAD_R;
const PLOT_H = SVG_H - PAD_T - PAD_B;

export function MomentumCandlestickChart({ chart }: { chart: MomentumChartData }) {
  const [hoverInfo, setHoverInfo] = useState<
    | { type: "marker"; marker: BuyMarker; x: number; y: number }
    | { type: "candle"; candle: OhlcvCandle; x: number }
    | null
  >(null);

  const layout = useMemo(() => {
    const { candles, markers, windowStartMs, windowEndMs, intervalMs } = chart;
    const domainStart =
      candles.length > 0 ? Math.min(windowStartMs, candles[0].ts) : windowStartMs;
    const domainEnd =
      candles.length > 0
        ? Math.max(windowEndMs, candles[candles.length - 1].ts + intervalMs)
        : windowEndMs;
    const rawTimeSpan = domainEnd - domainStart;
    const safeTimeSpan = rawTimeSpan > 0 ? rawTimeSpan : Math.max(intervalMs, 60_000);
    const effectiveStart = rawTimeSpan > 0 ? domainStart : domainStart - safeTimeSpan / 2;

    let rawMin = Infinity;
    let rawMax = -Infinity;
    for (const c of candles) {
      if (c.low < rawMin) rawMin = c.low;
      if (c.high > rawMax) rawMax = c.high;
    }
    for (const m of markers) {
      if (m.priceUsd < rawMin) rawMin = m.priceUsd;
      if (m.priceUsd > rawMax) rawMax = m.priceUsd;
    }
    if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) {
      rawMin = 0;
      rawMax = 1;
    }
    const priceSpan = rawMax - rawMin;
    const padPrice = priceSpan > 0 ? priceSpan * 0.08 : Math.max(rawMax * 0.04, 1e-12);
    const minPrice = Math.max(0, rawMin - padPrice);
    const maxPrice = rawMax + padPrice;
    const domainPriceSpan = maxPrice - minPrice || 1;

    const toX = (ts: number) => PAD_L + ((ts - effectiveStart) / safeTimeSpan) * PLOT_W;
    const toY = (price: number) =>
      PAD_T + PLOT_H - ((price - minPrice) / domainPriceSpan) * PLOT_H;

    const candleWidth = Math.max(
      2.5,
      Math.min(18, ((intervalMs / safeTimeSpan) * PLOT_W) * 0.72),
    );

    const plottedMarkers = [...markers]
      .sort((a, b) => MARKER_META[a.kind].order - MARKER_META[b.kind].order || a.ts - b.ts)
      .map((m) => ({
        marker: m,
        cx: toX(m.ts),
        cy: toY(m.priceUsd),
      }));

    const plottedCandles = candles.map((c) => {
      const center = toX(c.ts + intervalMs / 2);
      const yHigh = toY(c.high);
      const yLow = toY(c.low);
      const yOpen = toY(c.open);
      const yClose = toY(c.close);
      const bull = c.close >= c.open;
      return {
        candle: c,
        cx: center,
        x: center - candleWidth / 2,
        w: candleWidth,
        yHigh,
        yLow,
        bodyTop: Math.min(yOpen, yClose),
        bodyHeight: Math.max(1.5, Math.abs(yClose - yOpen)),
        bull,
      };
    });

    const counts: Record<BuyMarkerKind, number> = {
      recycled: 0,
      new: 0,
      experienced: 0,
      unclassified: 0,
    };
    for (const m of markers) counts[m.kind] += 1;

    return {
      effectiveStart,
      safeTimeSpan,
      minPrice,
      midPrice: (minPrice + maxPrice) / 2,
      maxPrice,
      plottedCandles,
      plottedMarkers,
      counts,
    };
  }, [chart]);

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * SVG_W;
    const svgY = ((e.clientY - rect.top) / rect.height) * SVG_H;

    let bestMarker: { marker: BuyMarker; x: number; y: number; dist: number } | null = null;
    for (const item of layout.plottedMarkers) {
      const dx = item.cx - svgX;
      const dy = item.cy - svgY;
      const dist = Math.hypot(dx, dy);
      if (dist <= 14 && (!bestMarker || dist < bestMarker.dist)) {
        bestMarker = { marker: item.marker, x: item.cx, y: item.cy, dist };
      }
    }
    if (bestMarker) {
      setHoverInfo({
        type: "marker",
        marker: bestMarker.marker,
        x: bestMarker.x,
        y: bestMarker.y,
      });
      return;
    }

    let bestCandle: { candle: OhlcvCandle; x: number; dist: number } | null = null;
    for (const item of layout.plottedCandles) {
      const dist = Math.abs(item.cx - svgX);
      if (dist <= 20 && (!bestCandle || dist < bestCandle.dist)) {
        bestCandle = { candle: item.candle, x: item.cx, dist };
      }
    }
    if (bestCandle) {
      setHoverInfo({ type: "candle", candle: bestCandle.candle, x: bestCandle.x });
    } else {
      setHoverInfo(null);
    }
  }

  const hasCandles = layout.plottedCandles.length > 0;
  const hasMarkers = layout.plottedMarkers.length > 0;

  return (
    <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0d1117] p-4">
      {/* Header: granularity & live hover readout */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-300">
          {hasCandles
            ? `${chart.granularityLabel} pool candles · ${layout.plottedMarkers.length} buy${
                layout.plottedMarkers.length === 1 ? "" : "s"
              }`
            : `Buy trades (${layout.plottedMarkers.length})`}
        </span>

        {hoverInfo?.type === "marker" ? (
          <span className="font-mono text-xs text-slate-200">
            <span className={MARKER_META[hoverInfo.marker.kind].textClass}>
              {MARKER_META[hoverInfo.marker.kind].label}
            </span>{" "}
            · {formatUsdCompact(hoverInfo.marker.volumeUsd)} @{" "}
            {formatPrice(hoverInfo.marker.priceUsd)} ·{" "}
            {hoverInfo.marker.wallet ? shortAddress(hoverInfo.marker.wallet, 4) : "Unknown"} ·{" "}
            {formatAxisTime(hoverInfo.marker.ts, layout.safeTimeSpan)}
          </span>
        ) : hoverInfo?.type === "candle" ? (
          <span className="font-mono text-xs text-slate-300">
            {formatAxisTime(hoverInfo.candle.ts, layout.safeTimeSpan)} · O{" "}
            {formatPrice(hoverInfo.candle.open)} H {formatPrice(hoverInfo.candle.high)} L{" "}
            {formatPrice(hoverInfo.candle.low)} C {formatPrice(hoverInfo.candle.close)}
          </span>
        ) : (
          <span className="text-xs text-slate-400">Hover chart to inspect buys</span>
        )}
      </div>

      {!hasCandles && !hasMarkers ? (
        <p className="py-8 text-center text-xs text-slate-400">
          No pool candles or priced buy trades available for this window.
        </p>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-stretch gap-x-2 gap-y-2">
          <div className="relative overflow-hidden rounded-xl border border-white/8 bg-[#161b22]/70">
            <svg
              viewBox={`0 0 ${SVG_W} ${SVG_H}`}
              className="block h-auto w-full touch-none select-none"
              onPointerMove={handlePointerMove}
              onPointerLeave={() => setHoverInfo(null)}
              role="img"
              aria-label="Pool price candlesticks with classified buy trade markers"
            >
              {/* Horizontal gridlines */}
              {[PAD_T, PAD_T + PLOT_H / 2, PAD_T + PLOT_H].map((y, idx) => (
                <line
                  key={idx}
                  x1={PAD_L}
                  x2={SVG_W - PAD_R}
                  y1={y}
                  y2={y}
                  stroke="rgba(255,255,255,0.07)"
                  strokeDasharray="3 4"
                  strokeWidth={1}
                />
              ))}

              {/* Hover vertical crosshair */}
              {hoverInfo && (
                <line
                  x1={hoverInfo.x}
                  x2={hoverInfo.x}
                  y1={PAD_T}
                  y2={PAD_T + PLOT_H}
                  stroke="rgba(255,255,255,0.18)"
                  strokeDasharray="2 3"
                  strokeWidth={1}
                />
              )}

              {/* Pool OHLCV candles */}
              {layout.plottedCandles.map((c, idx) => (
                <g key={`${c.candle.ts}-${idx}`}>
                  <line
                    x1={c.cx}
                    x2={c.cx}
                    y1={c.yHigh}
                    y2={c.yLow}
                    stroke={c.bull ? "rgba(74, 222, 128, 0.55)" : "rgba(248, 113, 113, 0.55)"}
                    strokeWidth={1.2}
                  />
                  <rect
                    x={c.x}
                    y={c.bodyTop}
                    width={c.w}
                    height={c.bodyHeight}
                    rx={1}
                    fill={c.bull ? "rgba(34, 197, 94, 0.34)" : "rgba(239, 68, 68, 0.34)"}
                    stroke={c.bull ? "rgba(74, 222, 128, 0.65)" : "rgba(248, 113, 113, 0.65)"}
                    strokeWidth={0.8}
                  />
                </g>
              ))}

              {/* Buy trade dots */}
              {layout.plottedMarkers.map((item, idx) => {
                const meta = MARKER_META[item.marker.kind];
                const isHovered =
                  hoverInfo?.type === "marker" && hoverInfo.marker === item.marker;
                const baseR = item.marker.kind === "unclassified" ? 2.75 : 3.5;
                return (
                  <circle
                    key={`${item.marker.ts}-${item.marker.wallet}-${idx}`}
                    cx={item.cx}
                    cy={item.cy}
                    r={isHovered ? 5.5 : baseR}
                    fill={meta.fill}
                    fillOpacity={item.marker.kind === "unclassified" ? 0.78 : 0.95}
                    stroke="#0d1117"
                    strokeWidth={isHovered ? 1.5 : 1}
                  />
                );
              })}
            </svg>
          </div>

          {/* Y-axis price labels */}
          <div className="flex flex-col justify-between py-1 font-mono text-xs tabular-nums text-slate-400">
            <span>{formatPrice(layout.maxPrice)}</span>
            <span>{formatPrice(layout.midPrice)}</span>
            <span>{formatPrice(layout.minPrice)}</span>
          </div>

          {/* X-axis timestamps aligned directly below plot */}
          <div className="flex items-center justify-between font-mono text-xs tabular-nums text-slate-400">
            <span>{formatAxisTime(layout.effectiveStart, layout.safeTimeSpan)}</span>
            <span>
              {formatAxisTime(
                layout.effectiveStart + layout.safeTimeSpan / 2,
                layout.safeTimeSpan,
              )}
            </span>
            <span>
              {formatAxisTime(layout.effectiveStart + layout.safeTimeSpan, layout.safeTimeSpan)}
            </span>
          </div>

          {!hasCandles && (
            <p className="col-span-2 text-xs text-slate-400">
              Pool OHLCV candles were unavailable for this window; showing priced buy trades only.
            </p>
          )}
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
        {(["recycled", "new", "experienced", "unclassified"] as BuyMarkerKind[]).map((kind) => {
          const meta = MARKER_META[kind];
          return (
            <span key={kind} className="inline-flex items-center gap-1.5 text-xs text-slate-300">
              <span className={`h-2.5 w-2.5 rounded-full ${meta.dotClass}`} />
              <span>{meta.label}</span>
              <span className="font-mono tabular-nums text-slate-400">
                ({layout.counts[kind]})
              </span>
            </span>
          );
        })}

        {chart.dominantWalletFlag && chart.topBuyerSharePct !== null && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amberish/30 bg-amberish/10 px-2.5 py-0.5 text-xs font-semibold text-amberish">
            <span className="h-1.5 w-1.5 rounded-full bg-amberish" />
            One wallet is {formatSharePct(chart.topBuyerSharePct)} of buy volume
          </span>
        )}
      </div>

      {/* Required notes */}
      <div className="space-y-1 text-xs leading-relaxed text-slate-400">
        <p>Top 20 buyers by volume are classified. Others are grey.</p>
        <p>Dots can change color as wallets sell.</p>
      </div>
    </div>
  );
}
