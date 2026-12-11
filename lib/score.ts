import type { HolderPoint, TradeRow } from "./coingecko";
import { formatPct, formatSharePct, formatUsdCompact, formatWindow } from "./format";

export type Band = "strong" | "mixed" | "recycled" | "unknown";
export type Direction = "up" | "down" | "flat";
export type Confidence = "high" | "medium" | "low";

export interface WindowStats {
  trades: number;
  buyVolumeUsd: number;
  sellVolumeUsd: number;
  totalVolumeUsd: number;
  uniqueBuyers: number;
  uniqueSellers: number;
  roundTripWallets: number;
  oneWayBuyers: number;
  newMoneyPct: number;
  recycledPct: number;
  netBuyVolumeUsd: number;
  anomalousTrades: number;
  anomalousVolumeUsd: number;
}

export interface Metrics extends WindowStats {
  holderGrowthPct: number | null;
  holderCountStart: number | null;
  holderCountEnd: number | null;
  top10ConcentrationPct: number | null;
  windowStart: string | null;
  windowEnd: string | null;
  windowHours: number;
  minTradeSizeUsd: number;
  /** Wallets confirmed trading this token for the first time in the 29 days before the window. */
  firstTimeBuyers: number;
  /** Buy volume from those first-time wallets (plus the in-window fallback for wallets whose history check failed). */
  firstTimeBuyVolumeUsd: number;
  /** True when the 29-day history check failed for at least one buyer, so part of newMoneyPct falls back to the in-window read. */
  historyDegraded: boolean;
}

export interface ScoreResult {
  score: number | null;
  band: Band;
  trend: { direction: Direction; delta: number; label: string };
  metrics: Metrics;
  story: string;
  confidence: Confidence;
  components: { freshMoney: number | null; cleanliness: number | null; holderGrowth: number | null };
}

const MIN_TRADES_FOR_SCORE = 30;
const MIN_TRADE_SIZE_USD = 100;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Wallet-level split of one trade window.
 *
 * This is the within-window read: "new money" here means buy volume from
 * wallets which only bought and never sold the token back inside the window.
 * "Recycled" = volume from wallets that appear on both sides (a buy and a
 * sell), which is what round-trip / wash trading looks like from the
 * outside, plus trades CoinGecko flags as anomalous. The score itself uses a
 * stricter definition (see buildScore): first-time buyers over the 29 days
 * before the window, with this within-window split as the fallback when a
 * wallet's history check fails.
 */
export function analyzeWindow(trades: TradeRow[]): WindowStats {
  const buyers = new Set<string>();
  const sellers = new Set<string>();
  let buyVolumeUsd = 0;
  let sellVolumeUsd = 0;
  let anomalousTrades = 0;
  let anomalousVolumeUsd = 0;

  for (const t of trades) {
    if (t.kind === "buy") {
      buyVolumeUsd += t.volumeUsd;
      if (t.wallet) buyers.add(t.wallet);
    } else {
      sellVolumeUsd += t.volumeUsd;
      if (t.wallet) sellers.add(t.wallet);
    }
    if (t.anomalous) {
      anomalousTrades += 1;
      anomalousVolumeUsd += t.volumeUsd;
    }
  }

  const roundTrip = new Set<string>();
  for (const wallet of buyers) if (sellers.has(wallet)) roundTrip.add(wallet);

  let newMoneyVolumeUsd = 0;
  let recycledVolumeUsd = 0;
  for (const t of trades) {
    if (roundTrip.has(t.wallet)) recycledVolumeUsd += t.volumeUsd;
    if (t.kind === "buy" && !sellers.has(t.wallet)) newMoneyVolumeUsd += t.volumeUsd;
  }

  const totalVolumeUsd = buyVolumeUsd + sellVolumeUsd;
  const oneWayBuyers = buyers.size - roundTrip.size;

  return {
    trades: trades.length,
    buyVolumeUsd,
    sellVolumeUsd,
    totalVolumeUsd,
    uniqueBuyers: buyers.size,
    uniqueSellers: sellers.size,
    roundTripWallets: roundTrip.size,
    oneWayBuyers,
    // Volume-weighted, with an address-count fallback when there is no buy volume.
    newMoneyPct: buyVolumeUsd > 0
      ? (newMoneyVolumeUsd / buyVolumeUsd) * 100
      : buyers.size > 0
        ? (oneWayBuyers / buyers.size) * 100
        : 0,
    recycledPct: totalVolumeUsd > 0
      ? clamp((Math.max(recycledVolumeUsd, anomalousVolumeUsd) / totalVolumeUsd) * 100, 0, 100)
      : 0,
    netBuyVolumeUsd: buyVolumeUsd - sellVolumeUsd,
    anomalousTrades,
    anomalousVolumeUsd,
  };
}

