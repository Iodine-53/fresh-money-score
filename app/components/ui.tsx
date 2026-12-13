"use client";

import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import type { Band, Direction } from "@/lib/score";

export const BAND_STYLE: Record<Band, { text: string; bg: string; border: string; dot: string; arc: string }> = {
  strong: { text: "text-fresh", bg: "bg-fresh/10", border: "border-fresh/30", dot: "bg-fresh", arc: "#B8F53B" },
  mixed: { text: "text-amberish", bg: "bg-amberish/10", border: "border-amberish/30", dot: "bg-amberish", arc: "#FFB020" },
  recycled: { text: "text-dangerish", bg: "bg-dangerish/10", border: "border-dangerish/30", dot: "bg-dangerish", arc: "#FF5A5F" },
  unknown: { text: "text-slate-400", bg: "bg-white/5", border: "border-white/10", dot: "bg-slate-400", arc: "#64748B" },
};

export function BandBadge({
  band,
  label,
  neutral = false,
}: {
  band: Band;
  label: string;
  neutral?: boolean;
}) {
  const style = neutral ? BAND_STYLE.unknown : BAND_STYLE[band];
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${style.bg} ${style.border} ${style.text}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {label}
    </span>
  );
}

/** The flow warning, shown when the score was capped by the flow guardrail (net outflow + declining momentum). Same size as the band badge, so the warning is as prominent as the praise. */
export function FadingBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-dangerish/30 bg-dangerish/10 px-3 py-1 text-xs font-semibold text-dangerish">
      <span className="h-1.5 w-1.5 rounded-full bg-dangerish" />
      {label}
    </span>
  );
}

/** Promoted hero pill when buyers are flipping quickly (short median hold + high seller share). */
export function FlippingBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-amberish/30 bg-amberish/10 px-3 py-1 text-xs font-semibold text-amberish">
      <span className="h-1.5 w-1.5 rounded-full bg-amberish" />
      {label}
    </span>
  );
}

/** The net flow pill, shown in the hero badges so the money direction is visible at a glance — not buried in the small grey line. Red when sellers are winning (>=5%), green when buyers are (>=5%), grey when under 5% of turnover or muted by low confidence + single-wallet dominance. */
export function NetFlowPill({
  inflowSharePct,
  muted = false,
}: {
  inflowSharePct: number | null;
  muted?: boolean;
}) {
  if (inflowSharePct === null) return null;
  const pct = Math.abs(inflowSharePct);
  const selling = inflowSharePct <= -5;
  const buying = inflowSharePct >= 5;
  const Icon = selling ? TrendingDown : buying ? TrendingUp : Minus;
  const tone = muted
    ? "border-white/10 bg-white/5 text-slate-400"
    : selling
      ? "border-dangerish/30 bg-dangerish/10 text-dangerish"
      : buying
        ? "border-fresh/30 bg-fresh/10 text-fresh"
        : "border-white/10 bg-white/5 text-slate-400";
  const text = selling
    ? `↓ Net selling ${pct.toFixed(1)}%`
    : buying
      ? `↑ Net buying ${pct.toFixed(1)}%`
      : pct >= 0.5
        ? `Net neutral (${inflowSharePct >= 0 ? "+" : "−"}${pct.toFixed(1)}%)`
        : "Net flow neutral";
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold tabular-nums ${tone}`}
      title={
        muted
          ? "Muted because confidence is low and one wallet dominates fresh buying"
          : "Net inflow in this window — buy volume minus sell volume, as a share of turnover"
      }
    >
      <Icon size={13} />
      {text}
    </span>
  );
}

export function TrendPill({ direction, delta }: { direction: Direction; delta: number }) {
  const up = direction === "up";
  const down = direction === "down";
  const Icon = up ? TrendingUp : down ? TrendingDown : Minus;
  const tone = up ? "text-fresh" : down ? "text-dangerish" : "text-slate-400";
  const text = up ? `↑ share ${delta.toFixed(1)}` : down ? `↓ share ${Math.abs(delta).toFixed(1)}` : "→ share flat";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold tabular-nums ${tone}`}
      title="Fresh share trend — the fresh share of buy volume in the recent half of the window vs the earlier half (not the fresh volume; that is the momentum card)"
    >
      <Icon size={13} strokeWidth={2.4} />
      {text}
    </span>
  );
}

export function MetricBar({
  label,
  value,
  display,
  hint,
  color,
  scaleMax = 100,
}: {
  label: string;
  value: number | null;
  display: string;
  hint: string;
  color: string;
  scaleMax?: number;
}) {
  const pct = value === null ? 0 : Math.max(2, Math.min(100, (Math.abs(value) / scaleMax) * 100));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-slate-200">{label}</span>
        <span className="font-mono text-sm tabular-nums text-white">{display}</span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/8">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
      <p className="mt-2 text-xs leading-relaxed text-slate-400">{hint}</p>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-xl bg-gradient-to-r from-white/5 via-white/10 to-white/5 bg-[length:800px_100%] ${className}`}
    />
  );
}

export function Spinner({ size = 16 }: { size?: number }) {
  return (
    <span
      className="inline-block animate-spin rounded-full border-2 border-current border-t-transparent"
      style={{ width: size, height: size }}
      aria-hidden
    />
  );
}

