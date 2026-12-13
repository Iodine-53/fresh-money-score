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
import {
  BAND_COPY,
  FLOW_CAP_SCORE,
  SINGLE_WALLET_SHARE_PCT,
  SMART_MONEY_MIN_TOKENS,
  THIN_CAP_SCORE,
  flowTension,
  slippagePctForSell,
} from "@/lib/score";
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
import {
  BAND_STYLE,
  BandBadge,
  FadingBadge,
  FlippingBadge,
  MetricBar,
  NetFlowPill,
  TrendPill,
} from "./ui";
import { BreakEvenWallBar } from "./BreakEvenWallBar";
import { MomentumCandlestickChart } from "./MomentumCandlestickChart";

const CONFIDENCE_STYLE: Record<Confidence, { label: string; className: string }> = {
  high: { label: "High confidence", className: "border-fresh/30 bg-fresh/10 text-fresh" },
  medium: {
    label: "Medium confidence",
    className: "border-amberish/30 bg-amberish/10 text-amberish",
  },
  low: { label: "Low confidence", className: "border-dangerish/30 bg-dangerish/10 text-dangerish" },
};

function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  const style = CONFIDENCE_STYLE[confidence];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${style.className}`}
    >
      {style.label}
    </span>
  );
}

function CautionBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-amberish/30 bg-amberish/10 px-3 py-1 text-xs font-semibold text-amberish">
      <span className="h-1.5 w-1.5 rounded-full bg-amberish" />
      {label}
    </span>
  );
}

function ScoreRing({
  score,
  band,
  range,
  neutral = false,
  muted = false,
}: {
  score: number | null;
  band: Band;
  range: [number, number] | null;
  neutral?: boolean;
  muted?: boolean;
}) {
  const size = muted ? 132 : 184;
  const stroke = muted ? 8 : 11;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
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
          stroke={neutral || muted ? BAND_STYLE.unknown.arc : BAND_STYLE[band].arc}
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
            <span
              className={`${
                muted ? "text-sm text-slate-300" : "text-2xl text-white"
              } font-semibold leading-none tabular-nums tracking-tight`}
            >
              {range[0]}–{range[1]}
            </span>
            <span className="mt-1.5 text-xs uppercase tracking-widest text-slate-400">
              likely range
            </span>
          </>
        ) : (
          <>
            <span
              className={`${
                muted ? "text-sm text-slate-300" : "text-2xl text-white"
              } font-semibold leading-none tabular-nums tracking-tight`}
            >
              {score ?? "–"}
            </span>
            <span className="mt-1.5 text-xs uppercase tracking-widest text-slate-400">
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

type TopRiskKey = "fading" | "burst" | "singleWallet" | "flipping" | "netSelling" | "shareDown" | null;

function WhyPanel({
  data,
  inflowSharePct,
  muteNetFlowPill,
  flippingFast,
  singleWalletDriven,
  establishedExistingHolders,
  topRiskKey,
  slip,
}: {
  data: ScoreResponse;
  inflowSharePct: number | null;
  muteNetFlowPill: boolean;
  flippingFast: boolean;
  singleWalletDriven: boolean;
  establishedExistingHolders: boolean;
  topRiskKey: TopRiskKey;
  slip: number | null;
}) {
  const [open, setOpen] = useState(false);
  const m = data.score.metrics;
  const { score, token } = data;

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("why") === "1") setOpen(true);
  }, []);

  const newMoneyColor =
    m.newMoneyPct >= 40
      ? "#B8F53B"
      : m.newMoneyPct >= 20
        ? "#FFB020"
        : establishedExistingHolders
          ? "#94A3B8"
          : "#FF5A5F";
  const recycledColor =
    m.recycledPct >= 40 ? "#FF5A5F" : m.recycledPct >= 20 ? "#FFB020" : "#94A3B8";
  const holderGrowthColor =
    m.holderGrowthPct === null || m.holderGrowthPct === 0
      ? "#94A3B8"
      : m.holderGrowthPct > 0
        ? "#B8F53B"
        : "#FF5A5F";

  const netInflowTone =
    muteNetFlowPill ||
    m.netBuyVolumeUsd === 0 ||
    (inflowSharePct !== null && Math.abs(inflowSharePct) < 5)
      ? "text-slate-300"
      : m.netBuyVolumeUsd > 0
        ? "text-fresh"
        : "text-dangerish";

  const partialCoverage =
    score.requestedHours !== null &&
    m.trades > 0 &&
    m.windowHours < score.requestedHours * 0.9;

  return (
    <div className="border-t border-white/8 pt-6">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Info size={15} className="text-slate-400" />
          Why this score?
        </span>
        <span className="flex items-center gap-1.5 text-xs text-slate-300">
          {open ? "Hide" : "Show the numbers"}
          <ChevronDown
            size={16}
            className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          />
        </span>
      </button>

      {open && (
        <div className="mt-4 animate-fade-up space-y-6">
          {/* Secondary signal pills moved from the hero */}
          <div className="flex flex-wrap items-center gap-2">
            {topRiskKey !== "netSelling" && (
              <NetFlowPill inflowSharePct={inflowSharePct} muted={muteNetFlowPill} />
            )}
            {topRiskKey !== "shareDown" && (
              <TrendPill direction={score.trend.direction} delta={score.trend.delta} />
            )}
            {score.flowCapped && topRiskKey !== "fading" && <FadingBadge label="Fading" />}
            {flippingFast &&
              topRiskKey !== "flipping" &&
              score.people !== null &&
              score.people.medianHoldMinutes !== null && (
                <FlippingBadge
                  label={`Flipping fast · ${formatHold(score.people.medianHoldMinutes)}`}
                />
              )}
            {m.burstDriven && topRiskKey !== "burst" && (
              <CautionBadge label={`Burst-driven · ${formatSharePct(m.burstSharePct)}`} />
            )}
            {singleWalletDriven &&
              topRiskKey !== "singleWallet" &&
              m.topFreshBuyerSharePct !== null && (
                <CautionBadge label={`Single-wallet · ${formatSharePct(m.topFreshBuyerSharePct)}`} />
              )}
            {partialCoverage && score.requestedHours !== null && (
              <span className="inline-flex items-center rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-slate-300">
                Partial window ({formatWindow(m.windowHours)} / {formatWindow(score.requestedHours)})
              </span>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <MetricBar
              label="New money"
              value={m.newMoneyPct}
              display={formatSharePct(m.newMoneyPct)}
              hint="Share of buy volume from wallets trading this token for the first time in the last 29 days."
              color={newMoneyColor}
            />
            <MetricBar
              label="Recycled / wash activity"
              value={m.recycledPct}
              display={formatSharePct(m.recycledPct)}
              hint="Volume from wallets that both bought and sold the same token — round-trip trading, not new demand."
              color={recycledColor}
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
              color={holderGrowthColor}
              scaleMax={10}
            />
          </div>

          <dl className="grid grid-cols-2 gap-4 rounded-2xl border border-white/8 bg-black/25 p-4 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-slate-400">Trade window</dt>
              <dd className="mt-1 font-mono text-slate-200">
                {formatWindow(m.windowHours)} · {m.trades} trades ≥ {formatUsdCompact(m.minTradeSizeUsd)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Wallets in window</dt>
              <dd className="mt-1 font-mono text-slate-200">
                {m.uniqueBuyers} buyers / {m.uniqueSellers} sellers
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Round-trip wallets</dt>
              <dd className="mt-1 font-mono text-slate-200">
                {m.roundTripWallets} wallets
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">First-time buyers</dt>
              <dd className="mt-1 font-mono text-slate-200">
                {m.firstTimeBuyers} of {m.uniqueBuyers} buyers
                {m.historyDegraded ? " · history incomplete" : ""}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Net inflow</dt>
              <dd className={`mt-1 font-mono ${netInflowTone}`}>
                {m.netBuyVolumeUsd >= 0 ? "+" : "−"}
                {formatUsdCompact(Math.abs(m.netBuyVolumeUsd))}
                {inflowSharePct !== null ? ` (${Math.abs(inflowSharePct).toFixed(1)}%)` : ""}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Fresh share trend</dt>
              <dd className="mt-1 font-mono text-slate-200">
                {score.trend.direction === "up"
                  ? `+${Math.abs(score.trend.delta).toFixed(1)} pts`
                  : score.trend.direction === "down"
                    ? `−${Math.abs(score.trend.delta).toFixed(1)} pts`
                    : "Flat"}
              </dd>
            </div>
            {m.topFreshBuyerSharePct !== null && (
              <div>
                <dt className="text-slate-400">Top fresh wallet</dt>
                <dd className="mt-1 font-mono text-slate-200">
                  {formatSharePct(m.topFreshBuyerSharePct)} of fresh buying
                </dd>
              </div>
            )}
            {score.context !== null && (
              <div>
                <dt className="text-slate-400">{score.context.range} context flow</dt>
                <dd
                  className={`mt-1 font-mono ${
                    score.context.netBuyVolumeUsd === 0 ||
                    (score.context.inflowSharePct !== null &&
                      Math.abs(score.context.inflowSharePct) < 5)
                      ? "text-slate-300"
                      : score.context.netBuyVolumeUsd > 0
                        ? "text-fresh"
                        : "text-dangerish"
                  }`}
                >
                  {score.context.netBuyVolumeUsd >= 0 ? "+" : "−"}
                  {formatUsdCompact(Math.abs(score.context.netBuyVolumeUsd))}
                  {score.context.inflowSharePct !== null
                    ? ` (${Math.abs(score.context.inflowSharePct).toFixed(1)}%)`
                    : ""}
                </dd>
              </div>
            )}
            {token.liquidityUsd !== null && (
              <div>
                <dt className="text-slate-400">Liquidity / $1K sell</dt>
                <dd className="mt-1 font-mono text-slate-200">
                  {formatUsdCompact(token.liquidityUsd)}
                  {slip !== null
                    ? ` (~${slip < 0.01 ? "<0.01" : slip < 0.1 ? slip.toFixed(2) : slip.toFixed(1)}%)`
                    : ""}
                </dd>
              </div>
            )}
            {m.burstSharePct > 0 && (
              <div>
                <dt className="text-slate-400">Peak 1-min share</dt>
                <dd className="mt-1 font-mono text-slate-200">
                  {formatSharePct(m.burstSharePct)} of trades
                </dd>
              </div>
            )}
            <div>
              <dt className="text-slate-400">Top-10 holders</dt>
              <dd className="mt-1 font-mono text-slate-200">
                {m.top10ConcentrationPct === null
                  ? "—"
                  : `${m.top10ConcentrationPct.toFixed(1)}% of supply`}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Data confidence</dt>
              <dd className="mt-1 font-mono capitalize text-slate-200">{score.confidence}</dd>
            </div>
          </dl>

          <p className="text-xs leading-relaxed text-slate-400">
            Score = 45% new money + 30% cleanliness (100 − recycled) + 25% 7-day holder growth,
            minus a small penalty when the top 10 wallets hold most of the supply. On medium or low
            confidence the ring shows a likely range — widening as trade count falls, when fewer
            than 15 fresh buyers appear, or when one wallet accounts for {SINGLE_WALLET_SHARE_PCT}
            %+ of fresh buying (pulling the lower bound toward the excluding-top-buyer score). Raw
            inputs: <span className="text-slate-300">CoinGecko Onchain</span> trades, 29-day
            wallet history, holders chart, and top holders.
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

function PeopleCheckPanel({
  data,
  established,
}: {
  data: ScoreResponse;
  established: boolean;
}) {
  const [open, setOpen] = useState(false);
  const p = data.score.people;
  if (!p) return null;

  const lowUnderwaterCoverage =
    p.holdersBuyVolumeSharePct !== null && p.holdersBuyVolumeSharePct < 50;
  const underwaterColor =
    p.underwaterHoldersPct === null || lowUnderwaterCoverage
      ? "text-slate-300"
      : p.underwaterHoldersPct >= 50
        ? "text-dangerish"
        : p.underwaterHoldersPct >= 25
          ? "text-amberish"
          : "text-fresh";
  const holdColor =
    p.medianHoldMinutes === null
      ? "text-slate-300"
      : p.medianHoldMinutes < 15
        ? "text-dangerish"
        : p.medianHoldMinutes < 60
          ? "text-amberish"
          : "text-fresh";
  const genesisColor =
    p.genesisStillHoldingPct === null || p.genesisBuyers === 0
      ? "text-slate-300"
      : p.genesisStillHoldingPct >= 70
        ? "text-fresh"
        : p.genesisStillHoldingPct >= 40
          ? "text-amberish"
          : "text-dangerish";

  const summaryParts = [
    p.underwaterHoldersPct !== null
      ? `${formatSharePct(p.underwaterHoldersPct)} underwater`
      : "Underwater n/a",
    p.medianHoldMinutes !== null
      ? `Median hold ${formatHold(p.medianHoldMinutes)}`
      : "Hold time n/a",
    ...(!established
      ? [`${p.genesisBuyers} early buyer${p.genesisBuyers === 1 ? "" : "s"}`]
      : []),
  ];

  return (
    <div className="border-t border-white/8 pt-6">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-4 text-left"
      >
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Info size={15} className="text-slate-400" />
            People Check
          </p>
          {!open && (
            <p className="mt-1 truncate text-sm text-slate-300">{summaryParts.join(" · ")}</p>
          )}
        </div>
        <ChevronDown
          size={16}
          className={`mt-1 shrink-0 text-slate-300 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="mt-4 animate-fade-up space-y-4">
          <div className={`grid items-start gap-4 ${established ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
            <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                Underwater
              </p>
              {p.underwaterHoldersPct === null ? (
                <p className="mt-2 text-sm leading-relaxed text-slate-300">
                  Not enough data to tell who is underwater yet.
                </p>
              ) : (
                <>
                  <p className={`mt-2 text-2xl font-bold leading-tight ${underwaterColor}`}>
                    {formatSharePct(p.underwaterHoldersPct)} underwater
                  </p>
                  <BreakEvenWallBar
                    currentPriceUsd={data.token.priceUsd}
                    breakEvenWallUsd={p.breakEvenWallUsd}
                    windowMinPriceUsd={p.windowMinPriceUsd}
                    windowMaxPriceUsd={p.windowMaxPriceUsd}
                    buyPriceP05Usd={p.buyPriceP05Usd}
                    buyPriceP95Usd={p.buyPriceP95Usd}
                    typicalHolderPriceUsd={p.typicalHolderPriceUsd}
                    medianUnderwaterLossPct={p.medianUnderwaterLossPct}
                    underwaterHoldersPct={p.underwaterHoldersPct}
                    lowCoverage={lowUnderwaterCoverage}
                  />
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    Counts wallets that bought inside this {formatWindow(data.score.metrics.windowHours)} window.
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    {p.breakEvenWallUsd !== null
                      ? `Average cost ${formatPrice(p.breakEvenWallUsd)}`
                      : "No average cost wall"}
                    {p.medianUnderwaterLossPct !== null
                      ? ` · Typical holder down ${p.medianUnderwaterLossPct.toFixed(1)}%`
                      : ""}
                    {` · ${p.holdersCount} priced holder${p.holdersCount === 1 ? "" : "s"}`}
                    {p.underwaterVolumePct !== null
                      ? ` (${formatSharePct(p.underwaterVolumePct)} of their buy volume)`
                      : ""}
                    {p.holdersBuyVolumeSharePct !== null
                      ? `. Covers ${formatSharePct(p.holdersBuyVolumeSharePct)} of buy volume.`
                      : "."}
                  </p>
                </>
              )}
            </div>

            <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                Musical chairs
              </p>
              {p.medianHoldMinutes === null ? (
                <p className="mt-2 text-sm leading-relaxed text-slate-300">
                  Too few wallets sold to measure holding time.
                </p>
              ) : (
                <>
                  <p className={`mt-2 text-2xl font-bold leading-tight ${holdColor}`}>
                    Median hold {formatHold(p.medianHoldMinutes)}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    {p.sellersPct !== null
                      ? `${formatSharePct(p.sellersPct)} of buyers already sold after buying. `
                      : ""}
                    Short holds mean flippers, not holders.
                  </p>
                </>
              )}
            </div>

            {!established && (
              <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-300">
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
                    <p className="mt-2 text-xs leading-relaxed text-slate-400">
                      {p.genesisStillHoldingPct !== null
                        ? `${formatSharePct(p.genesisStillHoldingPct)} still holding · ${formatUsdCompact(p.genesisBuyVolumeUsd)} bought. `
                        : ""}
                      {p.genesisIsLaunchHour
                        ? "Launch hour."
                        : `First ${p.genesisWindowMinutes === 60 ? "hour" : `${p.genesisWindowMinutes} min`} of this ${formatWindow(data.score.metrics.windowHours)} view.`}
                    </p>
                  </>
                )}
              </div>
            )}
          </div>

          <p className="text-xs leading-relaxed text-slate-400">
            “Holders” means wallets that bought more than they sold inside this window. Wallets
            that bought before the window are invisible here.
          </p>
        </div>
      )}
    </div>
  );
}

const MOMENTUM_COPY: Record<
  MomentumLabel,
  { label: string; badge: string; color: string }
> = {
  accelerating: {
    label: "Accelerating",
    badge: "bg-fresh/15 text-fresh",
    color: "text-fresh",
  },
  steady: {
    label: "Steady",
    badge: "bg-amberish/15 text-amberish",
    color: "text-amberish",
  },
  declining: {
    label: "Declining",
    badge: "bg-dangerish/15 text-dangerish",
    color: "text-dangerish",
  },
};

function MomentumPanel({ data }: { data: ScoreResponse }) {
  const [open, setOpen] = useState(false);
  const m = data.score.momentum;
  if (!m) return null;

  const effectiveLabel = m.effectiveLabel;
  const effectiveChangePct = m.effectiveChangePct;
  const copy = effectiveLabel ? MOMENTUM_COPY[effectiveLabel] : null;
  const lastBuyers = m.bucketsBuyers[3];
  const singleWalletDominated =
    m.topFreshBuyerSharePct !== null && m.topFreshBuyerSharePct >= SINGLE_WALLET_SHARE_PCT;
  const tooThinToScore =
    data.score.bandLabel === "Too thin to score" ||
    (data.score.score === null && data.score.scoreRange === null);

  const formattedPct =
    effectiveChangePct === null
      ? "From zero"
      : `${(Math.round(effectiveChangePct) || 0) >= 0 ? "+" : ""}${Math.round(effectiveChangePct) || 0}%`;

  const oneLineSummary =
    m.headlineSource === "suppressed" || !copy
      ? `Not enough data · ${m.freshBuyers} fresh buyer${m.freshBuyers === 1 ? "" : "s"} · Latest ${formatUsdCompact(m.bucketsUsd[3])}`
      : `${formattedPct} (${copy.label})${m.headlineSource === "exTop" ? " · excl. top buyer" : ""} · Latest ${formatUsdCompact(m.bucketsUsd[3])}`;

  return (
    <div className="border-t border-white/8 pt-6">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-4 text-left"
      >
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <TrendingUp size={15} className="text-slate-400" />
            Fresh Volume Momentum
          </p>
          {!open && <p className="mt-1 truncate text-sm text-slate-300">{oneLineSummary}</p>}
        </div>
        <ChevronDown
          size={16}
          className={`mt-1 shrink-0 text-slate-300 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="mt-4 animate-fade-up space-y-4">
          <div className="flex flex-wrap items-baseline gap-3">
            {m.headlineSource === "suppressed" || !copy ? (
              <p className="text-2xl font-bold leading-tight text-slate-300">Not enough data</p>
            ) : (
              <>
                <p className={`text-2xl font-bold leading-tight ${copy.color}`}>{formattedPct}</p>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${copy.badge}`}>
                  {copy.label}
                </span>
              </>
            )}
          </div>

          <p className="text-xs leading-relaxed text-slate-400">
            Median trend of fresh-buy volume across 4 equal slices. {lastBuyers} new buyer
            {lastBuyers === 1 ? "" : "s"} in the latest slice.
            {m.thin ? (
              <>
                {" "}
                Thin read — only {m.freshBuyers} fresh buyer{m.freshBuyers === 1 ? "" : "s"} in
                this window.
                {singleWalletDominated && m.topFreshBuyerSharePct !== null
                  ? ` One wallet is ${formatSharePct(m.topFreshBuyerSharePct)} of fresh volume.`
                  : ""}
              </>
            ) : (
              m.headlineSource === "suppressed" &&
              singleWalletDominated &&
              m.topFreshBuyerSharePct !== null && (
                <>
                  {" "}
                  One wallet is {formatSharePct(m.topFreshBuyerSharePct)} of fresh buying, leaving
                  only {m.exTopFreshBuyers ?? 0} remaining fresh buyer
                  {(m.exTopFreshBuyers ?? 0) === 1 ? "" : "s"}.
                </>
              )
            )}
          </p>

          {m.headlineSource === "exTop" &&
            m.topFreshBuyerSharePct !== null &&
            m.exTopFreshBuyers !== null && (
              <p className="text-xs leading-relaxed text-amberish">
                Headline excludes top buyer ({formatSharePct(m.topFreshBuyerSharePct)} of fresh
                volume) · {m.exTopFreshBuyers} remaining fresh buyer
                {m.exTopFreshBuyers === 1 ? "" : "s"}.
              </p>
            )}

          {!tooThinToScore && data.momentumChart && (
            <MomentumCandlestickChart chart={data.momentumChart} />
          )}
        </div>
      )}
    </div>
  );
}

function SmartMoneyPanel({ data }: { data: ScoreResponse }) {
  const [open, setOpen] = useState(false);
  const s = data.score.smartMoney;
  if (!s) return null;

  const isLowOrThin =
    data.score.confidence === "low" ||
    (data.score.momentum !== null && data.score.momentum.headlineSource === "suppressed");

  const color =
    s.smartBuyers === 0 || s.label === "even"
      ? "text-slate-300"
      : s.label === "exiting"
        ? "text-dangerish"
        : isLowOrThin
          ? "text-amberish"
          : "text-fresh";

  const verb =
    s.label === "accumulating" ? "accumulating" : s.label === "exiting" ? "exiting" : "about even";
  const netText =
    s.smartNetUsd === 0
      ? "net $0"
      : `net ${s.smartNetUsd >= 0 ? "+" : "−"}${formatUsdCompact(Math.abs(s.smartNetUsd))}`;

  const othersNetUsd = data.score.metrics.netBuyVolumeUsd - s.smartNetUsd;
  const split =
    s.smartNetUsd !== 0 && othersNetUsd !== 0 && Math.sign(othersNetUsd) !== Math.sign(s.smartNetUsd)
      ? `Overall net inflow is ${data.score.metrics.netBuyVolumeUsd === 0 ? "$0" : `${data.score.metrics.netBuyVolumeUsd >= 0 ? "+" : "−"}${formatUsdCompact(Math.abs(data.score.metrics.netBuyVolumeUsd))}`}, so other wallets were net ${
          othersNetUsd > 0 ? "buying" : "selling"
        } ${formatUsdCompact(Math.abs(othersNetUsd))}.`
      : null;

  const isNetSelling = data.score.metrics.netBuyVolumeUsd < 0;
  const isNetBuying = data.score.metrics.netBuyVolumeUsd > 0;
  const freshVolDeclining = data.score.momentum?.effectiveLabel === "declining";
  const freshVolAccelerating = data.score.momentum?.effectiveLabel === "accelerating";
  const freshShareFading = data.score.trend.direction === "down";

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
              : isLowOrThin
                ? `Experienced wallets are net buying (+${formatUsdCompact(s.smartNetUsd)}), though the broader window read is thin.`
                : freshShareFading
                  ? `Experienced wallets are net buying (+${formatUsdCompact(s.smartNetUsd)}) even as fresh buyer share slips.`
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

  const oneLineSummary = `${s.smartBuyers} of ${s.checkedBuyers} top buyers experienced · ${netText} (${verb})`;

  return (
    <div className="border-t border-white/8 pt-6">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-4 text-left"
      >
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Wallet size={15} className="text-slate-400" />
            Smart money
          </p>
          {!open && <p className="mt-1 truncate text-sm text-slate-300">{oneLineSummary}</p>}
        </div>
        <ChevronDown
          size={16}
          className={`mt-1 shrink-0 text-slate-300 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="mt-4 animate-fade-up space-y-3">
          <p className={`text-2xl font-bold leading-tight ${color}`}>
            {s.smartBuyers} of {s.checkedBuyers} top buyers are experienced
          </p>
          {trendRead && <p className="text-sm leading-relaxed text-slate-200">{trendRead}</p>}
          <p className="text-xs leading-relaxed text-slate-300">
            {s.smartBuyers > 0 ? (
              <>
                Put in {formatUsdCompact(s.smartBuyVolumeUsd)}
                {s.smartBuySharePct !== null
                  ? ` (${formatSharePct(s.smartBuySharePct)} of all buying)`
                  : ""}{" "}
                and are {netText} — {verb}.
              </>
            ) : (
              "No checked experienced wallets held without round-tripping in this window."
            )}
            {s.experiencedFlippers > 0
              ? ` ${s.experiencedFlippers} experienced wallet${s.experiencedFlippers === 1 ? "" : "s"} round-tripped (excluded).`
              : ""}
            {s.activityDegraded ? " History check incomplete for some wallets." : ""}
          </p>
          {split !== null && s.smartBuyers > 0 && (
            <p className="text-xs leading-relaxed text-slate-400">{split}</p>
          )}
          <p className="text-xs leading-relaxed text-slate-400">
            “Experienced” means traded at least {SMART_MONEY_MIN_TOKENS} tokens in the 29 days
            before this window without round-tripping here. Up to top 20 buyers checked.
          </p>
        </div>
      )}
    </div>
  );
}

