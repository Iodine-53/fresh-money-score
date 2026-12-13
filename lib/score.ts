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
  /** % of the window's trades that landed in the densest single 60-second span. */
  burstSharePct: number;
  /** True when the window is big enough to judge (30+ trades) and over 40% of it landed in one minute. */
  burstDriven: boolean;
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
  /** The largest single fresh buyer's share of the fresh buy volume, in %. Null when there is no fresh buy volume. High values mean the fresh read leans on one wallet. */
  topFreshBuyerSharePct: number | null;
}

/** The net flow over a wider window than the scored one, for context: a short window can flip on one burst rolling in or out, so the card shows the larger flow beside it. */
export interface ContextFlow {
  /** The context window's label, e.g. "1h" or "24h". */
  range: string;
  netBuyVolumeUsd: number;
  /** Signed net inflow as a % of the context window's turnover. Null when there is no turnover. */
  inflowSharePct: number | null;
  turnoverUsd: number;
  trades: number;
}

export interface ScoreResult {
  score: number | null;
  band: Band;
  /** Human label for the band — defaults to BAND_COPY[band].label, or "Heavy round-trip" when round-trip volume dominates a mid-range score. */
  bandLabel: string;
  trend: { direction: Direction; delta: number; label: string };
  metrics: Metrics;
  story: string;
  confidence: Confidence;
  components: { freshMoney: number | null; cleanliness: number | null; holderGrowth: number | null };
  people: PeopleCheck | null;
  momentum: Momentum | null;
  /** Honest interval around the score (see buildScore). When the point score is withheld but the whole range sits in one band, the range is the headline and score is null. Null when the read is too thin to call. */
  scoreRange: [number, number] | null;
  /** True when the score was capped by the flow guardrail (see buildScore): net outflow AND declining momentum. */
  flowCapped: boolean;
  /** True when the score was capped at THIN_CAP_SCORE (65) because the read is single-wallet driven, has thin fresh buyers, or has low confidence. */
  thinCapped: boolean;
  /** Plain-English reason why the thin/single-wallet guardrail capped the score below Strong. */
  thinCapReason: string | null;
  smartMoney: SmartMoney | null;
  /** The window the caller asked for, in hours. Null for Live (no fixed window). The card uses it to show how much of the selected range the read actually covers. */
  requestedHours: number | null;
  /** Net flow over a wider window (see ContextFlow). Null when there is no wider window, its fetch failed, or it has too few trades to read. */
  context: ContextFlow | null;
}

export type SmartMoneyLabel = "accumulating" | "exiting" | "even";

/**
 * Smart money (lite) — what the experienced wallets are doing. "Experienced"
 * means the wallet traded at least 3 different tokens in the 29 days before
 * the window (from its most recent 100 trades), so a wallet that is new to
 * THIS token but has traded others still counts — and a bot hammering one
 * token does not. Only the top 20 buyers by volume are checked (each check
 * is an API call). Null when nothing could be checked, or every check failed.
 */
export interface SmartMoney {
  /** Top buyers checked that traded at least 3 different tokens before the window. */
  smartBuyers: number;
  /** Top buyers checked (the denominator). */
  checkedBuyers: number;
  /** Buy volume from experienced wallets. */
  smartBuyVolumeUsd: number;
  /** Share of all buy volume from experienced wallets. Null when there is no buy volume. */
  smartBuySharePct: number | null;
  /** Experienced wallets' buy volume minus sell volume in the window: positive means they are net accumulating. */
  smartNetUsd: number;
  /** True when the activity check failed for at least one wallet, so the read is partial. */
  activityDegraded: boolean;
  /** Top buyers that met the breadth threshold but both bought and sold inside the window (excluded from accumulation). */
  experiencedFlippers: number;
  label: SmartMoneyLabel;
}

/**
 * Estimated price impact of selling `sizeUsd` of the token, constant-product
 * approximation: impact ≈ size / (reserve + size). `liquidityUsd` is the
 * token's total reserves across pools — a rough guide to exit depth, not a
 * quote. Null when the reserves are unknown or zero.
 */
export function slippagePctForSell(liquidityUsd: number | null, sizeUsd = 1000): number | null {
  if (liquidityUsd === null || !(liquidityUsd > 0)) return null;
  return (sizeUsd / (liquidityUsd + sizeUsd)) * 100;
}

/** Distinct tokens a wallet must have traded in the 29 days before the window to count as experienced. Raised to 8 to filter routine Solana bots/aggregators. */
export const SMART_MONEY_MIN_TOKENS = 8;

export function analyzeSmartMoney(
  trades: TradeRow[],
  activity: Map<string, number | null>,
): SmartMoney | null {
  if (activity.size === 0) return null;
  const buyVolumeByWallet = new Map<string, number>();
  const sellVolumeByWallet = new Map<string, number>();
  let totalBuyVolumeUsd = 0;
  for (const t of trades) {
    if (!t.wallet) continue;
    if (t.kind === "buy") {
      totalBuyVolumeUsd += t.volumeUsd;
      buyVolumeByWallet.set(t.wallet, (buyVolumeByWallet.get(t.wallet) ?? 0) + t.volumeUsd);
    } else {
      sellVolumeByWallet.set(t.wallet, (sellVolumeByWallet.get(t.wallet) ?? 0) + t.volumeUsd);
    }
  }
  let smartBuyers = 0;
  let smartBuyVolumeUsd = 0;
  let smartNetUsd = 0;
  let experiencedFlippers = 0;
  let activityDegraded = false;
  let checked = 0;
  for (const [wallet, distinctTokens] of activity) {
    if (distinctTokens === null) {
      activityDegraded = true;
      continue;
    }
    checked += 1;
    if (distinctTokens < SMART_MONEY_MIN_TOKENS) continue;
    const buy = buyVolumeByWallet.get(wallet) ?? 0;
    const sell = sellVolumeByWallet.get(wallet) ?? 0;
    // Exclude round-trip flippers (bought and sold inside the window) from
    // counting as accumulating smart money.
    if (buy > 0 && sell > 0) {
      experiencedFlippers += 1;
      continue;
    }
    smartBuyers += 1;
    smartBuyVolumeUsd += buy;
    smartNetUsd += buy - sell;
  }
  // Every check failed: there is no read at all, not a "zero smart money" read.
  if (checked === 0) return null;
  const smartBuySharePct =
    totalBuyVolumeUsd > 0 ? (smartBuyVolumeUsd / totalBuyVolumeUsd) * 100 : null;
  const label: SmartMoneyLabel =
    smartNetUsd > 0 ? "accumulating" : smartNetUsd < 0 ? "exiting" : "even";
  return {
    smartBuyers,
    checkedBuyers: checked,
    smartBuyVolumeUsd,
    smartBuySharePct,
    smartNetUsd,
    activityDegraded,
    experiencedFlippers,
    label,
  };
}