export function holderGrowth(points: HolderPoint[]): {
  pct: number | null;
  start: number | null;
  end: number | null;
} {
  const clean = points.filter((p) => Number.isFinite(p.ts) && Number.isFinite(p.count) && p.count > 0);
  if (clean.length < 2) return { pct: null, start: null, end: null };
  clean.sort((a, b) => a.ts - b.ts);
  const start = clean[0].count;
  const end = clean[clean.length - 1].count;
  if (start <= 0) return { pct: null, start, end };
  return { pct: ((end - start) / start) * 100, start, end };
}

/** 0–100 for "how much of this window is fresh demand". */
function freshMoneyComponent(newMoneyPct: number): number {
  // 60%+ of buy volume from first-time buyers earns full marks.
  return clamp(newMoneyPct / 60, 0, 1) * 100;
}

/** 0–100 for "how little of the window is round-trip recycling". */
function cleanlinessComponent(recycledPct: number): number {
  return clamp(100 - recycledPct, 0, 100);
}

/** 0–100 for 7-day holder growth; −4% floors it, +8% maxes it. */
function growthComponent(holderGrowthPct: number | null): number {
  if (holderGrowthPct === null) return 50; // neutral, and the story says data is missing
  return clamp((holderGrowthPct + 4) / 12, 0, 1) * 100;
}

export function bandFor(score: number | null): Band {
  if (score === null) return "unknown";
  if (score >= 70) return "strong";
  if (score >= 40) return "mixed";
  return "recycled";
}

export const BAND_COPY: Record<Band, { label: string; short: string }> = {
  strong: { label: "Strong new demand", short: "Strong" },
  mixed: { label: "Mixed — watch closely", short: "Mixed" },
  recycled: { label: "Mostly recycled", short: "Recycled" },
  unknown: { label: "Not enough data", short: "No score" },
};

function growthPhrase(growth: number | null): string {
  if (growth === null) return "holder history is not available for this token yet";
  if (Math.abs(growth) < 0.1) return `holders are basically flat (${formatPct(growth, 2)} in 7 days)`;
  if (growth > 0) return `holders are up ${formatPct(growth)} over 7 days`;
  return `holders are down ${formatPct(growth)} over 7 days`;
}

function trendCopy(delta: number, direction: Direction, newMoneyPct: number): string {
  if (direction === "up") return `Fresh buying is rising — ${Math.abs(delta).toFixed(1)} pts more than the earlier half of the window`;
  if (direction === "down") return `Fresh buying is fading — ${Math.abs(delta).toFixed(1)} pts less than the earlier half of the window`;
  return newMoneyPct > 0
    ? "Steady — the mix of fresh and recycled buying is not shifting"
    : "Steady, but with no fresh buying to speak of";
}

/**
 * Share of buy volume in a slice from first-time buyers (same definition as
 * the score; falls back to the in-window one-way read when a wallet's history
 * is unknown). `allSellers` is the whole window's seller set, so the fallback
 * is consistent across halves — a wallet that bought in one half and sold in
 * the other is not fresh in either. Returns null when the slice has no buy
 * volume, so the trend stays flat instead of guessing from an empty half.
 */
function firstTimeShare(
  slice: TradeRow[],
  firstTime: Map<string, boolean | null>,
  allSellers: Set<string>,
): number | null {
  let buyVol = 0;
  let ftVol = 0;
  for (const t of slice) {
    if (t.kind === "buy") buyVol += t.volumeUsd;
  }
  if (buyVol <= 0) return null;
  for (const t of slice) {
    if (t.kind !== "buy" || !t.wallet) continue;
    const status = firstTime.get(t.wallet) ?? null;
    if (status === true || (status === null && !allSellers.has(t.wallet))) ftVol += t.volumeUsd;
  }
  return (ftVol / buyVol) * 100;
}

