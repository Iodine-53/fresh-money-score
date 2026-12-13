"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { RotateCcw } from "lucide-react";
import type { OhlcvCandle } from "@/lib/coingecko";
import type { BuyMarker, BuyMarkerKind, MomentumChartData } from "@/lib/score-service";
import { formatPrice, formatSharePct, formatUsdCompact, shortAddress } from "@/lib/format";

const MARKER_META: Record<
  BuyMarkerKind,
  {
    label: string;
    fill: string;
    textClass: string;
    dotClass: string;
    badgeClass: string;
    order: number;
  }
> = {
  recycled: {
    label: "Recycled",
    fill: "#FF5A5F",
    textClass: "text-dangerish",
    dotClass: "bg-dangerish",
    badgeClass: "border-dangerish/35 bg-dangerish/15 text-dangerish",
    order: 3,
  },
  new: {
    label: "New",
    fill: "#B8F53B",
    textClass: "text-fresh",
    dotClass: "bg-fresh",
    badgeClass: "border-fresh/35 bg-fresh/15 text-fresh",
    order: 2,
  },
  experienced: {
    label: "Experienced",
    fill: "#38BDF8",
    textClass: "text-sky-300",
    dotClass: "bg-sky-400",
    badgeClass: "border-sky-400/35 bg-sky-400/15 text-sky-300",
    order: 1,
  },
  unclassified: {
    label: "Unclassified",
    fill: "#94A3B8",
    textClass: "text-slate-300",
    dotClass: "bg-slate-400",
    badgeClass: "border-white/15 bg-white/5 text-slate-300",
    order: 0,
  },
};

const LEGEND_ORDER: BuyMarkerKind[] = ["recycled", "new", "experienced", "unclassified"];

interface PlottedDot {
  id: number;
  marker: BuyMarker;
  cx: number;
  cy: number;
  r: number;
  offScale: "high" | "low" | null;
}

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

function dotRadiusForUsd(volumeUsd: number, kind: BuyMarkerKind): number {
  const base = kind === "unclassified" ? 3 : 3.75;
  const boost = Math.log10(Math.max(100, volumeUsd) / 100) * 1.4;
  return Math.max(3, Math.min(7, base + boost));
}

function precisionForPrice(price: number): { precision: number; minMove: number } {
  if (!(price > 0) || !Number.isFinite(price)) return { precision: 4, minMove: 0.0001 };
  if (price >= 100) return { precision: 2, minMove: 0.01 };
  if (price >= 1) return { precision: 3, minMove: 0.001 };
  if (price >= 0.01) return { precision: 4, minMove: 0.0001 };
  if (price >= 0.0001) return { precision: 6, minMove: 0.000001 };
  if (price >= 0.000001) return { precision: 8, minMove: 0.00000001 };
  return { precision: 10, minMove: 0.0000000001 };
}

function dedupeCandles(candles: OhlcvCandle[]): OhlcvCandle[] {
  const bySec = new Map<number, OhlcvCandle>();
  for (const c of candles) {
    const sec = Math.floor(c.ts / 1000);
    const existing = bySec.get(sec);
    if (!existing) {
      bySec.set(sec, { ...c, ts: sec * 1000 });
    } else {
      bySec.set(sec, {
        ts: sec * 1000,
        open: existing.open,
        high: Math.max(existing.high, c.high),
        low: Math.min(existing.low, c.low),
        close: c.close,
        volumeUsd: existing.volumeUsd + c.volumeUsd,
      });
    }
  }
  return [...bySec.values()].sort((a, b) => a.ts - b.ts);
}

function findContainingCandleIndex(candleTimesSec: number[], targetSec: number): number {
  let lo = 0;
  let hi = candleTimesSec.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (candleTimesSec[mid] <= targetSec) lo = mid + 1;
    else hi = mid - 1;
  }
  return Math.max(0, Math.min(candleTimesSec.length - 1, hi));
}

