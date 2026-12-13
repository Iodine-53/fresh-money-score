"use client";

import { formatPrice } from "@/lib/format";

interface BreakEvenWallBarProps {
  currentPriceUsd: number | null;
  breakEvenWallUsd: number | null;
  windowMinPriceUsd: number | null;
  windowMaxPriceUsd: number | null;
  buyPriceP05Usd?: number | null;
  buyPriceP95Usd?: number | null;
  typicalHolderPriceUsd?: number | null;
  medianUnderwaterLossPct?: number | null;
  underwaterHoldersPct: number | null;
  lowCoverage: boolean;
}

export function BreakEvenWallBar({
  currentPriceUsd,
  breakEvenWallUsd,
  windowMinPriceUsd,
  windowMaxPriceUsd,
  buyPriceP05Usd = null,
  buyPriceP95Usd = null,
  typicalHolderPriceUsd = null,
  medianUnderwaterLossPct = null,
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
      <div className="mt-4 rounded-2xl border border-white/10 bg-[#0d1117] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-200">
            No resistance wall detected
          </span>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
              isProfitState
                ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                : "border-white/10 bg-[#161b22] text-slate-300"
            }`}
          >
            {isProfitState ? "Holders in profit" : "Thin volume read"}
          </span>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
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

  const hasPercentileScale =
    buyPriceP05Usd !== null &&
    buyPriceP95Usd !== null &&
    Number.isFinite(buyPriceP05Usd) &&
    Number.isFinite(buyPriceP95Usd) &&
    buyPriceP95Usd > buyPriceP05Usd;

  const rawMin = hasPercentileScale
    ? buyPriceP05Usd!
    : Math.min(
        current,
        wall,
        windowMinPriceUsd !== null && Number.isFinite(windowMinPriceUsd) && windowMinPriceUsd > 0
          ? windowMinPriceUsd
          : current,
      );
  const rawMax = hasPercentileScale
    ? buyPriceP95Usd!
    : Math.max(
        current,
        wall,
        windowMaxPriceUsd !== null && Number.isFinite(windowMaxPriceUsd) && windowMaxPriceUsd > 0
          ? windowMaxPriceUsd
          : wall,
      );

  const rawSpan = rawMax - rawMin;
  const pad = hasPercentileScale ? 0 : rawSpan > 0 ? rawSpan * 0.05 : Math.max(current, wall) * 0.05;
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

  const hasTypicalHolder =
    (typicalHolderPriceUsd !== null && Number.isFinite(typicalHolderPriceUsd) && typicalHolderPriceUsd > 0) ||
    (medianUnderwaterLossPct !== null && Number.isFinite(medianUnderwaterLossPct));

  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-white/10 bg-[#0d1117] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-300">
          Price vs. Average Cost
        </span>
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
            isResistance
              ? "border-red-400/30 bg-red-400/10 text-red-300"
              : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
          }`}
        >
          {isResistance ? "Overhead resistance" : "Support · in profit"}
        </span>
      </div>

      {/* Scaled horizontal track with shaded pressure/support zone */}
      <div className="relative mt-4 mb-3 flex h-5 items-center">
        <div className="relative h-2 w-full rounded-full bg-[#161b22] ring-1 ring-white/10">
          {/* Shaded gap between currentPrice and average cost wall */}
          <div
            className={`absolute top-0 bottom-0 rounded-full ${
              isResistance
                ? "bg-gradient-to-r from-amber-500/55 to-red-500/65 ring-1 ring-red-400/30"
                : "bg-emerald-500/45 ring-1 ring-emerald-400/40"
            }`}
            style={{ left: `${gapLeft}%`, width: `${gapWidth}%` }}
          />
        </div>

        {/* Average cost wall marker: vertical dashed line */}
        <div
          aria-label={`Average cost ${formatPrice(wall)} (${deltaFormatted})`}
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

      {/* Marker values: responsive rows that never overflow narrow cards */}
      <div className="space-y-1.5 text-xs">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-white ring-1 ring-white/20" />
            Now
          </span>
          <span className="break-all font-mono font-semibold tabular-nums text-white">
            {formatPrice(current)}
          </span>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <span
            className={`inline-flex items-center gap-1.5 ${
              isResistance ? "text-amber-300" : "text-emerald-300"
            }`}
          >
            <span
              className={`h-3 w-0.5 shrink-0 border-l-2 border-dashed ${
                isResistance ? "border-red-400" : "border-emerald-400"
              }`}
            />
            Average cost
          </span>
          <span
            className={`break-all font-mono font-semibold tabular-nums ${
              isResistance ? "text-amber-300" : "text-emerald-300"
            }`}
          >
            {formatPrice(wall)} ({deltaFormatted})
          </span>
        </div>

        {hasTypicalHolder && (
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <span className="text-slate-400">Typical holder</span>
            <span className="break-all font-mono tabular-nums text-slate-300">
              {typicalHolderPriceUsd !== null && Number.isFinite(typicalHolderPriceUsd)
                ? formatPrice(typicalHolderPriceUsd)
                : ""}
              {typicalHolderPriceUsd !== null &&
              Number.isFinite(typicalHolderPriceUsd) &&
              medianUnderwaterLossPct !== null
                ? " "
                : ""}
              {medianUnderwaterLossPct !== null
                ? `(−${medianUnderwaterLossPct.toFixed(1)}%)`
                : ""}
            </span>
          </div>
        )}
      </div>

      {/* Clipped buy-price percentile bounds footer */}
      <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 font-mono text-xs tabular-nums text-slate-400">
        <span>
          {hasPercentileScale ? "5th pct" : "Low"} {formatPrice(rawMin)}
        </span>
        <span>
          {hasPercentileScale ? "95th pct" : "High"} {formatPrice(rawMax)}
        </span>
      </div>
    </div>
  );
}