export function buildScore(input: {
  trades: TradeRow[];
  holders: HolderPoint[];
  top10Pct: number | null;
  symbol: string;
  /**
   * wallet → true if it traded this token for the first time in the 29 days
   * before the window, false if it traded before, null if the history check
   * failed for that wallet (falls back to the in-window one-way read).
   */
  firstTime: Map<string, boolean | null>;
}): ScoreResult {
  const trades = [...input.trades].sort((a, b) => a.ts - b.ts);
  const stats = analyzeWindow(trades);
  const growth = holderGrowth(input.holders);
  const windowStart = trades.length ? new Date(trades[0].ts).toISOString() : null;
  const windowEnd = trades.length ? new Date(trades[trades.length - 1].ts).toISOString() : null;
  const windowHours = trades.length ? (trades[trades.length - 1].ts - trades[0].ts) / 3_600_000 : 0;

  // "New money" = buy volume from wallets trading this token for the first
  // time in the 29 days before the window. When the history check failed for
  // a wallet, fall back to the in-window read (one-way buyer) instead of
  // guessing, and flag the score as degraded.
  const buyers = new Set<string>();
  const sellers = new Set<string>();
  for (const t of trades) {
    if (t.wallet) (t.kind === "buy" ? buyers : sellers).add(t.wallet);
  }
  let firstTimeBuyers = 0;
  let firstTimeBuyVolumeUsd = 0;
  let historyDegraded = false;
  for (const w of buyers) if (input.firstTime.get(w) === true) firstTimeBuyers += 1;
  for (const t of trades) {
    // A trade with no signing wallet cannot be attributed: it is neither
    // fresh money nor a failed check, so it stays out of both.
    if (t.kind !== "buy" || !t.wallet) continue;
    const status = input.firstTime.get(t.wallet) ?? null;
    if (status === null) historyDegraded = true;
    if (status === true || (status === null && !sellers.has(t.wallet))) {
      firstTimeBuyVolumeUsd += t.volumeUsd;
    }
  }
  // Volume-weighted, with a wallet-count fallback when there is no buy volume.
  // The count fallback mirrors the volume rule (first-time, plus unknown
  // one-way wallets) so the two paths cannot disagree.
  const newMoneyPct =
    stats.buyVolumeUsd > 0
      ? (firstTimeBuyVolumeUsd / stats.buyVolumeUsd) * 100
      : buyers.size > 0
        ? ([...buyers].filter(
            (w) =>
              input.firstTime.get(w) === true ||
              ((input.firstTime.get(w) ?? null) === null && !sellers.has(w)),
          ).length /
            buyers.size) *
          100
        : 0;

  // Earlier vs recent halves of the same window → the ↑/↓ trend, on the
  // first-time share of buying (same definition as the score itself).
  let direction: Direction = "flat";
  let delta = 0;
  if (trades.length >= 10) {
    const mid = Math.floor(trades.length / 2);
    const earlierFT = firstTimeShare(trades.slice(0, mid), input.firstTime, sellers);
    const recentFT = firstTimeShare(trades.slice(mid), input.firstTime, sellers);
    if (earlierFT !== null && recentFT !== null) {
      const earlier = analyzeWindow(trades.slice(0, mid));
      const recent = analyzeWindow(trades.slice(mid));
      delta =
        (recentFT - earlierFT) * 0.6 + (earlier.recycledPct - recent.recycledPct) * 0.4;
      if (delta >= 5) direction = "up";
      else if (delta <= -5) direction = "down";
    }
  }

  const hasEnoughTrades = stats.trades >= MIN_TRADES_FOR_SCORE;
  let score: number | null = null;
  let fresh = freshMoneyComponent(newMoneyPct);
  let clean = cleanlinessComponent(stats.recycledPct);
  let growthScore = growthComponent(growth.pct);

  if (hasEnoughTrades) {
    let raw = 0.45 * fresh + 0.3 * clean + 0.25 * growthScore;
    // Whale-heavy supply is easier to move and easier to fake: small penalty.
    if (input.top10Pct !== null) raw -= Math.max(0, input.top10Pct - 60) * 0.3;
    score = Math.round(clamp(raw, 0, 100));
  }

  const confidence: Confidence =
    stats.trades >= 100 && growth.pct !== null ? "high" : stats.trades >= 30 ? "medium" : "low";

  let story: string;
  if (stats.trades === 0) {
    story = `No ${input.symbol} trades above $${MIN_TRADE_SIZE_USD} have been recorded in CoinGecko's recent window, so there is no fresh activity to score yet.`;
  } else if (!hasEnoughTrades) {
    story = `Only ${stats.trades} ${input.symbol} trades above $${MIN_TRADE_SIZE_USD} landed in the last ${formatWindow(windowHours)}, which is too thin to score honestly — the picture here leans on holder data alone.`;
  } else {
    story =
      `${input.symbol} turned over ${formatUsdCompact(stats.totalVolumeUsd)} in trades over the last ${formatWindow(windowHours)}, ` +
      `but just ${formatSharePct(newMoneyPct)} of buying came from wallets trading it for the first time in 29 days — ` +
      `${formatSharePct(stats.recycledPct)} of all volume came from wallets that both bought and sold the same token — ` +
      `and ${growthPhrase(growth.pct)}.`;
    if (historyDegraded) {
      story += ` The 29-day history check was incomplete for some wallets, so part of the new-money read falls back to the in-window picture.`;
    }
  }

  return {
    score,
    band: bandFor(score),
    trend: { direction, delta, label: trendCopy(delta, direction, newMoneyPct) },
    metrics: {
      ...stats,
      newMoneyPct,
      firstTimeBuyers,
      firstTimeBuyVolumeUsd,
      historyDegraded,
      holderGrowthPct: growth.pct,
      holderCountStart: growth.start,
      holderCountEnd: growth.end,
      top10ConcentrationPct: input.top10Pct,
      windowStart,
      windowEnd,
      windowHours,
      minTradeSizeUsd: MIN_TRADE_SIZE_USD,
    },
    story,
    confidence,
    components: {
      freshMoney: hasEnoughTrades ? fresh : null,
      cleanliness: hasEnoughTrades ? clean : null,
      holderGrowth: growth.pct === null ? null : growthScore,
    },
  };
}