export function MomentumCandlestickChart({ chart }: { chart: MomentumChartData }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartApiRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);

  const [visibleKinds, setVisibleKinds] = useState<Record<BuyMarkerKind, boolean>>({
    recycled: true,
    new: true,
    experienced: true,
    unclassified: true,
  });
  const [paneSize, setPaneSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [plottedDots, setPlottedDots] = useState<PlottedDot[]>([]);
  const [hoveredDot, setHoveredDot] = useState<PlottedDot | null>(null);
  const [pinnedDot, setPinnedDot] = useState<PlottedDot | null>(null);
  const [hoveredCandle, setHoveredCandle] = useState<OhlcvCandle | null>(null);
  const [isZoomed, setIsZoomed] = useState(false);

  const candles = useMemo(() => dedupeCandles(chart.candles), [chart.candles]);
  const candleTimesSec = useMemo(() => candles.map((c) => Math.floor(c.ts / 1000)), [candles]);
  const candleBySec = useMemo(() => {
    const map = new Map<number, OhlcvCandle>();
    for (const c of candles) map.set(Math.floor(c.ts / 1000), c);
    return map;
  }, [candles]);

  const stats = useMemo(() => {
    const counts: Record<BuyMarkerKind, number> = {
      recycled: 0,
      new: 0,
      experienced: 0,
      unclassified: 0,
    };
    const volumeUsd: Record<BuyMarkerKind, number> = {
      recycled: 0,
      new: 0,
      experienced: 0,
      unclassified: 0,
    };
    for (const m of chart.markers) {
      counts[m.kind] += 1;
      volumeUsd[m.kind] += m.volumeUsd;
    }
    return { counts, volumeUsd };
  }, [chart.markers]);

  const filteredMarkers = useMemo(
    () =>
      chart.markers
        .filter((m) => visibleKinds[m.kind])
        .sort((a, b) => MARKER_META[a.kind].order - MARKER_META[b.kind].order || a.ts - b.ts),
    [chart.markers, visibleKinds],
  );

  const offScaleCount = useMemo(
    () => plottedDots.filter((d) => d.offScale !== null).length,
    [plottedDots],
  );

  const syncOverlay = useCallback(() => {
    const api = chartApiRef.current;
    const series = candleSeriesRef.current;
    if (!api || !series || candleTimesSec.length === 0) {
      setPlottedDots([]);
      return;
    }

    const size = api.paneSize(0);
    if (!(size.width > 0) || !(size.height > 0)) return;
    setPaneSize({ width: size.width, height: size.height });

    const timeScale = api.timeScale();
    const intervalSec = Math.max(1, chart.intervalMs / 1000);
    const fallbackStep = timeScale.options().barSpacing || 8;
    const nextDots: PlottedDot[] = [];

    for (let idx = 0; idx < filteredMarkers.length; idx++) {
      const m = filteredMarkers[idx];
      const tSec = m.ts / 1000;
      const cIdx = findContainingCandleIndex(candleTimesSec, tSec);
      const cTime = candleTimesSec[cIdx];
      const xCenter = timeScale.timeToCoordinate(cTime as UTCTimestamp);
      if (xCenter === null) continue;

      let stepPx = fallbackStep;
      if (cIdx + 1 < candleTimesSec.length) {
        const nextX = timeScale.timeToCoordinate(candleTimesSec[cIdx + 1] as UTCTimestamp);
        if (nextX !== null && nextX > xCenter) stepPx = nextX - xCenter;
      } else if (cIdx - 1 >= 0) {
        const prevX = timeScale.timeToCoordinate(candleTimesSec[cIdx - 1] as UTCTimestamp);
        if (prevX !== null && xCenter > prevX) stepPx = xCenter - prevX;
      }

      const frac = Math.max(0, Math.min(1, (tSec - cTime) / intervalSec));
      const cx = xCenter + (frac - 0.5) * stepPx;
      if (cx < -6 || cx > size.width + 6) continue;

      const rawY = series.priceToCoordinate(m.priceUsd);
      let cy: number;
      let offScale: "high" | "low" | null = null;
      if (rawY === null) {
        // When priceToCoordinate returns null, check candle close to determine high vs low
        const refCandle = candles[cIdx];
        if (refCandle && m.priceUsd >= refCandle.high) {
          cy = 10;
          offScale = "high";
        } else {
          cy = size.height - 10;
          offScale = "low";
        }
      } else if (rawY < 9) {
        cy = 10;
        offScale = "high";
      } else if (rawY > size.height - 9) {
        cy = size.height - 10;
        offScale = "low";
      } else {
        cy = rawY;
      }

      nextDots.push({
        id: idx,
        marker: m,
        cx,
        cy,
        r: dotRadiusForUsd(m.volumeUsd, m.kind),
        offScale,
      });
    }

    setPlottedDots(nextDots);
  }, [candleTimesSec, candles, chart.intervalMs, filteredMarkers]);

  const plottedDotsRef = useRef<PlottedDot[]>([]);
  plottedDotsRef.current = plottedDots;
  const syncOverlayRef = useRef(syncOverlay);
  syncOverlayRef.current = syncOverlay;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || candles.length === 0) {
      chartApiRef.current = null;
      candleSeriesRef.current = null;
      return;
    }

    const sortedPrices = candles.map((c) => c.close).sort((a, b) => a - b);
    const medianPrice = sortedPrices[Math.floor(sortedPrices.length / 2)] ?? 0;
    const priceFmt = precisionForPrice(medianPrice);

    const api = createChart(el, {
      width: el.clientWidth,
      height: 270,
      layout: {
        background: { type: ColorType.Solid, color: "#0d1117" },
        textColor: "#94A3B8",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
        fontSize: 12,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: "rgba(255,255,255,0.04)" },
        horzLines: { color: "rgba(255,255,255,0.06)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "rgba(255,255,255,0.22)",
          labelBackgroundColor: "#1e293b",
        },
        horzLine: {
          color: "rgba(255,255,255,0.22)",
          labelBackgroundColor: "#1e293b",
        },
      },
      localization: {
        priceFormatter: (price: number) => formatPrice(price),
      },
      rightPriceScale: {
        borderColor: "rgba(255,255,255,0.08)",
        scaleMargins: { top: 0.1, bottom: 0.24 },
      },
      timeScale: {
        borderColor: "rgba(255,255,255,0.08)",
        timeVisible: true,
        secondsVisible: chart.intervalMs < 60_000,
        rightOffset: 2,
        barSpacing: 9,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
    });

    const candleSeries = api.addSeries(CandlestickSeries, {
      upColor: "rgba(34, 197, 94, 0.42)",
      downColor: "rgba(239, 68, 68, 0.42)",
      borderUpColor: "rgba(74, 222, 128, 0.72)",
      borderDownColor: "rgba(248, 113, 113, 0.72)",
      wickUpColor: "rgba(74, 222, 128, 0.65)",
      wickDownColor: "rgba(248, 113, 113, 0.65)",
      priceFormat: {
        type: "price",
        precision: priceFmt.precision,
        minMove: priceFmt.minMove,
      },
    });

    const volumeSeries = api.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "volume",
      lastValueVisible: false,
      priceLineVisible: false,
    });
    api.priceScale("volume").applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    candleSeries.setData(
      candles.map((c) => ({
        time: Math.floor(c.ts / 1000) as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      })),
    );
    volumeSeries.setData(
      candles.map((c) => ({
        time: Math.floor(c.ts / 1000) as UTCTimestamp,
        value: c.volumeUsd,
        color:
          c.close >= c.open
            ? "rgba(34, 197, 94, 0.22)"
            : "rgba(239, 68, 68, 0.22)",
      })),
    );

    api.timeScale().fitContent();
    chartApiRef.current = api;
    candleSeriesRef.current = candleSeries;
    setPinnedDot(null);
    setHoveredDot(null);
    setHoveredCandle(null);
    setIsZoomed(false);

    let rafId = 0;
    const scheduleSync = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        syncOverlayRef.current();
      });
    };

    const handleVisibleRange = () => {
      const lr = api.timeScale().getVisibleLogicalRange();
      if (lr && candles.length > 0) {
        const zoomed = lr.from > 0.5 || lr.to < candles.length - 1.5;
        setIsZoomed(zoomed);
      }
      scheduleSync();
    };

    const handleCrosshairMove = (param: {
      time?: unknown;
      point?: { x: number; y: number };
    }) => {
      if (!param.point || param.point.x < 0 || param.point.y < 0) {
        setHoveredDot(null);
        setHoveredCandle(null);
        return;
      }

      if (typeof param.time === "number") {
        setHoveredCandle(candleBySec.get(param.time) ?? null);
      } else {
        setHoveredCandle(null);
      }

      let nearest: { dot: PlottedDot; dist: number } | null = null;
      for (const d of plottedDotsRef.current) {
        const dist = Math.hypot(d.cx - param.point.x, d.cy - param.point.y);
        if (dist <= 16 && (!nearest || dist < nearest.dist || (Math.abs(dist - nearest.dist) < 2 && MARKER_META[d.marker.kind].order > MARKER_META[nearest.dot.marker.kind].order))) {
          nearest = { dot: d, dist };
        }
      }
      setHoveredDot(nearest ? nearest.dot : null);
    };

    const handleClick = (param: { point?: { x: number; y: number } }) => {
      if (!param.point) {
        setPinnedDot(null);
        return;
      }
      let nearest: { dot: PlottedDot; dist: number } | null = null;
      for (const d of plottedDotsRef.current) {
        const dist = Math.hypot(d.cx - param.point.x, d.cy - param.point.y);
        if (dist <= 18 && (!nearest || dist < nearest.dist)) {
          nearest = { dot: d, dist };
        }
      }
      if (nearest) {
        setPinnedDot((prev) =>
          prev && prev.marker === nearest!.dot.marker ? null : nearest!.dot,
        );
      } else {
        setPinnedDot(null);
      }
    };

    api.timeScale().subscribeVisibleLogicalRangeChange(handleVisibleRange);
    api.subscribeCrosshairMove(handleCrosshairMove);
    api.subscribeClick(handleClick);

    const resizeObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width && width > 0) {
        api.applyOptions({ width: Math.floor(width) });
        scheduleSync();
      }
    });
    resizeObserver.observe(el);

    scheduleSync();

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      api.timeScale().unsubscribeVisibleLogicalRangeChange(handleVisibleRange);
      api.unsubscribeCrosshairMove(handleCrosshairMove);
      api.unsubscribeClick(handleClick);
      api.remove();
      chartApiRef.current = null;
      candleSeriesRef.current = null;
    };
  }, [candles, candleBySec, chart.intervalMs]);

  useEffect(() => {
    syncOverlay();
  }, [syncOverlay]);

  function toggleKind(kind: BuyMarkerKind) {
    setVisibleKinds((prev) => ({ ...prev, [kind]: !prev[kind] }));
    setPinnedDot(null);
    setHoveredDot(null);
  }

  function showAllKinds() {
    setVisibleKinds({
      recycled: true,
      new: true,
      experienced: true,
      unclassified: true,
    });
  }

  function resetZoom() {
    chartApiRef.current?.timeScale().fitContent();
    setPinnedDot(null);
  }

  const anyFilteredOut = LEGEND_ORDER.some((k) => !visibleKinds[k]);
  const activeDot = pinnedDot ?? hoveredDot;
  const timeSpanMs = Math.max(60_000, chart.windowEndMs - chart.windowStartMs);

  return (
    <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0d1117] p-4">
      {/* Top inspector / controls bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          {activeDot ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-semibold ${
                  MARKER_META[activeDot.marker.kind].badgeClass
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    MARKER_META[activeDot.marker.kind].dotClass
                  }`}
                />
                {MARKER_META[activeDot.marker.kind].label}
              </span>
              <span className="font-mono font-semibold text-white">
                {formatUsdCompact(activeDot.marker.volumeUsd)} @{" "}
                {formatPrice(activeDot.marker.priceUsd)}
              </span>
              <span className="font-mono text-slate-300">
                {activeDot.marker.wallet
                  ? shortAddress(activeDot.marker.wallet, 4)
                  : "Unknown"}{" "}
                · {formatAxisTime(activeDot.marker.ts, timeSpanMs)}
              </span>
              {activeDot.offScale && (
                <span className="rounded bg-amberish/15 px-1.5 py-0.5 text-xs font-semibold text-amberish">
                  Off-scale ({activeDot.offScale === "high" ? "above" : "below"} candles)
                </span>
              )}
            </div>
          ) : hoveredCandle ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-slate-300">
              <span>{formatAxisTime(hoveredCandle.ts, timeSpanMs)}</span>
              <span>O {formatPrice(hoveredCandle.open)}</span>
              <span>H {formatPrice(hoveredCandle.high)}</span>
              <span>L {formatPrice(hoveredCandle.low)}</span>
              <span>C {formatPrice(hoveredCandle.close)}</span>
              {hoveredCandle.volumeUsd > 0 && (
                <span className="text-slate-400">
                  Vol {formatUsdCompact(hoveredCandle.volumeUsd)}
                </span>
              )}
            </div>
          ) : (
            <span className="text-xs text-slate-300">
              {candles.length > 0
                ? `${chart.granularityLabel} pool candles · ${filteredMarkers.length} of ${chart.markers.length} buys · Drag to pan, pinch/scroll to zoom`
                : `Buy trades (${filteredMarkers.length})`}
            </span>
          )}
        </div>

        {(isZoomed || pinnedDot) && (
          <button
            type="button"
            onClick={resetZoom}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            <RotateCcw size={12} />
            Reset
          </button>
        )}
      </div>

      {/* Interactive Lightweight Charts + synced buy marker overlay */}
      {candles.length > 0 ? (
        <div className="relative overflow-hidden rounded-xl border border-white/8 bg-[#0d1117]">
          <div ref={containerRef} className="w-full" style={{ height: 270 }} />

          {paneSize.width > 0 && paneSize.height > 0 && (
            <svg
              width={paneSize.width}
              height={paneSize.height}
              viewBox={`0 0 ${paneSize.width} ${paneSize.height}`}
              className="pointer-events-none absolute top-0 left-0 z-10 overflow-hidden"
              aria-hidden
            >
              {plottedDots.map((d) => {
                const meta = MARKER_META[d.marker.kind];
                const isActive =
                  activeDot !== null && activeDot.marker === d.marker;
                const radius = isActive ? d.r + 2.5 : d.r;

                return (
                  <g key={`${d.marker.ts}-${d.marker.wallet}-${d.id}`}>
                    {d.offScale && (
                      <circle
                        cx={d.cx}
                        cy={d.cy}
                        r={radius + 3}
                        fill="none"
                        stroke={meta.fill}
                        strokeOpacity={0.7}
                        strokeWidth={1.25}
                        strokeDasharray="2 2"
                      />
                    )}
                    <circle
                      cx={d.cx}
                      cy={d.cy}
                      r={radius}
                      fill={meta.fill}
                      fillOpacity={d.marker.kind === "unclassified" ? 0.8 : 0.96}
                      stroke="#0d1117"
                      strokeWidth={isActive ? 2 : 1.25}
                    />
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      ) : (
        <p className="rounded-xl border border-white/8 bg-[#161b22]/60 px-4 py-8 text-center text-xs text-slate-400">
          Pool OHLCV candles were unavailable for this window.
        </p>
      )}

      {/* Interactive Legend: click any category to show/hide dots */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {LEGEND_ORDER.map((kind) => {
          const meta = MARKER_META[kind];
          const active = visibleKinds[kind];
          const count = stats.counts[kind];
          const usd = stats.volumeUsd[kind];
          return (
            <button
              key={kind}
              type="button"
              onClick={() => toggleKind(kind)}
              aria-pressed={active}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                active
                  ? "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                  : "border-white/5 bg-transparent text-slate-500 opacity-60 hover:opacity-85"
              }`}
              title={`Toggle ${meta.label} buy markers`}
            >
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dotClass}`} />
              <span className="font-medium">{meta.label}</span>
              <span className="font-mono tabular-nums text-slate-400">
                {count}
                {usd > 0 ? ` · ${formatUsdCompact(usd)}` : ""}
              </span>
            </button>
          );
        })}

        {anyFilteredOut && (
          <button
            type="button"
            onClick={showAllKinds}
            className="rounded-full border border-white/10 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:bg-white/5"
          >
            Show all
          </button>
        )}

        {offScaleCount > 0 && (
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-300"
            title="Buys executed outside the primary pool candle range are pinned at the top/bottom edge with dashed halo rings so candles stay readable"
          >
            <span className="h-2.5 w-2.5 rounded-full border border-dashed border-slate-300" />
            Halo: {offScaleCount} off-scale
          </span>
        )}

        {chart.dominantWalletFlag && chart.topBuyerSharePct !== null && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amberish/30 bg-amberish/10 px-2.5 py-1 text-xs font-semibold text-amberish">
            <span className="h-1.5 w-1.5 rounded-full bg-amberish" />
            One wallet is {formatSharePct(chart.topBuyerSharePct)} of buy volume
          </span>
        )}
      </div>

      {/* Required notes */}
      <div className="space-y-1 text-xs leading-relaxed text-slate-400">
        <p>Top 20 buyers by volume are classified. Others are grey.</p>
        <p>Dots can change color as wallets sell.</p>
        {offScaleCount > 0 && (
          <p>
            Dashed halo = buy executed outside the candle price range (pinned to the chart edge).
          </p>
        )}
      </div>
    </div>
  );
}
