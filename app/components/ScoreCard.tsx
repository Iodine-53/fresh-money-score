"use client";

import { useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Info,
  Share2,
  TrendingUp,
  Wallet,
  Zap,
} from "lucide-react";
import type { ScoreResponse } from "./api-types";
import type { Band, Confidence, MomentumLabel } from "@/lib/score";
import { BAND_COPY, FLOW_CAP_SCORE, SINGLE_WALLET_SHARE_PCT, SMART_MONEY_MIN_TOKENS, THIN_CAP_SCORE, flowTension, slippagePctForSell } from "@/lib/score";
import {
  formatEstablishedBadge,
  formatPct,
  formatPrice,
  formatSharePct,
  formatUsdCompact,
  formatWindow,
  isEstablishedToken,
  shortAddress,
} from "@/lib/format";
import { BAND_STYLE, BandBadge, FadingBadge, FlippingBadge, MetricBar, NetFlowPill, TrendPill } from "./ui";
import { BreakEvenWallBar } from "./BreakEvenWallBar";

const CONFIDENCE_STYLE: Record<Confidence, { label: string; className: string }> = {
  high: { label: "High confidence", className: "border-lime-400/30 bg-lime-400/10 text-lime-300" },
  medium: {
    label: "Medium confidence",
    className: "border-amber-400/30 bg-amber-400/10 text-amber-300",
  },
  low: { label: "Low confidence", className: "border-red-400/30 bg-red-400/10 text-red-300" },
};

