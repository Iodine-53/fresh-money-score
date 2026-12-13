"use client";

import { formatPrice } from "@/lib/format";

interface BreakEvenWallBarProps {
  currentPriceUsd: number | null;
  breakEvenWallUsd: number | null;
  windowMinPriceUsd: number | null;
  windowMaxPriceUsd: number | null;
  underwaterHoldersPct: number | null;
  lowCoverage: boolean;
}

function edgeAwareStyle(pct: number): {
  left?: string;
  right?: string;
  transform?: string;
} {
  if (pct <= 36) return { left: "0%" };
  if (pct >= 64) return { right: "0%" };
  return { left: `${pct}%`, transform: "translateX(-50%)" };
}

export function BreakEvenWallBar({
  currentPriceUsd,
  breakEvenWallUsd,
  windowMinPriceUsd,
  windowMaxPriceUsd,
  underwaterHoldersPct,
  lowCoverage,
}: BreakEvenWallBarProps) {
  const hasPrices =
    currentPriceUsd !== null &&
    Number.isFinite(currentPriceUsd) &&
    currentPriceUsd > 0 &&
    breakEvenWallUsd !== null &&
    Number.isFinite(breakEvenWallUsd) &&
    breakEvenWallUsd > 0;

  const noUnderwater = underwaterHoldersPct === 0 || !hasPrices;

  if (lowCoverage || noUnderwater) {
    const isProfitState = !lowCoverage && underwaterHoldersPct === 0;
    return (
      <div className="mt-3 rounded-2xl border border-white/10 bg-[#0d1117] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-300">
            No resistance wall detected
          </span>
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
              isProfitState
                ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                : "border-white/10 bg-[#161b22] text-slate-400"
            }`}
          >
            {isProfitState ? "Holders in profit" : "Thin volume read"}
          </span>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-muted">
          {isProfitState
            ? "All priced net buyers in this window are above break-even."
            : "Under half of window buy volume is covered, so overhead wall mapping is muted."}
        </p>
      </div>
    );
  }

  const current = currentPriceUsd!;
  const wall = breakEvenWallUsd!;
  const isResistance = wall > current;

  const rawMin = Math.min(
    current,
    wall,
    windowMinPriceUsd !== null && Number.isFinite(windowMinPriceUsd) && windowMinPriceUsd > 0
      ? windowMinPriceUsd
      : current,
  );
  const rawMax = Math.max(
    current,
    wall,
    windowMaxPriceUsd !== null && Number.isFinite(windowMaxPriceUsd) && windowMaxPriceUsd > 0
      ? windowMaxPriceUsd
      : wall,
  );

  const rawSpan = rawMax - rawMin;
  const pad = rawSpan > 0 ? rawSpan * 0.05 : Math.max(current, wall) * 0.05;
  const domainMin = Math.max(0, rawMin - pad);
  const domainMax = rawMax + pad;
  const domainSpan = domainMax - domainMin;

  const toPct = (price: number): number => {
    if (!(domainSpan > 0)) return 50;
    const raw = ((price - domainMin) / domainSpan) * 100;
    return Math.max(3, Math.min(97, raw));
  };

  const currentPct = toPct(current);
  const wallPct = toPct(wall);
  const gapLeft = Math.min(currentPct, wallPct);
  const gapWidth = Math.max(2, Math.abs(wallPct - currentPct));

  const deltaPct = ((wall - current) / current) * 100;
  const deltaFormatted = `${deltaPct >= 0 ? "+" : "−"}${Math.abs(deltaPct).toFixed(1)}%`;

  return (
    <div className="mt-3 rounded-2xl border border-white/10 bg-[#0d1117] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
          Price vs. Break-Even
        </span>
        <span
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
            isResistance
              ? "border-red-400/30 bg-red-400/10 text-red-300"
              : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
          }`}
        >
          {isResistance ? "Overhead resistance" : "Support · in profit"}
        </span>
      </div>

      {/* Top marker label: Current Price */}
      <div className="relative mt-3 h-4">
        <span
          className="absolute top-0 whitespace-nowrap font-mono text-[10px] font-semibold tabular-nums text-white"
          style={edgeAwareStyle(currentPct)}
        >
          Now {formatPrice(current)}
        </span>
      </div>

      {/* Scaled horizontal track with shaded pressure/support zone */}
      <div className="relative my-1.5 flex h-5 items-center">
        <div className="relative h-2 w-full rounded-full bg-[#161b22] ring-1 ring-white/10">
          {/* Shaded gap between currentPrice and breakEvenWallPrice */}
          <div
            className={`absolute top-0 bottom-0 rounded-full ${
              isResistance
                ? "bg-gradient-to-r from-amber-500/55 to-red-500/65 ring-1 ring-red-400/30"
                : "bg-emerald-500/45 ring-1 ring-emerald-400/40"
            }`}
            style={{ left: `${gapLeft}%`, width: `${gapWidth}%` }}
          />
        </div>

        {/* Break-Even Wall marker: vertical dashed line */}
        <div
          aria-label={`Break-Even Wall ${formatPrice(wall)} (${deltaFormatted})`}
          className={`pointer-events-none absolute top-0 bottom-0 -translate-x-1/2 border-l-2 border-dashed ${
            isResistance ? "border-red-400" : "border-emerald-400"
          }`}
          style={{ left: `${wallPct}%` }}
        />

        {/* Current Price marker: solid dot */}
        <div
          aria-label={`Current price ${formatPrice(current)}`}
          className="pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow ring-2 ring-[#0d1117]"
          style={{ left: `${currentPct}%` }}
        />
      </div>

      {/* Bottom marker label: Break-Even Wall */}
      <div className="relative mt-0.5 h-4">
        <span
          className={`absolute top-0 whitespace-nowrap font-mono text-[10px] font-semibold tabular-nums ${
            isResistance ? "text-amber-300" : "text-emerald-300"
          }`}
          style={edgeAwareStyle(wallPct)}
        >
          Break-Even Wall: {formatPrice(wall)} ({deltaFormatted})
        </span>
      </div>

      {/* Window price bounds footer */}
      <div className="mt-2 flex items-center justify-between border-t border-white/6 pt-1.5 font-mono text-[10px] tabular-nums text-muted">
        <span>Low {formatPrice(rawMin)}</span>
        <span>High {formatPrice(rawMax)}</span>
      </div>
    </div>
  );
}