export type MomentumLabel = "accelerating" | "steady" | "declining";

/**
 * Fresh Money Momentum — is the fresh buying accelerating or drying up?
 * The window is split into 4 equal time slices and fresh buy volume (same
 * first-time definition as the score) is read per slice. The headline is the
 * % change of the fitted trend line across all four slices. Null when the
 * window is too thin to read a shape (under the score's 30-trade floor, a
 * zero-length window, or no fresh buying at all).
 */
export type MomentumHeadlineSource = "raw" | "exTop" | "suppressed";

export interface Momentum {
  /** Fresh buy volume (USD) in each of the 4 slices, oldest first. */
  bucketsUsd: number[];
  /** Distinct first-time wallets that bought in each slice, oldest first. */
  bucketsBuyers: number[];
  /** % change in fresh buy volume across the window, from the Theil-Sen median trend line (see analyzeMomentum). Null when the line starts at or below zero ("From zero"). */
  changePct: number | null;
  label: MomentumLabel;
  /** Distinct first-time wallets that bought anywhere in the window. */
  freshBuyers: number;
  /** True when fewer than 15 distinct fresh buyers bought in the whole window — the % then rests on a handful of wallets, and the card says so. */
  thin: boolean;
  /** Largest single fresh buyer's share of fresh buy volume, in %. Null when there is no fresh volume. */
  topFreshBuyerSharePct: number | null;
  /** Recomputed Theil-Sen % change excluding the single largest fresh buyer when that wallet accounts for >= SINGLE_WALLET_SHARE_PCT of fresh buying. */
  exTopChangePct: number | null;
  /** Recomputed momentum label excluding the single largest fresh buyer. */
  exTopLabel: MomentumLabel | null;
  /** Remaining distinct fresh buyers after excluding the top fresh buyer. */
  exTopFreshBuyers: number | null;
  /** Which momentum series drives the headline and downstream guardrails: raw, exTop (>=50% single wallet with >=15 remaining fresh buyers), or suppressed (too thin / single-wallet left <15). */
  headlineSource: MomentumHeadlineSource;
  /** Effective % change matching headlineSource (null when suppressed or "From zero"). */
  effectiveChangePct: number | null;
  /** Effective momentum label matching headlineSource (null when suppressed). */
  effectiveLabel: MomentumLabel | null;
}

/**
 * The People Check — what the holders are doing, not what the price is doing.
 * Every number comes from the same 300-trade window as the score, so it is a
 * read on that window, not on the token's whole history. A field is null when
 * the window cannot measure it.
 */
export interface PeopleCheck {
  /** Holders (net buyers in the window) with a known average buy price. */
  holdersCount: number;
  /** % of those holders whose average buy price is above the current price. */
  underwaterHoldersPct: number | null;
  /** % of those holders' buy volume that is underwater. */
  underwaterVolumePct: number | null;
  /** Buy volume of the net-buyer holders — the population the underwater read describes. */
  holdersBuyVolumeUsd: number;
  /** That volume as a % of all buy volume in the window. When it is small, the underwater read describes a thin slice of the buying. Null when there is no buy volume. */
  holdersBuyVolumeSharePct: number | null;
  /** Volume-weighted average buy price of the underwater holders — the price the token must reach for them to break even. Null when nobody is underwater. */
  breakEvenWallUsd: number | null;
  /** Lowest executed token price observed across trades in this window. Null when no trade prices are available. */
  windowMinPriceUsd: number | null;
  /** Highest executed token price observed across trades in this window. Null when no trade prices are available. */
  windowMaxPriceUsd: number | null;
  /** 5th percentile of executed buy trade prices in this window (for clipping the break-even gauge scale). */
  buyPriceP05Usd: number | null;
  /** 95th percentile of executed buy trade prices in this window (for clipping the break-even gauge scale). */
  buyPriceP95Usd: number | null;
  /** Median average buy price across underwater holders ("Typical holder" cost). Null when nobody is underwater. */
  typicalHolderPriceUsd: number | null;
  /** Median loss of the underwater holders, as a % of their average entry price. Null when nobody is underwater. The underwater % alone is binary — 96% underwater with a 5% median loss is mild, with a 40% median loss it is not — so the card shows the depth, not just the count. */
  medianUnderwaterLossPct: number | null;
  /** Median minutes from a wallet's first buy to its first sell after it. Null when fewer than 3 wallets sold after buying. */
  medianHoldMinutes: number | null;
  /** % of buyers who sold at least once after buying in the window. */
  sellersPct: number | null;
  /** Wallets whose first buy landed in the first hour of the window. */
  genesisBuyers: number;
  /** % of those first-hour buyers still holding (bought more than they sold). Null when there are no first-hour buyers. */
  genesisStillHoldingPct: number | null;
  /** Buy volume of the first-hour buyers. */
  genesisBuyVolumeUsd: number;
  /** True when holder history confirms the window starts near the token's launch, so "first hour" means the launch hour rather than just the first hour we can see. */
  genesisIsLaunchHour: boolean;
  /** Span in minutes used for the early-window buyer read (60 on multi-hour windows, shorter on sub-hour windows). */
  genesisWindowMinutes: number;
}