function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  const style = CONFIDENCE_STYLE[confidence];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${style.className}`}
    >
      {style.label}
    </span>
  );
}

function ScoreRing({
  score,
  band,
  range,
  neutral = false,
}: {
  score: number | null;
  band: Band;
  range: [number, number] | null;
  neutral?: boolean;
}) {
  const size = 184;
  const stroke = 11;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  // The arc follows the midpoint when the score is a range.
  const progressValue = range !== null ? (range[0] + range[1]) / 2 : score;
  const progress =
    progressValue === null ? 0 : Math.max(0, Math.min(100, progressValue)) / 100;

  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.07)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={neutral ? BAND_STYLE.unknown.arc : BAND_STYLE[band].arc}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - progress)}
          style={{ transition: "stroke-dashoffset 900ms cubic-bezier(.2,.7,.2,1)" }}
        />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        {range !== null ? (
          <>
            <span className="text-[30px] font-semibold leading-none tabular-nums tracking-tight">
              {range[0]}–{range[1]}
            </span>
            <span className="mt-1.5 text-[10px] uppercase tracking-[0.24em] text-muted">
              likely range
            </span>
          </>
        ) : (
          <>
            <span className="text-[54px] font-semibold leading-none tabular-nums tracking-tight">
              {score ?? "–"}
            </span>
            <span className="mt-1.5 text-[10px] uppercase tracking-[0.24em] text-muted">
              {score === null ? "too thin" : "of 100"}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

function CopyButton({
  value,
  label,
  icon,
  variant = "ghost",
}: {
  value: string;
  label: string;
  icon?: "copy" | "link";
  variant?: "ghost" | "solid";
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const el = document.createElement("textarea");
      el.value = value;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  const base =
    "inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors";
  const styles =
    variant === "solid"
      ? "bg-fresh text-black hover:bg-[#a6e52a]"
      : "border border-ink-600 bg-ink-800 text-slate-200 hover:border-ink-600 hover:bg-ink-700";

  return (
    <button type="button" onClick={copy} className={`${base} ${styles}`} title={value}>
      {copied ? <Check size={15} /> : icon === "link" ? <ExternalLink size={15} /> : <Copy size={15} />}
      {copied ? "Copied" : label}
    </button>
  );
}

function WhyPanel({ data }: { data: ScoreResponse }) {
  const [open, setOpen] = useState(false);
  const m = data.score.metrics;

  // Deep link: /?why=1 opens the breakdown (used for sharing and screenshots).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("why") === "1") setOpen(true);
  }, []);

  return (
    <div className="mt-7 border-t border-white/8 pt-5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Info size={15} className="text-muted" />
          Why this score?
        </span>
        <span className="flex items-center gap-1.5 text-xs text-muted">
          {open ? "Hide" : "Show the numbers"}
          <ChevronDown
            size={16}
            className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          />
        </span>
      </button>

      {open && (
        <div className="mt-5 animate-fade-up space-y-6">
          <div className="grid gap-5 sm:grid-cols-3">
            <MetricBar
              label="New money"
              value={m.newMoneyPct}
              display={formatSharePct(m.newMoneyPct)}
              hint="Share of buy volume from wallets trading this token for the first time in the last 29 days."
              color="#B8F53B"
            />
            <MetricBar
              label="Recycled / wash activity"
              value={m.recycledPct}
              display={formatSharePct(m.recycledPct)}
              hint="Volume from wallets that both bought and sold the same token — round-trip trading, not new demand."
              color="#FF5A5F"
            />
            <MetricBar
              label="7d holder growth"
              value={m.holderGrowthPct}
              display={formatPct(m.holderGrowthPct)}
              hint={
                m.holderCountStart !== null && m.holderCountEnd !== null
                  ? `${m.holderCountStart.toLocaleString("en-US")} → ${m.holderCountEnd.toLocaleString("en-US")} holders.`
                  : "CoinGecko has no holder history for this token yet."
              }
              color="#60A5FA"
              scaleMax={10}
            />
          </div>

          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-2xl border border-white/8 bg-black/25 p-4 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-muted">Trade window</dt>
              <dd className="mt-0.5 font-mono text-slate-200">
                {formatWindow(m.windowHours)} · {m.trades} trades ≥ {formatUsdCompact(m.minTradeSizeUsd)}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Wallets in window</dt>
              <dd className="mt-0.5 font-mono text-slate-200">
                {m.uniqueBuyers} buyers / {m.uniqueSellers} sellers
              </dd>
            </div>
            <div>
              <dt className="text-muted">Round-trip wallets</dt>
              <dd className="mt-0.5 font-mono text-slate-200">
                {m.roundTripWallets} wallets
              </dd>
            </div>
            <div>
              <dt className="text-muted">First-time buyers</dt>
              <dd className="mt-0.5 font-mono text-slate-200">
                {m.firstTimeBuyers} of {m.uniqueBuyers} buyers
                {m.historyDegraded ? " · history incomplete" : ""}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Net inflow</dt>
              <dd
                className={`mt-0.5 font-mono ${
                  m.netBuyVolumeUsd >= 0 ? "text-lime-400" : "text-red-400"
                }`}
              >
                {m.netBuyVolumeUsd >= 0 ? "+" : "−"}
                {formatUsdCompact(Math.abs(m.netBuyVolumeUsd))}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Top-10 holders</dt>
              <dd className="mt-0.5 font-mono text-slate-200">
                {m.top10ConcentrationPct === null ? "—" : `${m.top10ConcentrationPct.toFixed(1)}% of supply`}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Data confidence</dt>
              <dd className="mt-0.5 font-mono capitalize text-slate-200">{data.score.confidence}</dd>
            </div>
          </dl>

          <p className="text-xs leading-relaxed text-muted">
            Score = 45% new money + 30% cleanliness (100 − recycled) + 25% 7-day holder growth, minus a
            small penalty when the top 10 wallets hold most of the supply. Trend compares the recent
            half of the window with the earlier half. Confidence is {data.score.confidence} —{" "}
            {data.score.metrics.trades} trades from {data.score.metrics.uniqueBuyers} buyers
            {data.score.components.holderGrowth !== null ? ", holder history present" : ", no holder history"}
            {data.score.metrics.historyDegraded ? ", history check incomplete" : ""}
            {data.score.requestedHours !== null &&
            data.score.metrics.trades > 0 &&
            data.score.metrics.windowHours < data.score.requestedHours * 0.9
              ? `, covers ${formatWindow(data.score.metrics.windowHours)} of ${formatWindow(data.score.requestedHours)} selected`
              : ""}
            {data.score.metrics.windowHours < 1 ? ", window under an hour" : ""}
            {data.score.momentum !== null && data.score.momentum.thin
              ? `, thin fresh data (${data.score.momentum.freshBuyers} fresh buyer${data.score.momentum.freshBuyers === 1 ? "" : "s"})`
              : ""}
            {data.score.metrics.topFreshBuyerSharePct !== null &&
            data.score.metrics.topFreshBuyerSharePct >= SINGLE_WALLET_SHARE_PCT
              ? `, one wallet ${formatSharePct(data.score.metrics.topFreshBuyerSharePct)} of fresh buying`
              : ""}
            {data.score.flowCapped ? `, flow capped at ${FLOW_CAP_SCORE}` : ""}
            {data.score.thinCapped ? `, capped at ${THIN_CAP_SCORE}` : ""}
            .
            On medium or low confidence the ring shows a likely range instead of one number — the
            range widens as the trade count falls, widens further when fewer than 15 fresh buyers
            appear or one wallet accounts for {SINGLE_WALLET_SHARE_PCT}%+ of fresh buying (pulling
            the lower bound down toward the excluding-top-buyer score), and stretches down to the
            pessimistic score when the 29-day history check was incomplete. A burst-driven flag
            means over 40% of trades landed in a single minute. Raw inputs:{" "}
            <span className="text-slate-300">CoinGecko Onchain</span> token trades, 29-day wallet
            trade history, holders chart and top holders.
          </p>
        </div>
      )}
    </div>
  );
}

function formatHold(minutes: number): string {
  if (minutes < 1) return "<1 min";
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function PeopleCheckPanel({ data }: { data: ScoreResponse }) {
  const p = data.score.people;
  if (!p) return null;

  // Colour is the verdict at a glance: red means the holders are working
  // against a buyer, green means they are on the buyer's side. When the
  // priced holders cover under half of total buy volume, mute Underwater to
  // neutral grey so a thin slice does not look like a full-window verdict.
  const lowUnderwaterCoverage =
    p.holdersBuyVolumeSharePct !== null && p.holdersBuyVolumeSharePct < 50;
  const underwaterColor =
    p.underwaterHoldersPct === null
      ? "text-slate-100"
      : lowUnderwaterCoverage
        ? "text-slate-300"
        : p.underwaterHoldersPct >= 50
          ? "text-red-400"
          : p.underwaterHoldersPct >= 25
            ? "text-amber-400"
            : "text-lime-400";
  const holdColor =
    p.medianHoldMinutes === null
      ? "text-slate-100"
      : p.medianHoldMinutes < 15
        ? "text-red-400"
        : p.medianHoldMinutes < 60
          ? "text-amber-400"
          : "text-lime-400";
  const genesisColor =
    p.genesisStillHoldingPct === null
      ? "text-slate-100"
      : p.genesisStillHoldingPct >= 70
        ? "text-lime-400"
        : p.genesisStillHoldingPct >= 40
          ? "text-amber-400"
          : "text-red-400";

  return (
    <div className="mt-7 border-t border-white/8 pt-5">
      <p className="flex items-center gap-2 text-base font-bold text-slate-100">
        <Info size={17} className="text-muted" />
        People Check
      </p>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        Not the price — the people holding it. All three read the same trade window as the score.
      </p>

      <div className="mt-5 grid gap-5 sm:grid-cols-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-slate-300">Underwater</p>
          {p.underwaterHoldersPct === null ? (
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Not enough data to tell who is underwater yet.
            </p>
          ) : (
            <>
              <p className={`mt-2 text-2xl font-bold leading-tight ${underwaterColor}`}>
                {formatSharePct(p.underwaterHoldersPct)} of holders underwater
              </p>
              <BreakEvenWallBar
                currentPriceUsd={data.token.priceUsd}
                breakEvenWallUsd={p.breakEvenWallUsd}
                windowMinPriceUsd={p.windowMinPriceUsd}
                windowMaxPriceUsd={p.windowMaxPriceUsd}
                underwaterHoldersPct={p.underwaterHoldersPct}
                lowCoverage={lowUnderwaterCoverage}
              />
              <p className="mt-2 text-xs font-medium text-slate-300">
                Only counts wallets that bought inside this {formatWindow(data.score.metrics.windowHours)} window.
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                {p.breakEvenWallUsd !== null
                  ? `Break-even wall ${formatPrice(p.breakEvenWallUsd)} — the price this token must reach for them to sell without a loss.`
                  : "No break-even wall to show."}{" "}
                {p.medianUnderwaterLossPct !== null && (
                  <>
                    The typical underwater holder is down{" "}
                    {p.medianUnderwaterLossPct.toFixed(1)}%.{" "}
                  </>
                )}
                Of {p.holdersCount} holder{p.holdersCount === 1 ? "" : "s"} we can price
                {p.underwaterVolumePct !== null ? ` · ${formatSharePct(p.underwaterVolumePct)} of their buy volume` : ""}.
                {p.holdersBuyVolumeSharePct !== null && (
                  <>
                    {" "}
                    That read covers {formatSharePct(p.holdersBuyVolumeSharePct)} of all buy
                    volume
                    {p.holdersBuyVolumeSharePct < 10
                      ? " — a thin slice: most buying in this window came from wallets that also sold."
                      : p.holdersBuyVolumeSharePct < 50
                        ? " — under half of buy volume (headline muted because most buying came from wallets that also sold)."
                        : "."}
                  </>
                )}
                {p.holdersCount < 30 && (
                  <>
                    {" "}
                    Only {p.holdersCount} holder{p.holdersCount === 1 ? "" : "s"} priced in this
                    window — a small sample, so this % is noisy.
                  </>
                )}
              </p>
            </>
          )}
        </div>

        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-slate-300">Musical chairs</p>
          {p.medianHoldMinutes === null ? (
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Too few wallets sold to measure holding time.
            </p>
          ) : (
            <>
              <p className={`mt-2 text-2xl font-bold leading-tight ${holdColor}`}>
                Median hold {formatHold(p.medianHoldMinutes)}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                {p.sellersPct !== null ? `${formatSharePct(p.sellersPct)} of buyers already sold after buying. ` : ""}
                Short holds mean flippers, not holders.
              </p>
            </>
          )}
        </div>

        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-slate-300">
            {p.genesisIsLaunchHour ? "Genesis buyers" : "Early-window buyers"}
          </p>
          {p.genesisBuyers === 0 ? (
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              {p.genesisWindowMinutes === 60
                ? "No buyers in the first hour we can see."
                : `No buyers in the first ${p.genesisWindowMinutes} min we can see.`}
            </p>
          ) : (
            <>
              <p className={`mt-2 text-2xl font-bold leading-tight ${genesisColor}`}>
                {p.genesisBuyers}{" "}
                {p.genesisWindowMinutes === 60
                  ? "first-hour"
                  : `first-${p.genesisWindowMinutes}m`}{" "}
                buyer{p.genesisBuyers === 1 ? "" : "s"}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                {p.genesisStillHoldingPct !== null
                  ? `${formatSharePct(p.genesisStillHoldingPct)} still holding · ${formatUsdCompact(p.genesisBuyVolumeUsd)} bought in that ${p.genesisWindowMinutes === 60 ? "hour" : "span"}. `
                  : ""}
                {p.genesisIsLaunchHour
                  ? "Launch hour."
                  : `First ${p.genesisWindowMinutes === 60 ? "hour" : `${p.genesisWindowMinutes} min`} of this ${formatWindow(data.score.metrics.windowHours)} view.`}
              </p>
            </>
          )}
        </div>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-muted">
        “Holders” here means wallets that bought more than they sold inside the window. A wallet
        that bought before the window is invisible to this read.
      </p>
    </div>
  );
}

const MOMENTUM_COPY: Record<MomentumLabel, { label: string; badge: string; color: string }> = {
  accelerating: {
    label: "Accelerating",
    badge: "bg-lime-400/15 text-lime-400",
    color: "text-lime-400",
  },
  steady: {
    label: "Steady",
    badge: "bg-amber-400/15 text-amber-400",
    color: "text-amber-400",
  },
  declining: {
    label: "Declining",
    badge: "bg-red-400/15 text-red-400",
    color: "text-red-400",
  },
};

function MomentumPanel({ data }: { data: ScoreResponse }) {
  const m = data.score.momentum;
  if (!m) return null;

  const effectiveLabel = m.effectiveLabel;
  const effectiveChangePct = m.effectiveChangePct;
  const copy = effectiveLabel ? MOMENTUM_COPY[effectiveLabel] : null;
  const max = Math.max(...m.bucketsUsd, 1);
  const lastBuyers = m.bucketsBuyers[3];
  const singleWalletDominated =
    m.topFreshBuyerSharePct !== null && m.topFreshBuyerSharePct >= SINGLE_WALLET_SHARE_PCT;

  return (
    <div className="mt-7 border-t border-white/8 pt-5">
      <p className="flex items-center gap-2 text-base font-bold text-slate-100">
        <TrendingUp size={17} className="text-muted" />
        Fresh Volume Momentum
      </p>
      <div className="mt-3 flex flex-wrap items-baseline gap-3">
        {m.headlineSource === "suppressed" || !copy ? (
          // A bold green/red percentage on fewer than 15 fresh buyers (or when
          // removing a 50%+ single wallet leaves fewer than 15) is noise
          // presented as a verdict. Hide the headline and say why; the bars
          // remain as the raw data.
          <p className="text-2xl font-bold leading-tight text-slate-400">Not enough data</p>
        ) : (
          <>
            <p className={`text-2xl font-bold leading-tight ${copy.color}`}>
              {effectiveChangePct === null
                ? "From zero"
                : `${(Math.round(effectiveChangePct) || 0) >= 0 ? "+" : ""}${Math.round(effectiveChangePct) || 0}%`}
            </p>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${copy.badge}`}>
              {copy.label}
            </span>
          </>
        )}
      </div>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        Change in fresh-buy volume across the window, from the median trend through all four
        slices. The score&apos;s trend is the fresh share of volume; this is the fresh volume in
        dollars — the share can hold while the dollars fall.{" "}
        {lastBuyers} new buyer{lastBuyers === 1 ? "" : "s"} in the latest slice.
        {m.thin ? (
          <>
            {" "}
            Thin read — only {m.freshBuyers} fresh buyer
            {m.freshBuyers === 1 ? "" : "s"} in this window, so one wallet can move the bars.
            {singleWalletDominated && m.topFreshBuyerSharePct !== null
              ? ` One wallet accounts for ${formatSharePct(m.topFreshBuyerSharePct)} of the fresh volume shown in these bars.`
              : ""}
          </>
        ) : (
          m.headlineSource === "suppressed" &&
          singleWalletDominated &&
          m.topFreshBuyerSharePct !== null && (
            <>
              {" "}
              One wallet accounts for {formatSharePct(m.topFreshBuyerSharePct)} of fresh buying,
              leaving only {m.exTopFreshBuyers ?? 0} remaining fresh buyer
              {(m.exTopFreshBuyers ?? 0) === 1 ? "" : "s"} — too thin without that wallet to call
              a trend.
            </>
          )
        )}
      </p>
      {m.headlineSource === "exTop" &&
        m.topFreshBuyerSharePct !== null &&
        m.exTopFreshBuyers !== null && (
          <p className="mt-2 text-xs leading-relaxed text-amber-300">
            Headline excludes top buyer ({formatSharePct(m.topFreshBuyerSharePct)} of fresh volume
            across the bars) · {m.exTopFreshBuyers} remaining fresh buyer
            {m.exTopFreshBuyers === 1 ? "" : "s"}.
          </p>
        )}
      <div className="mt-4 flex h-28 items-end gap-2">
        {m.bucketsUsd.map((v, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
            <span className="text-[10px] font-semibold tabular-nums text-slate-300">
              {formatUsdCompact(v)}
            </span>
            <div
              className={`w-full rounded-t-md ${i === 3 ? "bg-fresh" : "bg-fresh/40"}`}
              style={{ height: `${Math.max(4, (v / max) * 64)}px` }}
            />
            <span className="text-[10px] text-muted">{i === 3 ? "Latest" : `Slice ${i + 1}`}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        Fresh buy volume from first-time wallets, split into 4 equal slices of the window. Only
        shown when the window has enough trades to read a shape.
      </p>
    </div>
  );
}

function SmartMoneyPanel({ data }: { data: ScoreResponse }) {
  const s = data.score.smartMoney;
  if (!s) return null;

  const color =
    s.label === "accumulating"
      ? "text-lime-400"
      : s.label === "exiting"
        ? "text-red-400"
        : "text-amber-400";
  const verb =
    s.label === "accumulating" ? "accumulating" : s.label === "exiting" ? "exiting" : "about even";
  const netText =
    s.smartNetUsd === 0
      ? "net $0"
      : `net ${s.smartNetUsd >= 0 ? "+" : "−"}${formatUsdCompact(Math.abs(s.smartNetUsd))}`;
  // The other wallets' net: when the experienced wallets and everyone else
  // point opposite ways, that split is the story — say it plainly.
  const othersNetUsd = data.score.metrics.netBuyVolumeUsd - s.smartNetUsd;
  const split =
    s.smartNetUsd !== 0 && othersNetUsd !== 0 && Math.sign(othersNetUsd) !== Math.sign(s.smartNetUsd)
      ? `Overall net inflow is ${data.score.metrics.netBuyVolumeUsd === 0 ? "$0" : `${data.score.metrics.netBuyVolumeUsd >= 0 ? "+" : "−"}${formatUsdCompact(Math.abs(data.score.metrics.netBuyVolumeUsd))}`}, so the other wallets were net ${
          othersNetUsd > 0 ? "buying" : "selling"
        } ${formatUsdCompact(Math.abs(othersNetUsd))} in the same window.`
      : null;

  const isNetSelling = data.score.metrics.netBuyVolumeUsd < 0;
  const isNetBuying = data.score.metrics.netBuyVolumeUsd > 0;
  const freshVolDeclining = data.score.momentum?.effectiveLabel === "declining";
  const freshVolAccelerating = data.score.momentum?.effectiveLabel === "accelerating";
  const freshShareFading = data.score.trend.direction === "down";
  const isLowOrThin =
    data.score.confidence === "low" ||
    (data.score.momentum !== null && data.score.momentum.headlineSource === "suppressed");

  const trendRead =
    s.smartBuyers === 0
      ? null
      : s.smartNetUsd > 0
        ? isNetSelling && freshVolDeclining
          ? `Experienced wallets are net buying (+${formatUsdCompact(s.smartNetUsd)}) against net selling and fading fresh buying.`
          : isNetSelling
            ? `Experienced wallets are net buying (+${formatUsdCompact(s.smartNetUsd)}) against overall net selling.`
            : freshVolDeclining
              ? `Experienced wallets are net buying (+${formatUsdCompact(s.smartNetUsd)}) against fading fresh buying.`
              : freshShareFading
                ? `Experienced wallets are net buying (+${formatUsdCompact(s.smartNetUsd)}) even as fresh buyer share slips.`
                : isLowOrThin
                  ? `Experienced wallets are net buying (+${formatUsdCompact(s.smartNetUsd)}), though the broader window read is thin.`
                  : freshVolAccelerating && isNetBuying
                    ? `Experienced wallets are net buying (+${formatUsdCompact(s.smartNetUsd)}) alongside accelerating fresh demand.`
                    : isNetBuying
                      ? `Experienced wallets are net buying (+${formatUsdCompact(s.smartNetUsd)}) alongside overall net buying.`
                      : `Experienced wallets are net buying (+${formatUsdCompact(s.smartNetUsd)}) in a neutral broader flow.`
        : s.smartNetUsd < 0
          ? isNetBuying
            ? `Experienced wallets are net selling (−${formatUsdCompact(Math.abs(s.smartNetUsd))}) into overall net buying.`
            : `Experienced wallets are net selling (−${formatUsdCompact(Math.abs(s.smartNetUsd))}) alongside overall net selling.`
          : "Experienced wallets are flat (net $0) relative to the token's trend.";

  return (
    <div className="mt-7 border-t border-white/8 pt-5">
      <p className="flex items-center gap-2 text-base font-bold text-slate-100">
        <Wallet size={17} className="text-muted" />
        Smart money
      </p>
      <p className={`mt-2 text-2xl font-bold leading-tight ${color}`}>
        {s.smartBuyers} of {s.checkedBuyers} top buyers are experienced
      </p>
      {trendRead && (
        <p className="mt-1.5 text-sm font-medium leading-relaxed text-slate-200">{trendRead}</p>
      )}
      <p className="mt-1 text-sm leading-relaxed text-muted">
        {s.smartBuyers > 0 ? (
          <>
            They put in {formatUsdCompact(s.smartBuyVolumeUsd)}
            {s.smartBuySharePct !== null
              ? ` (${formatSharePct(s.smartBuySharePct)} of all buying)`
              : ""}{" "}
            and are {netText} — {verb}.
          </>
        ) : (
          "No checked experienced wallets held without round-tripping in this window."
        )}
        {s.experiencedFlippers > 0
          ? ` ${s.experiencedFlippers} experienced wallet${s.experiencedFlippers === 1 ? "" : "s"} round-tripped in this window (excluded from accumulation).`
          : ""}
        {s.activityDegraded ? " History check was incomplete for some wallets." : ""}
      </p>
      {split !== null && s.smartBuyers > 0 && (
        <p className="mt-1 text-sm leading-relaxed text-muted">{split}</p>
      )}
      <p className="mt-3 text-sm leading-relaxed text-muted">
        “Experienced” means the wallet traded at least {SMART_MONEY_MIN_TOKENS} different tokens in
        the 29 days before this window (from its most recent 100 trades) and did not round-trip
        inside this window. Only up to the top 20 buyers by volume are checked — each check is an
        API call, so the long tail stays unchecked.
      </p>
    </div>
  );
}

export function ScoreCard({ data, origin }: { data: ScoreResponse; origin: string }) {
  const { token, score } = data;
  const band = BAND_COPY[score.band];
  const slip = slippagePctForSell(token.liquidityUsd);
  const inflowSharePct =
    score.metrics.totalVolumeUsd > 0
      ? (score.metrics.netBuyVolumeUsd / score.metrics.totalVolumeUsd) * 100
      : null;
  const flippingFast =
    score.people !== null &&
    score.people.medianHoldMinutes !== null &&
    score.people.medianHoldMinutes < 15 &&
    (score.people.sellersPct ?? 0) >= 30;
  const muteNetFlowPill =
    score.confidence === "low" &&
    score.metrics.topFreshBuyerSharePct !== null &&
    score.metrics.topFreshBuyerSharePct >= SINGLE_WALLET_SHARE_PCT;
  const tension = flowTension(
    score.band,
    score.trend.direction,
    score.momentum?.effectiveLabel ?? null,
    inflowSharePct,
    flippingFast,
  );
  const shareUrl = `${origin}/?token=${token.address}`;
  const blinkUrl = `${origin}/api/actions/fresh-money?token=${token.address}`;
  const change = token.change24hPct ?? null;
  const referenceMs = Date.parse(data.computedAt) || Date.now();
  const establishedBadge = formatEstablishedBadge(token.oldestPoolCreatedAt, referenceMs);
  const established = isEstablishedToken(token.oldestPoolCreatedAt, referenceMs);
  const rawBandLabel = score.bandLabel ?? band.label;
  const establishedExistingHolders =
    established && score.band === "recycled" && rawBandLabel === "Mostly recycled";
  const displayBandLabel = establishedExistingHolders
    ? "Mostly existing holders"
    : rawBandLabel;

  return (
    <article className="overflow-hidden rounded-3xl border border-ink-700 bg-ink-850/80 shadow-card backdrop-blur">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/5 p-6 sm:p-7">
        <div className="flex items-center gap-3">
          {token.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={token.imageUrl}
              alt=""
              width={44}
              height={44}
              className="h-11 w-11 rounded-full border border-white/10 bg-ink-800 object-cover"
            />
          ) : (
            <div className="grid h-11 w-11 place-items-center rounded-full border border-white/10 bg-ink-800 text-sm font-bold">
              {token.symbol.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold leading-tight">{token.symbol}</h2>
              <span className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[10px] uppercase text-muted">
                Solana
              </span>
              {establishedBadge && (
                <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                  {establishedBadge}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted">
              {token.name} · {shortAddress(token.address, 4)}
            </p>
          </div>
        </div>

        <div className="text-right">
          <p className="font-mono text-base tabular-nums text-white">{formatPrice(token.priceUsd)}</p>
          <p
            className={`text-xs font-semibold tabular-nums ${
              change === null ? "text-muted" : change >= 0 ? "text-fresh" : "text-dangerish"
            }`}
          >
            {change === null ? "24h —" : `${formatPct(change)} 24h`}
          </p>
        </div>
      </div>

      <div className="p-6 sm:p-7">
        <div className="flex flex-col items-start gap-7 sm:flex-row sm:items-center sm:gap-8">
          <ScoreRing
            score={score.score}
            band={score.band}
            range={score.confidence !== "high" ? score.scoreRange : null}
            neutral={establishedExistingHolders}
          />

          <div className="min-w-0 flex-1">
            <p className="text-[10px] uppercase tracking-[0.26em] text-muted">Fresh Money Score</p>

            <div className="mt-2 flex flex-wrap items-center gap-2.5">
              <BandBadge
                band={score.band}
                label={displayBandLabel}
                neutral={establishedExistingHolders}
              />
              {score.flowCapped && <FadingBadge label="Fading" />}
              {flippingFast && score.people !== null && score.people.medianHoldMinutes !== null && (
                <FlippingBadge label={`Flipping fast · ${formatHold(score.people.medianHoldMinutes)}`} />
              )}
              <NetFlowPill inflowSharePct={inflowSharePct} muted={muteNetFlowPill} />
              <TrendPill direction={score.trend.direction} delta={score.trend.delta} />
              <ConfidenceBadge confidence={score.confidence} />
            </div>

            {score.score === null &&
              score.scoreRange !== null &&
              score.metrics.firstTimeBuyers < 8 && (
                <p className="mt-3 text-xs font-semibold leading-relaxed text-amber-400">
                  Almost no new wallets ({score.metrics.firstTimeBuyers} fresh buyer
                  {score.metrics.firstTimeBuyers === 1 ? "" : "s"} of{" "}
                  {score.metrics.uniqueBuyers}).
                </p>
              )}

            <p className="mt-4 text-[15px] leading-relaxed text-slate-200">{score.story}</p>
            {establishedExistingHolders && (
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                Established token: most volume comes from existing holders, which is normal. Low
                new-wallet share isn&apos;t a warning here.
              </p>
            )}
            {score.flowCapped ? (
              <p className="mt-2 text-xs font-semibold leading-relaxed text-amber-400">
                Capped at {FLOW_CAP_SCORE} — net outflow
                {inflowSharePct !== null ? ` ${Math.abs(inflowSharePct).toFixed(1)}% of turnover` : ""}
                {score.momentum !== null &&
                score.momentum.effectiveChangePct !== null &&
                score.momentum.effectiveLabel === "declining"
                  ? ` and fresh volume declining ${Math.abs(score.momentum.effectiveChangePct)}%`
                  : ""}
                .
              </p>
            ) : score.thinCapped && score.thinCapReason ? (
              <p className="mt-2 text-xs font-semibold leading-relaxed text-amber-400">
                Capped at {THIN_CAP_SCORE} — {score.thinCapReason}, so this window cannot earn Strong.
              </p>
            ) : (
              tension !== null && (
                <p className="mt-2 text-xs font-semibold leading-relaxed text-amber-400">
                  {tension}
                </p>
              )
            )}
            <p className="mt-2 text-xs leading-relaxed text-muted">{score.trend.label}.</p>
            <p className="mt-1 text-xs leading-relaxed">
              <span className="text-muted">Net inflow in this window: </span>
              <span
                className={`font-semibold tabular-nums ${
                  muteNetFlowPill || (inflowSharePct !== null && Math.abs(inflowSharePct) < 5)
                    ? "text-slate-300"
                    : score.metrics.netBuyVolumeUsd >= 0
                      ? "text-lime-400"
                      : "text-red-400"
                }`}
              >
                {score.metrics.netBuyVolumeUsd >= 0 ? "+" : "−"}
                {formatUsdCompact(Math.abs(score.metrics.netBuyVolumeUsd))}
              </span>
              <span className="text-muted">
                {" "}
                — buy volume minus sell volume
                {inflowSharePct !== null
                  ? `, ${Math.abs(inflowSharePct).toFixed(1)}% of turnover${
                      Math.abs(inflowSharePct) < 5 ? ", basically neutral" : ""
                    }.`
                  : ". Positive means more money entered than left."}
              </span>
            </p>
            {score.context !== null && (
              <p className="mt-1 text-xs leading-relaxed">
                <span className="text-muted">{score.context.range} context: </span>
                <span
                  className={`font-semibold tabular-nums ${
                    score.context.netBuyVolumeUsd >= 0 ? "text-lime-400" : "text-red-400"
                  }`}
                >
                  {score.context.netBuyVolumeUsd >= 0 ? "+" : "−"}
                  {formatUsdCompact(Math.abs(score.context.netBuyVolumeUsd))}
                </span>
                <span className="text-muted">
                  {" "}
                  net {score.context.netBuyVolumeUsd >= 0 ? "buying" : "selling"}
                  {score.context.inflowSharePct !== null
                    ? `, ${Math.abs(score.context.inflowSharePct).toFixed(1)}% of turnover`
                    : ""}
                  {score.context.netBuyVolumeUsd !== 0 &&
                  score.metrics.netBuyVolumeUsd !== 0 &&
                  Math.sign(score.context.netBuyVolumeUsd) !==
                    Math.sign(score.metrics.netBuyVolumeUsd)
                    ? " — the wider window, so this short-window flow diverges from the larger trend."
                    : score.context.netBuyVolumeUsd !== 0 && score.metrics.netBuyVolumeUsd !== 0
                      ? ` — confirms the wider window's net ${score.context.netBuyVolumeUsd >= 0 ? "buying" : "selling"}.`
                      : " — the wider window for context."}
                </span>
              </p>
            )}
            {score.people !== null &&
              score.people.medianHoldMinutes !== null &&
              score.people.medianHoldMinutes < 15 &&
              (score.people.sellersPct ?? 0) >= 30 && (
                <p className="mt-1 text-xs leading-relaxed">
                  <span className="font-semibold text-amber-400">Flipping fast: </span>
                  <span className="text-muted">
                    median hold {formatHold(score.people.medianHoldMinutes)}, and{" "}
                    {formatSharePct(score.people.sellersPct ?? 0)} of buyers already sold.
                  </span>
                </p>
              )}
            {score.metrics.burstDriven && (
              <p className="mt-1 text-xs leading-relaxed">
                <span className="font-semibold text-amber-400">Burst-driven: </span>
                <span className="text-muted">
                  {formatSharePct(score.metrics.burstSharePct)} of trades landed in a single
                  minute, so this score leans on a short burst — read it with care.
                </span>
              </p>
            )}
            {score.metrics.topFreshBuyerSharePct !== null &&
              score.metrics.topFreshBuyerSharePct >= SINGLE_WALLET_SHARE_PCT &&
              (score.metrics.newMoneyPct >= 10 || Math.abs(score.trend.delta) >= 5) && (
                <p className="mt-1 text-xs leading-relaxed">
                  <span className="font-semibold text-amber-400">Single-wallet driven: </span>
                  <span className="text-muted">
                    one wallet is {formatSharePct(score.metrics.topFreshBuyerSharePct)} of the
                    fresh buying in this window, so the fresh read leans on it — read it with
                    care.
                  </span>
                </p>
              )}
            {change !== null &&
              change >= 50 &&
              (score.momentum?.effectiveLabel === "declining" ||
                score.metrics.netBuyVolumeUsd < 0 ||
                (score.people?.underwaterHoldersPct ?? 0) >= 50) && (
                <p className="mt-1 text-xs leading-relaxed">
                  <span className="font-semibold text-amber-400">Cooling off 24h run: </span>
                  <span className="text-muted">
                    still up {formatPct(change)} over 24h, while recent window flow is{" "}
                    {score.metrics.netBuyVolumeUsd < 0 ? "net selling" : "losing fresh momentum"} —
                    the score reads current wallet flow, not 24h price gains.
                  </span>
                </p>
              )}
            {slip !== null && token.liquidityUsd !== null && (
              <p className="mt-1 text-xs leading-relaxed">
                <span className="text-muted">
                  Liquidity {formatUsdCompact(token.liquidityUsd)} · a $1,000 sell moves the
                  price ~
                </span>
                <span
                  className={`font-semibold tabular-nums ${
                    slip < 1 ? "text-lime-400" : slip <= 5 ? "text-amber-400" : "text-red-400"
                  }`}
                >
                  {slip < 0.01 ? "<0.01" : slip < 0.1 ? slip.toFixed(2) : slip.toFixed(1)}%
                </span>
                <span className="text-muted"> (rough estimate).</span>
              </p>
            )}
            {score.requestedHours !== null &&
              score.metrics.trades > 0 &&
              score.metrics.windowHours < score.requestedHours * 0.9 && (
                <p className="mt-1 text-xs leading-relaxed">
                  <span className="text-muted">Covers </span>
                  <span className="font-semibold text-amber-400 tabular-nums">
                    {formatWindow(score.metrics.windowHours)} of{" "}
                    {formatWindow(score.requestedHours)} selected
                  </span>
                  <span className="text-muted">
                    {score.metrics.trades >= 1000
                      ? " — limited to the most recent 1,000 trades."
                      : " — not enough trades to fill the window."}
                  </span>
                </p>
              )}
          </div>
        </div>

        <WhyPanel data={data} />

        <PeopleCheckPanel data={data} />

        <MomentumPanel data={data} />

        <SmartMoneyPanel data={data} />

        <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-white/8 pt-5">
          <CopyButton value={shareUrl} label="Share" icon="copy" variant="solid" />
          <CopyButton value={blinkUrl} label="Copy Blink URL" icon="link" />
          <a
            href={blinkUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-xl border border-ink-600 bg-ink-800 px-3.5 py-2 text-sm font-semibold text-slate-200 transition-colors hover:bg-ink-700"
          >
            <Zap size={15} className="text-fresh" />
            Open Blink
          </a>
          <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-muted">
            <Share2 size={12} />
            Blink-ready: paste this card into X or Phantom
          </span>
        </div>
      </div>
    </article>
  );
}