export function ScoreCard({ data, origin }: { data: ScoreResponse; origin: string }) {
  const { token, score } = data;
  const m = score.metrics;
  const band = BAND_COPY[score.band];
  const slip = slippagePctForSell(token.liquidityUsd);
  const inflowSharePct =
    m.totalVolumeUsd > 0 ? (m.netBuyVolumeUsd / m.totalVolumeUsd) * 100 : null;
  const flippingFast =
    score.people !== null &&
    score.people.medianHoldMinutes !== null &&
    score.people.medianHoldMinutes < 15 &&
    (score.people.sellersPct ?? 0) >= 30;
  const singleWalletDriven =
    m.topFreshBuyerSharePct !== null && m.topFreshBuyerSharePct >= SINGLE_WALLET_SHARE_PCT;
  const muteNetFlowPill = score.confidence === "low" && singleWalletDriven;
  const momentumNotEnoughData =
    score.momentum === null ||
    score.momentum.headlineSource === "suppressed" ||
    score.momentum.effectiveLabel === null;
  const tension = momentumNotEnoughData
    ? null
    : flowTension(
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

  // At most 3 pills at the top: Verdict, Top Risk (optional), Confidence.
  let topRiskKey: TopRiskKey = null;
  if (score.flowCapped) {
    topRiskKey = "fading";
  } else if (m.burstDriven) {
    topRiskKey = "burst";
  } else if (singleWalletDriven && displayBandLabel !== "Single-wallet driven") {
    topRiskKey = "singleWallet";
  } else if (flippingFast && score.people !== null && score.people.medianHoldMinutes !== null) {
    topRiskKey = "flipping";
  } else if (inflowSharePct !== null && inflowSharePct <= -5) {
    topRiskKey = "netSelling";
  } else if (score.trend.direction === "down") {
    topRiskKey = "shareDown";
  }

  // 3 short plain-English lines, one fact each (without repeating pills).
  const line1 =
    m.trades === 0
      ? `No ${token.symbol} trades above $${m.minTradeSizeUsd} recorded in this window.`
      : `${formatUsdCompact(m.totalVolumeUsd)} across ${m.trades} trades — ${formatSharePct(m.newMoneyPct)} first-time buyers, ${formatSharePct(m.recycledPct)} round-trip.`;

  const contextPart =
    score.context !== null
      ? ` vs. ${score.context.netBuyVolumeUsd >= 0 ? "+" : "−"}${formatUsdCompact(Math.abs(score.context.netBuyVolumeUsd))} over ${score.context.range}`
      : "";
  const line2 =
    m.trades === 0
      ? "No net trade flow to measure yet."
      : topRiskKey === "netSelling"
        ? `Net outflow ${formatUsdCompact(Math.abs(m.netBuyVolumeUsd))}${contextPart}.`
        : `${m.netBuyVolumeUsd >= 0 ? "+" : "−"}${formatUsdCompact(Math.abs(m.netBuyVolumeUsd))} net flow (${inflowSharePct !== null ? `${Math.abs(inflowSharePct).toFixed(1)}% of turnover` : "even"})${contextPart}.`;

  const liquidityPart =
    slip !== null && token.liquidityUsd !== null
      ? ` · ${formatUsdCompact(token.liquidityUsd)} liquidity (~${slip < 0.01 ? "<0.01" : slip < 0.1 ? slip.toFixed(2) : slip.toFixed(1)}% per $1K sell)`
      : "";
  const line3 = `${m.holderGrowthPct !== null ? `Holders ${formatPct(m.holderGrowthPct)} over 7 days` : "No 7-day holder history yet"}${liquidityPart}.`;

  // Single short warning line (cap, single-wallet, partial coverage, too thin, etc.).
  const partialCoverage =
    score.requestedHours !== null && m.trades > 0 && m.windowHours < score.requestedHours * 0.9;
  const warningParts: string[] = [];
  if (m.trades > 0 && score.score === null) {
    warningParts.push(
      `Too thin to score (${m.firstTimeBuyers} fresh buyer${m.firstTimeBuyers === 1 ? "" : "s"} across ${m.uniqueBuyers} buyers)`,
    );
  } else if (score.flowCapped) {
    warningParts.push(`Capped at ${FLOW_CAP_SCORE} (net outflow + declining fresh volume)`);
  } else if (score.thinCapped && score.thinCapReason) {
    warningParts.push(`Capped at ${THIN_CAP_SCORE} (${score.thinCapReason})`);
  } else if (tension) {
    warningParts.push(tension);
  }
  if (establishedExistingHolders) {
    warningParts.push(
      "Established token: most volume comes from existing holders, which is normal. Low new-wallet share isn't a warning here",
    );
  }
  if (
    singleWalletDriven &&
    topRiskKey !== "singleWallet" &&
    displayBandLabel !== "Single-wallet driven" &&
    !score.thinCapped &&
    m.topFreshBuyerSharePct !== null
  ) {
    warningParts.push(`One wallet is ${formatSharePct(m.topFreshBuyerSharePct)} of fresh buying`);
  }
  if (m.burstDriven && topRiskKey !== "burst") {
    warningParts.push(`${formatSharePct(m.burstSharePct)} of trades landed in 1 min`);
  }
  if (partialCoverage && score.requestedHours !== null) {
    warningParts.push(
      `Covers ${formatWindow(m.windowHours)} of ${formatWindow(score.requestedHours)}`,
    );
  }
  if (m.historyDegraded) {
    warningParts.push("29d history incomplete");
  }
  const warningLine = warningParts.length > 0 ? `${warningParts.join(" · ")}.` : null;

  const changeColor =
    change === null || change === 0
      ? "text-slate-400"
      : change > 0
        ? "text-fresh"
        : "text-dangerish";

  return (
    <article className="overflow-hidden rounded-3xl border border-ink-700 bg-ink-850/80 shadow-card backdrop-blur">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/8 p-4">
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
              <h2 className="text-sm font-semibold leading-tight text-white">{token.symbol}</h2>
              <span className="rounded-md bg-white/5 px-2 py-0.5 font-mono text-xs uppercase text-slate-300">
                Solana
              </span>
              {establishedBadge && (
                <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-xs font-medium text-slate-300">
                  {establishedBadge}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {token.name} · {shortAddress(token.address, 4)}
            </p>
          </div>
        </div>

        <div className="text-right">
          <p className="font-mono text-sm font-semibold tabular-nums text-white">
            {formatPrice(token.priceUsd)}
          </p>
          <p className={`mt-1 text-xs font-semibold tabular-nums ${changeColor}`}>
            {change === null ? "24h —" : `${formatPct(change)} 24h`}
          </p>
        </div>
      </div>

      {/* Main card body: 16px outer padding, 24px between major sections */}
      <div className="space-y-6 p-4">
        {/* Hero Verdict & 3 Facts */}
        <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
          <ScoreRing
            score={score.score}
            band={score.band}
            range={score.confidence !== "high" ? score.scoreRange : null}
            neutral={establishedExistingHolders || established}
            muted={established}
          />

          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
              {established ? "New-money score (low is normal here)" : "Fresh Money Score"}
            </p>

            {/* At most 3 pills: Verdict, Top Risk, Confidence */}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <BandBadge
                band={score.band}
                label={displayBandLabel}
                neutral={establishedExistingHolders}
              />
              {topRiskKey === "fading" && <FadingBadge label="Fading" />}
              {topRiskKey === "burst" && (
                <CautionBadge label={`Burst-driven · ${formatSharePct(m.burstSharePct)}`} />
              )}
              {topRiskKey === "singleWallet" && m.topFreshBuyerSharePct !== null && (
                <CautionBadge label={`Single-wallet · ${formatSharePct(m.topFreshBuyerSharePct)}`} />
              )}
              {topRiskKey === "flipping" &&
                score.people !== null &&
                score.people.medianHoldMinutes !== null && (
                  <FlippingBadge
                    label={`Flipping fast · ${formatHold(score.people.medianHoldMinutes)}`}
                  />
                )}
              {topRiskKey === "netSelling" && (
                <NetFlowPill inflowSharePct={inflowSharePct} muted={muteNetFlowPill} />
              )}
              {topRiskKey === "shareDown" && (
                <TrendPill direction={score.trend.direction} delta={score.trend.delta} />
              )}
              <ConfidenceBadge confidence={score.confidence} />
            </div>

            <div className="mt-4 space-y-1.5 text-sm leading-relaxed text-slate-200">
              <p>{line1}</p>
              <p>{line2}</p>
              <p>{line3}</p>
            </div>

            {warningLine && (
              <p
                className={`mt-3 text-xs font-semibold leading-relaxed ${
                  establishedExistingHolders &&
                  !score.flowCapped &&
                  !score.thinCapped &&
                  score.score !== null
                    ? "text-slate-300"
                    : "text-amberish"
                }`}
              >
                {warningLine}
              </p>
            )}
          </div>
        </div>

        <WhyPanel
          data={data}
          inflowSharePct={inflowSharePct}
          muteNetFlowPill={muteNetFlowPill}
          flippingFast={flippingFast}
          singleWalletDriven={singleWalletDriven}
          establishedExistingHolders={establishedExistingHolders}
          topRiskKey={topRiskKey}
          slip={slip}
        />

        <PeopleCheckPanel data={data} established={established} />

        <MomentumPanel data={data} />

        <SmartMoneyPanel data={data} />

        <div className="flex flex-wrap items-center gap-2.5 border-t border-white/8 pt-6">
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
          <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-slate-400">
            <Share2 size={12} />
            Blink-ready: paste this card into X or Phantom
          </span>
        </div>
      </div>
    </article>
  );
}