export const FLOW_CAP_SCORE = 49;
export const THIN_CAP_SCORE = 65;
export const SINGLE_WALLET_SHARE_PCT = 50;
export const MIN_FRESH_BUYERS_FOR_STRONG = 15;
const MAX_SCORE_RANGE_WIDTH = 25;
const LOW_CONF_MAX_RANGE_WIDTH = 20;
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

  // Burst: the densest 60-second span (sliding window, so a burst straddling
  // a clock minute is not split). A burst can be genuine news, not
  // manipulation — the flag only says the score leans on one minute of
  // trading, so read it with care.
  const sorted = [...trades].sort((a, b) => a.ts - b.ts);
  let maxInMinute = 0;
  let j = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (j < i) j = i;
    while (j < sorted.length && sorted[j].ts - sorted[i].ts < 60_000) j++;
    maxInMinute = Math.max(maxInMinute, j - i);
  }
  const burstSharePct = trades.length > 0 ? (maxInMinute / trades.length) * 100 : 0;
  const burstDriven = trades.length >= MIN_TRADES_FOR_SCORE && burstSharePct > 40;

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
    burstSharePct,
    burstDriven,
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

export function bandFor(
  score: number | null,
  recycledPct = 0,
  newMoneyPct = 100,
  blockStrong = false,
): Band {
  if (score === null) return "unknown";
  if (score < 40) return "recycled";
  // Nearly half the volume being round-trip (or >=40% round-trip with weak
  // fresh demand) is a recycled tape even if 7d holder growth lifts the score.
  if (recycledPct >= 45 || (recycledPct >= 40 && newMoneyPct < 25)) return "recycled";
  if (score >= 70 && !blockStrong) return "strong";
  return "mixed";
}

export const BAND_COPY: Record<Band, { label: string; short: string }> = {
  // Band labels describe the LEVEL (the mix right now), never the direction
  // of the flow — "Strong new demand" read as a verdict on the buying
  // happening now, while the score is a snapshot of the mix. The direction
  // lives in the trend and the momentum, and the tension line names it when
  // the two disagree.
  strong: { label: "Strong fresh mix", short: "Strong" },
  mixed: { label: "Mixed fresh and recycled", short: "Mixed" },
  recycled: { label: "Mostly recycled", short: "Recycled" },
  unknown: { label: "Not enough data", short: "No score" },
};

/**
 * The level-vs-direction tension line. Explains the headline when the band,
 * net inflow, and fresh-wallet momentum point in different directions.
 */
export function flowTension(
  band: Band,
  trendDirection: Direction,
  momentumLabel: MomentumLabel | null,
  inflowSharePct: number | null = null,
  flippingFast = false,
): string | null {
  const fading = trendDirection === "down" || momentumLabel === "declining";
  const rising = trendDirection === "up" || momentumLabel === "accelerating";
  if (inflowSharePct !== null && inflowSharePct >= 5 && momentumLabel === "declining") {
    return flippingFast
      ? "Money is still net entering, but new wallets are drying up and holders are flipping fast."
      : "Money is still net entering, but new wallets are drying up.";
  }
  if (inflowSharePct !== null && inflowSharePct <= -5 && momentumLabel === "accelerating") {
    return "Sellers still outweigh buyers overall, but new wallets are starting to step in.";
  }
  if (band === "strong" && fading && !rising)
    return "The mix is still strong, but the flow is fading.";
  if (band === "recycled" && rising && !fading)
    return "The mix is weak, but fresh buying is picking up.";
  return null;
}

function growthPhrase(growth: number | null): string {
  if (growth === null) return "holder history is not available for this token yet";
  if (Math.abs(growth) < 0.1) return `holders are basically flat (${formatPct(growth, 2)} in 7 days)`;
  if (growth > 0) return `holders are up ${formatPct(growth)} over 7 days`;
  return `holders are down ${formatPct(growth)} over 7 days`;
}

function trendCopy(delta: number, direction: Direction, newMoneyPct: number): string {
  // The trend is the fresh SHARE (percentage points of buy volume that is
  // fresh), not the fresh volume — the label names it, so it cannot be
  // confused with the momentum card's volume read.
  if (direction === "up") return `Fresh share is rising — ${Math.abs(delta).toFixed(1)} pts more than the earlier half of the window`;
  if (direction === "down") return `Fresh share is fading — ${Math.abs(delta).toFixed(1)} pts less than the earlier half of the window`;
  return newMoneyPct > 0
    ? "Fresh share is steady — the mix of fresh and recycled buying is not shifting"
    : "Fresh share is steady, but with no fresh buying to speak of";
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

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function quantile(sorted: number[], q: number): number | null {
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Executed token price for a trade: the API's per-trade price when present, else volume / tokens moved. */
function tradePrice(t: TradeRow): number | null {
  if (t.priceUsd !== null && Number.isFinite(t.priceUsd) && t.priceUsd > 0) return t.priceUsd;
  if (t.tokenAmount > 0 && t.volumeUsd > 0) return t.volumeUsd / t.tokenAmount;
  return null;
}

/**
 * The People Check, from the same trade window as the score.
 *
 * - Underwater: among wallets that bought more than they sold in the window
 *   (current holders, as far as the window can see), how many paid more than
 *   the token is worth now — those holders are waiting to sell at breakeven.
 * - Musical chairs: how long wallets hold between buying and selling.
 * - Genesis: the wallets whose first buy landed in the first hour of the
 *   window, and how many of them are still holding.
 */
export function analyzePeople(
  trades: TradeRow[],
  holders: HolderPoint[],
  priceUsd: number | null,
): PeopleCheck | null {
  if (trades.length === 0) return null;
  // Buys precede sells at equal timestamps so a same-block buy→sell flip
  // still counts as a (zero-minute) hold instead of being skipped.
  const sorted = [...trades].sort(
    (a, b) => a.ts - b.ts || (a.kind === b.kind ? 0 : a.kind === "buy" ? -1 : 1),
  );
  const windowStart = sorted[0].ts;

  interface WalletAgg {
    buyVolume: number;
    buyAmount: number;
    sellAmount: number;
    costSum: number;
    costAmountSum: number;
    firstBuyTs: number | null;
    firstSellAfterBuyTs: number | null;
  }
  const wallets = new Map<string, WalletAgg>();
  const aggFor = (wallet: string): WalletAgg => {
    let agg = wallets.get(wallet);
    if (!agg) {
      agg = {
        buyVolume: 0,
        buyAmount: 0,
        sellAmount: 0,
        costSum: 0,
        costAmountSum: 0,
        firstBuyTs: null,
        firstSellAfterBuyTs: null,
      };
      wallets.set(wallet, agg);
    }
    return agg;
  };

  let windowMinPriceUsd: number | null = null;
  let windowMaxPriceUsd: number | null = null;
  const buyPrices: number[] = [];

  for (const t of sorted) {
    const price = tradePrice(t);
    if (price !== null && price > 0) {
      if (windowMinPriceUsd === null || price < windowMinPriceUsd) windowMinPriceUsd = price;
      if (windowMaxPriceUsd === null || price > windowMaxPriceUsd) windowMaxPriceUsd = price;
      if (t.kind === "buy") buyPrices.push(price);
    }
    if (!t.wallet) continue;
    const agg = aggFor(t.wallet);
    if (t.kind === "buy") {
      agg.buyVolume += t.volumeUsd;
      agg.buyAmount += t.tokenAmount;
      if (agg.firstBuyTs === null) agg.firstBuyTs = t.ts;
      if (price !== null && t.tokenAmount > 0) {
        agg.costSum += price * t.tokenAmount;
        agg.costAmountSum += t.tokenAmount;
      }
    } else {
      agg.sellAmount += t.tokenAmount;
      if (agg.firstBuyTs !== null && agg.firstSellAfterBuyTs === null && t.ts >= agg.firstBuyTs) {
        agg.firstSellAfterBuyTs = t.ts;
      }
    }
  }
  buyPrices.sort((a, b) => a - b);
  const buyPriceP05Usd = quantile(buyPrices, 0.05);
  const buyPriceP95Usd = quantile(buyPrices, 0.95);

  // Underwater: holders (net buyers) with a known average entry price.
  let holdersCount = 0;
  let underwaterHolders = 0;
  let holdersBuyVolume = 0;
  let underwaterBuyVolume = 0;
  let wallCostSum = 0;
  let wallVolumeSum = 0;
  // The depth of the underwater read: each underwater holder's loss as a %
  // of their average entry price. The % alone is binary, so the median loss
  // is what tells a mild dip (5%) from a rout (40%).
  const underwaterLosses: number[] = [];
  const underwaterAvgBuys: number[] = [];
  // The coverage denominator: all buy volume in the window, so the card can
  // say how much of the buying the underwater read actually describes.
  const totalBuyVolumeUsd = sorted.reduce(
    (sum, t) => (t.kind === "buy" ? sum + t.volumeUsd : sum),
    0,
  );
  if (priceUsd !== null && priceUsd > 0) {
    for (const agg of wallets.values()) {
      const net = agg.buyAmount - agg.sellAmount;
      if (net <= 0 || agg.costAmountSum <= 0) continue;
      const avgBuy = agg.costSum / agg.costAmountSum;
      holdersCount += 1;
      holdersBuyVolume += agg.buyVolume;
      if (avgBuy > priceUsd) {
        underwaterHolders += 1;
        underwaterBuyVolume += agg.buyVolume;
        wallCostSum += avgBuy * agg.buyVolume;
        wallVolumeSum += agg.buyVolume;
        underwaterLosses.push(((avgBuy - priceUsd) / avgBuy) * 100);
        underwaterAvgBuys.push(avgBuy);
      }
    }
  }
  const underwaterHoldersPct = holdersCount > 0 ? (underwaterHolders / holdersCount) * 100 : null;
  const underwaterVolumePct =
    holdersBuyVolume > 0 ? (underwaterBuyVolume / holdersBuyVolume) * 100 : null;
  const breakEvenWallUsd = wallVolumeSum > 0 ? wallCostSum / wallVolumeSum : null;
  const typicalHolderPriceUsd = median(underwaterAvgBuys);
  const medianUnderwaterLossPct = median(underwaterLosses);

  // Musical chairs: median buy→sell time, and how many buyers sold after buying.
  const holdMinutes: number[] = [];
  let buyers = 0;
  let sellers = 0;
  for (const agg of wallets.values()) {
    if (agg.firstBuyTs === null) continue;
    buyers += 1;
    if (agg.firstSellAfterBuyTs !== null) {
      sellers += 1;
      holdMinutes.push((agg.firstSellAfterBuyTs - agg.firstBuyTs) / 60_000);
    }
  }
  const medianHoldMinutes = holdMinutes.length >= 3 ? median(holdMinutes) : null;
  const sellersPct = buyers > 0 ? (sellers / buyers) * 100 : null;

  // Genesis: wallets whose first buy landed in the early part of the window.
  // On multi-hour windows (>1.25h) this is the first hour (60 min); on short
  // windows (30m, 1h) it takes the first quarter (5–30 min) so it doesn't
  // label the entire window as "first-hour buyers".
  const windowHours = (sorted[sorted.length - 1].ts - windowStart) / 3_600_000;
  const genesisWindowMinutes =
    windowHours > 1.25 ? 60 : Math.max(5, Math.min(30, Math.round((windowHours * 60) / 4)));
  const genesisEnd = windowStart + genesisWindowMinutes * 60_000;
  let genesisBuyers = 0;
  let genesisStillHolding = 0;
  let genesisBuyVolumeUsd = 0;
  for (const agg of wallets.values()) {
    if (agg.firstBuyTs === null || agg.firstBuyTs > genesisEnd) continue;
    genesisBuyers += 1;
    genesisBuyVolumeUsd += agg.buyVolume;
    if (agg.buyAmount - agg.sellAmount > 0) genesisStillHolding += 1;
  }
  const genesisStillHoldingPct =
    genesisBuyers > 0 ? (genesisStillHolding / genesisBuyers) * 100 : null;

  // Is the first hour the launch hour? Holder history starts at launch, so
  // when its first point is within a day of the window start, the window
  // almost certainly starts near launch. Two guards against false positives:
  // the window must not start before the chart's first point (that means the
  // token predates the 7-day chart), and that first point must be recent, not
  // just the 7-day truncation. No holder history → do not claim it.
  const holderStarts = holders
    .filter((p) => Number.isFinite(p.ts) && Number.isFinite(p.count) && p.count > 0)
    .map((p) => p.ts);
  const minHolderTs = holderStarts.length > 0 ? Math.min(...holderStarts) : null;
  const genesisIsLaunchHour =
    genesisWindowMinutes === 60 &&
    minHolderTs !== null &&
    windowStart >= minHolderTs &&
    windowStart - minHolderTs <= 24 * 3_600_000 &&
    Date.now() - minHolderTs < 6.5 * 24 * 3_600_000;

  return {
    holdersCount,
    underwaterHoldersPct,
    underwaterVolumePct,
    holdersBuyVolumeUsd: holdersBuyVolume,
    holdersBuyVolumeSharePct:
      totalBuyVolumeUsd > 0 ? (holdersBuyVolume / totalBuyVolumeUsd) * 100 : null,
    breakEvenWallUsd,
    windowMinPriceUsd,
    windowMaxPriceUsd,
    buyPriceP05Usd,
    buyPriceP95Usd,
    typicalHolderPriceUsd,
    medianUnderwaterLossPct,
    medianHoldMinutes,
    sellersPct,
    genesisBuyers,
    genesisStillHoldingPct,
    genesisBuyVolumeUsd,
    genesisIsLaunchHour,
    genesisWindowMinutes,
  };
}

function theilSenTrend(
  bucketsUsd: number[],
): { changePct: number | null; label: MomentumLabel } | null {
  const total = bucketsUsd.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  const slopes: number[] = [];
  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) {
      slopes.push((bucketsUsd[j] - bucketsUsd[i]) / (j - i));
    }
  }
  const slope = median(slopes);
  if (slope === null) return null;
  const intercept = median(bucketsUsd.map((y, i) => y - slope * i));
  if (intercept === null) return null;
  const fittedFirst = intercept;
  const fittedLast = intercept + 3 * slope;
  const yMean = total / 4;
  const changePct =
    fittedFirst > yMean * 0.1
      ? Math.max(-100, Math.round(((fittedLast - fittedFirst) / fittedFirst) * 100) || 0)
      : fittedLast > 0
        ? null
        : 0;
  const label: MomentumLabel =
    changePct === null
      ? "accelerating"
      : changePct >= 20
        ? "accelerating"
        : changePct <= -20
          ? "declining"
          : "steady";
  return { changePct, label };
}

export function analyzeMomentum(
  trades: TradeRow[],
  firstTime: Map<string, boolean | null>,
  sellers: Set<string>,
): Momentum | null {
  const sorted = [...trades].sort((a, b) => a.ts - b.ts);
  if (sorted.length < MIN_TRADES_FOR_SCORE) return null;
  const start = sorted[0].ts;
  const end = sorted[sorted.length - 1].ts;
  const span = (end - start) / 4;
  if (!(span > 0)) return null;
  const bucketsUsd = [0, 0, 0, 0];
  const bucketsWallets: Set<string>[] = [new Set(), new Set(), new Set(), new Set()];
  const allFreshBuyers = new Set<string>();
  const freshByWallet = new Map<string, number>();
  const freshTrades: { slice: number; wallet: string; volumeUsd: number }[] = [];
  for (const t of sorted) {
    const i = Math.min(3, Math.floor((t.ts - start) / span));
    if (t.kind !== "buy" || !t.wallet) continue;
    const status = firstTime.get(t.wallet) ?? null;
    if (status === true || (status === null && !sellers.has(t.wallet))) {
      bucketsUsd[i] += t.volumeUsd;
      freshByWallet.set(t.wallet, (freshByWallet.get(t.wallet) ?? 0) + t.volumeUsd);
      freshTrades.push({ slice: i, wallet: t.wallet, volumeUsd: t.volumeUsd });
      if (status === true) {
        bucketsWallets[i].add(t.wallet);
        allFreshBuyers.add(t.wallet);
      }
    }
  }
  const totalFresh = bucketsUsd.reduce((a, b) => a + b, 0);
  const trend = theilSenTrend(bucketsUsd);
  if (!trend) return null;

  let topFreshWallet: string | null = null;
  let topFreshVol = 0;
  for (const [wallet, vol] of freshByWallet) {
    if (vol > topFreshVol) {
      topFreshVol = vol;
      topFreshWallet = wallet;
    }
  }
  const topFreshBuyerSharePct = totalFresh > 0 && topFreshWallet ? (topFreshVol / totalFresh) * 100 : null;
  const singleWalletDominated =
    topFreshBuyerSharePct !== null && topFreshBuyerSharePct >= SINGLE_WALLET_SHARE_PCT;
  let exTopChangePct: number | null = null;
  let exTopLabel: MomentumLabel | null = null;
  let exTopFreshBuyers: number | null = null;
  if (topFreshWallet && singleWalletDominated && freshByWallet.size >= 2) {
    const exBuckets = [0, 0, 0, 0];
    const exWallets = new Set<string>();
    for (const ft of freshTrades) {
      if (ft.wallet === topFreshWallet) continue;
      exBuckets[ft.slice] += ft.volumeUsd;
      if (firstTime.get(ft.wallet) === true) exWallets.add(ft.wallet);
    }
    const exTrend = theilSenTrend(exBuckets);
    if (exTrend) {
      exTopChangePct = exTrend.changePct;
      exTopLabel = exTrend.label;
      exTopFreshBuyers = exWallets.size;
    }
  }

  const totalFreshBuyers = allFreshBuyers.size;
  const thin = totalFreshBuyers < MIN_FRESH_BUYERS_FOR_STRONG;
  const canPromoteExTop =
    !thin &&
    singleWalletDominated &&
    exTopLabel !== null &&
    exTopFreshBuyers !== null &&
    exTopFreshBuyers >= MIN_FRESH_BUYERS_FOR_STRONG;
  const headlineSource: MomentumHeadlineSource = canPromoteExTop
    ? "exTop"
    : thin || singleWalletDominated
      ? "suppressed"
      : "raw";
  const effectiveLabel: MomentumLabel | null =
    headlineSource === "exTop"
      ? exTopLabel
      : headlineSource === "raw"
        ? trend.label
        : null;
  const effectiveChangePct: number | null =
    headlineSource === "exTop"
      ? exTopChangePct
      : headlineSource === "raw"
        ? trend.changePct
        : null;

  return {
    bucketsUsd,
    bucketsBuyers: bucketsWallets.map((s) => s.size),
    changePct: trend.changePct,
    label: trend.label,
    freshBuyers: totalFreshBuyers,
    thin,
    topFreshBuyerSharePct,
    exTopChangePct,
    exTopLabel,
    exTopFreshBuyers,
    headlineSource,
    effectiveChangePct,
    effectiveLabel,
  };
}

/** Net flow over a set of trades, for the wider-window context read. Null when the window has too few trades to read a flow from. */
function contextFlowOf(trades: TradeRow[], range: string): ContextFlow | null {
  if (trades.length < 10) return null;
  let buy = 0;
  let sell = 0;
  for (const t of trades) {
    if (t.kind === "buy") buy += t.volumeUsd;
    else sell += t.volumeUsd;
  }
  const turnoverUsd = buy + sell;
  const netBuyVolumeUsd = buy - sell;
  return {
    range,
    netBuyVolumeUsd,
    inflowSharePct: turnoverUsd > 0 ? (netBuyVolumeUsd / turnoverUsd) * 100 : null,
    turnoverUsd,
    trades: trades.length,
  };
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
  /**
   * wallet → number of distinct tokens it traded in the 29 days before the
   * window (excluding SOL; from its most recent 100 trades), null if the
   * activity check failed. Only the top buyers are checked (see score-service).
   */
  activity: Map<string, number | null>;
  /** Current token price in USD, for the People Check's underwater read. Null when unknown. */
  priceUsd: number | null;
  /**
   * The window the caller asked for, in hours (0.5 / 1 / 24 for the range
   * picker). Null for Live, which reads the 300 most recent trades with no
   * fixed window. Drives the coverage read and the confidence drops below.
   */
  requestedHours: number | null;
  /**
   * Trades from a wider window than the scored one, for the context net-flow
   * read. Optional: omitted (or too few) means no context line on the card.
   */
  contextTrades?: TradeRow[];
  /** The context window's label, e.g. "1h" or "24h". Required with contextTrades. */
  contextRange?: string;
}): ScoreResult {
  const trades = [...input.trades].sort((a, b) => a.ts - b.ts);
  const stats = analyzeWindow(trades);
  const growth = holderGrowth(input.holders);
  const windowStart = trades.length ? new Date(trades[0].ts).toISOString() : null;
  const windowEnd = trades.length ? new Date(trades[trades.length - 1].ts).toISOString() : null;
  const windowHours = trades.length ? (trades[trades.length - 1].ts - trades[0].ts) / 3_600_000 : 0;
  // Coverage: how much of the requested window the read actually covers. A
  // range fetch is capped at 1,000 trades, so a busy token's "24h" can be
  // its last 1.35h; a quiet token's "24h" can be even less. Live has no
  // requested window, so coverage is null there.
  const windowCoverage =
    input.requestedHours !== null && input.requestedHours > 0
      ? Math.min(1, windowHours / input.requestedHours)
      : null;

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
  let firstTimeConfirmedVolumeUsd = 0;
  let checkedBuyVolumeUsd = 0;
  let failedCheckVolumeUsd = 0;
  // Per-wallet fresh buy volume, for the concentration read: how much of the
  // fresh buying is a single wallet. Same fresh condition as the volume
  // total, so the share reconciles with firstTimeBuyVolumeUsd. The numbers
  // themselves are never capped — a whale buy is real buying pressure — but
  // the card flags it when the fresh read leans on one wallet.
  const freshBuyByWallet = new Map<string, number>();
  for (const w of buyers) if (input.firstTime.get(w) === true) firstTimeBuyers += 1;
  for (const t of trades) {
    // A trade with no signing wallet cannot be attributed: it is neither
    // fresh money nor a failed check, so it stays out of both.
    if (t.kind !== "buy" || !t.wallet) continue;
    const wasChecked = input.firstTime.has(t.wallet);
    const status = input.firstTime.get(t.wallet) ?? null;
    if (wasChecked && status === null) failedCheckVolumeUsd += t.volumeUsd;
    if (status !== null) checkedBuyVolumeUsd += t.volumeUsd;
    if (status === true) firstTimeConfirmedVolumeUsd += t.volumeUsd;
    if (status === true || (status === null && !sellers.has(t.wallet))) {
      firstTimeBuyVolumeUsd += t.volumeUsd;
      freshBuyByWallet.set(t.wallet, (freshBuyByWallet.get(t.wallet) ?? 0) + t.volumeUsd);
    }
  }
  // Only treat history as degraded when an API check actually failed or when
  // the top-120 volume-capped buyers covered less than 85% of buy volume.
  const historyDegraded =
    failedCheckVolumeUsd > 0 ||
    (stats.buyVolumeUsd > 0 && checkedBuyVolumeUsd / stats.buyVolumeUsd < 0.85);
  const topFreshVol = freshBuyByWallet.size > 0 ? Math.max(...freshBuyByWallet.values()) : 0;
  const topFreshBuyerSharePct =
    firstTimeBuyVolumeUsd > 0 && topFreshVol > 0
      ? (topFreshVol / firstTimeBuyVolumeUsd) * 100
      : null;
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
  // first-time share of buying (same definition as the score itself). Pure
  // fresh share, recent half minus earlier half — not blended with the
  // recycled share, which is a share of total volume on a different base
  // and would make the "Fresh share" label dishonest.
  let direction: Direction = "flat";
  let delta = 0;
  if (trades.length >= 10) {
    const mid = Math.floor(trades.length / 2);
    const earlierFT = firstTimeShare(trades.slice(0, mid), input.firstTime, sellers);
    const recentFT = firstTimeShare(trades.slice(mid), input.firstTime, sellers);
    if (earlierFT !== null && recentFT !== null) {
      delta = recentFT - earlierFT;
      if (delta >= 5) direction = "up";
      else if (delta <= -5) direction = "down";
    }
  }

  // The momentum is computed here (not inline in the return) because the
  // flow cap below needs its label.
  const momentum = analyzeMomentum(trades, input.firstTime, sellers);

  const hasEnoughTrades = stats.trades >= MIN_TRADES_FOR_SCORE;
  // Flow cap — a stated guardrail, not a calibrated weight. When money is
  // leaving (net outflow) AND effective fresh buying is falling (not
  // suppressed by thinness or single-wallet noise), cap the score at
  // FLOW_CAP_SCORE (49) so strong 7-day holder growth cannot make an active
  // distribution tape read almost healthy.
  const shouldCapFlow =
    hasEnoughTrades &&
    stats.netBuyVolumeUsd < 0 &&
    momentum !== null &&
    momentum.effectiveLabel === "declining";
  let flowCapped = false;
  let thinCapped = false;
  let thinCapReason: string | null = null;
  let score: number | null = null;
  let scoreRange: [number, number] | null = null;
  let fresh = freshMoneyComponent(newMoneyPct);
  let clean = cleanlinessComponent(stats.recycledPct);
  let growthScore = growthComponent(growth.pct);

  const baseConfidence: Confidence =
    stats.trades >= 100 && stats.uniqueBuyers >= 30 && growth.pct !== null
      ? "high"
      : stats.trades >= 30 && stats.uniqueBuyers >= 10
        ? "medium"
        : "low";
  const CONFIDENCE_ORDER: Confidence[] = ["low", "medium", "high"];
  let confidenceIdx = CONFIDENCE_ORDER.indexOf(baseConfidence);
  if (historyDegraded) confidenceIdx = Math.max(0, confidenceIdx - 1);
  if (windowCoverage !== null && windowCoverage < 0.5)
    confidenceIdx = Math.max(0, confidenceIdx - 1);
  if (windowHours < 1) confidenceIdx = Math.max(0, confidenceIdx - 1);
  if (momentum !== null && momentum.thin) confidenceIdx = Math.max(0, confidenceIdx - 1);

  const singleWalletDriven =
    topFreshBuyerSharePct !== null && topFreshBuyerSharePct >= SINGLE_WALLET_SHARE_PCT;
  const thinFreshSample =
    firstTimeBuyers < MIN_FRESH_BUYERS_FOR_STRONG ||
    (momentum !== null && momentum.thin);
  const blockStrong =
    confidenceIdx === 0 || singleWalletDriven || thinFreshSample;

  let exTopScore: number | null = null;
  if (singleWalletDriven && topFreshVol > 0) {
    const remainingBuyVol = Math.max(0, stats.buyVolumeUsd - topFreshVol);
    const remainingFreshVol = Math.max(0, firstTimeBuyVolumeUsd - topFreshVol);
    const newMoneyPctExTop =
      remainingBuyVol > 0
        ? (remainingFreshVol / remainingBuyVol) * 100
        : buyers.size > 1
          ? (Math.max(0, firstTimeBuyers - 1) / (buyers.size - 1)) * 100
          : 0;
    let rawExTop =
      0.45 * freshMoneyComponent(newMoneyPctExTop) + 0.3 * clean + 0.25 * growthScore;
    if (input.top10Pct !== null) rawExTop -= Math.max(0, input.top10Pct - 60) * 0.3;
    exTopScore = Math.round(clamp(rawExTop, 0, 100));
  }

  const computeRange = (centerScore: number, upperCap: number): [number, number] => {
    const halfWidth =
      stats.trades <= 30
        ? 15
        : stats.trades < 100
          ? 15 - ((stats.trades - 30) / 70) * 10
          : stats.trades < 300
            ? 5 - ((stats.trades - 100) / 200) * 3
            : 2;
    const wideHalf = halfWidth + (momentum !== null && momentum.thin ? 5 : 0);
    let lo = clamp(centerScore - wideHalf, 0, 100);
    const hi = clamp(centerScore + wideHalf, 0, upperCap);
    if (historyDegraded) {
      const newMoneyPctPess =
        stats.buyVolumeUsd > 0
          ? (firstTimeConfirmedVolumeUsd / stats.buyVolumeUsd) * 100
          : buyers.size > 0
            ? (firstTimeBuyers / buyers.size) * 100
            : 0;
      let rawPess = 0.45 * freshMoneyComponent(newMoneyPctPess) + 0.3 * clean + 0.25 * growthScore;
      if (input.top10Pct !== null) rawPess -= Math.max(0, input.top10Pct - 60) * 0.3;
      lo = Math.min(lo, Math.round(clamp(rawPess, 0, 100)));
    }
    return [Math.round(lo), Math.round(hi)];
  };

  let rangeTooWide = false;
  let withheldRange: [number, number] | null = null;
  // Set when the point score is withheld but the whole uncertainty range
  // sits inside one band: the verdict is unambiguous, so the card shows the
  // range and that band instead of blanking (see the withholding test).
  let rangeOnlyBand: Band | null = null;

  if (hasEnoughTrades) {
    let raw = 0.45 * fresh + 0.3 * clean + 0.25 * growthScore;
    if (input.top10Pct !== null) raw -= Math.max(0, input.top10Pct - 60) * 0.3;
    score = Math.round(clamp(raw, 0, 100));
    if (shouldCapFlow && score > FLOW_CAP_SCORE) {
      score = FLOW_CAP_SCORE;
      flowCapped = true;
    }

    const rawRange = computeRange(score, flowCapped ? FLOW_CAP_SCORE : 100);
    const rawWidth = rawRange[1] - rawRange[0];
    const lowConfTooThin =
      confidenceIdx === 0 &&
      (rawWidth >= LOW_CONF_MAX_RANGE_WIDTH || firstTimeBuyers < 8);

    if (rawWidth >= MAX_SCORE_RANGE_WIDTH || lowConfTooThin) {
      // Withhold on ambiguity, not on a fresh-buyer count. On an established
      // token "almost nobody is new" is the answer, not missing data: if the
      // entire range falls inside one band (and the window clears a hard
      // minimum of trades and buyers), show the range and that band with the
      // Low confidence badge. Only a range that straddles bands — or a window
      // below the hard minimum — stays "Too thin to score".
      const loBand = bandFor(rawRange[0], stats.recycledPct, newMoneyPct, blockStrong);
      const hiBand = bandFor(rawRange[1], stats.recycledPct, newMoneyPct, blockStrong);
      if (loBand === hiBand && stats.trades >= 50 && stats.uniqueBuyers >= 10) {
        rangeOnlyBand = loBand;
        score = null;
        scoreRange = rawRange;
        flowCapped = false;
        confidenceIdx = 0;
      } else {
        rangeTooWide = true;
        withheldRange = rawRange;
        score = null;
        scoreRange = null;
        flowCapped = false;
        confidenceIdx = 0;
      }
    } else if (!flowCapped && blockStrong && score > THIN_CAP_SCORE) {
      score = THIN_CAP_SCORE;
      thinCapped = true;
      if (singleWalletDriven && thinFreshSample) {
        thinCapReason = `one wallet is ${formatSharePct(topFreshBuyerSharePct!)} of fresh buying across ${firstTimeBuyers} fresh buyer${firstTimeBuyers === 1 ? "" : "s"}`;
      } else if (singleWalletDriven) {
        thinCapReason = `one wallet is ${formatSharePct(topFreshBuyerSharePct!)} of fresh buying`;
      } else if (thinFreshSample) {
        thinCapReason = `only ${firstTimeBuyers} fresh buyer${firstTimeBuyers === 1 ? "" : "s"} bought in this window`;
      } else {
        thinCapReason = "data confidence is low";
      }
      const [baseLo, hi] = computeRange(score, THIN_CAP_SCORE);
      // Avoid a fake-narrow 3-point range caused by clamping hi at 65:
      // pull lo down to the counterfactual ex-top score and enforce a minimum
      // uncertainty spread below the cap.
      const minSpread = singleWalletDriven ? 15 : 12;
      const widenedLo = Math.max(
        0,
        Math.min(baseLo, exTopScore ?? baseLo, hi - minSpread),
      );
      scoreRange = [widenedLo, hi];
    } else if (!flowCapped && blockStrong) {
      const [baseLo, hi] = computeRange(score, THIN_CAP_SCORE);
      const widenedLo = singleWalletDriven
        ? Math.max(0, Math.min(baseLo, exTopScore ?? baseLo, hi - 15))
        : baseLo;
      scoreRange = [widenedLo, hi];
    } else {
      scoreRange = rawRange;
    }
  }

  // Prevent a "High confidence" badge when fresh share is low (<25%) and
  // effective fresh volume momentum is actively declining, or when capped /
  // single-wallet-dominated (so the ring displays the honest widened range).
  const lowFreshFading =
    newMoneyPct < 25 &&
    momentum !== null &&
    momentum.effectiveLabel === "declining";
  if ((flowCapped || lowFreshFading || thinCapped || singleWalletDriven) && confidenceIdx === 2) {
    confidenceIdx = 1;
  }
  const confidence = CONFIDENCE_ORDER[confidenceIdx];

  let story: string;
  if (stats.trades === 0) {
    story = `No ${input.symbol} trades above $${MIN_TRADE_SIZE_USD} have been recorded in CoinGecko's recent window, so there is no fresh activity to score yet.`;
  } else if (!hasEnoughTrades) {
    story = `Only ${stats.trades} ${input.symbol} trades above $${MIN_TRADE_SIZE_USD} landed in the last ${formatWindow(windowHours)}, which is too thin to score honestly — the picture here leans on holder data alone.`;
  } else if (rangeTooWide && withheldRange !== null) {
    story =
      `${input.symbol} turned over ${formatUsdCompact(stats.totalVolumeUsd)} across ${stats.trades} trades over the last ${formatWindow(windowHours)}, ` +
      `but with ${firstTimeBuyers} fresh buyer${firstTimeBuyers === 1 ? "" : "s"} and an uncertainty range of ${withheldRange[0]}–${withheldRange[1]}, the read is too thin to score honestly.`;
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

  const band =
    rangeOnlyBand ?? bandFor(score, stats.recycledPct, newMoneyPct, blockStrong);
  const bandLabel = rangeTooWide
    ? "Too thin to score"
    : rangeOnlyBand !== null
      ? BAND_COPY[rangeOnlyBand].label
      : band === "recycled" && score !== null && score >= 40
      ? "Heavy round-trip"
      : band === "mixed" && singleWalletDriven
        ? "Single-wallet driven"
        : thinCapped
          ? thinFreshSample || confidence === "low"
            ? "Thin fresh sample"
            : "Narrow fresh base"
          : BAND_COPY[band].label;

  return {
    score,
    band,
    bandLabel,
    trend: { direction, delta, label: trendCopy(delta, direction, newMoneyPct) },
    metrics: {
      ...stats,
      newMoneyPct,
      firstTimeBuyers,
      firstTimeBuyVolumeUsd,
      historyDegraded,
      topFreshBuyerSharePct,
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
    people: analyzePeople(trades, input.holders, input.priceUsd),
    momentum,
    scoreRange,
    flowCapped,
    thinCapped,
    thinCapReason,
    smartMoney: analyzeSmartMoney(trades, input.activity),
    requestedHours: input.requestedHours,
    // The context must actually be wider than the scored window: Live reads
    // the 300 most recent trades, which on a quiet token can span many
    // hours, and then a 1h context would be narrower, not wider.
    context:
      input.contextTrades &&
      input.contextRange &&
      !(input.requestedHours === null && windowHours >= 1)
        ? contextFlowOf(input.contextTrades, input.contextRange)
        : null,
  };
}
