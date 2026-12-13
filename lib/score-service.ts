import {
  ApiError,
  SMART_MONEY_CAP,
  checkFirstTimeBuyers,
  checkWalletActivity,
  getCoinMarket,
  getHoldersChart,
  getOldestPoolCreatedAt,
  getPoolOhlcv,
  getTokenInfo,
  getTopHolders,
  getTrades,
  getTradesRange,
  olderIsoTimestamp,
  type OhlcvCandle,
  type OhlcvTimeframe,
  type TokenInfo,
  type TradeRow,
} from "./coingecko";
import {
  SINGLE_WALLET_SHARE_PCT,
  SMART_MONEY_MIN_TOKENS,
  buildScore,
  type ScoreResult,
} from "./score";

/**
 * The trade window the score reads. "live" is the default: the 300 most
 * recent trades of at least $100, whatever span that covers. The others read
 * a fixed lookback via the trades/range endpoint instead. 30 days is the
 * longest window the CoinGecko range endpoint allows per call, so there is
 * no 1y option — a year would need a dozen chained calls for little signal.
 */
export type RangeKey = "live" | "30m" | "1h" | "24h";

export const RANGE_MS: Record<Exclude<RangeKey, "live">, number> = {
  "30m": 30 * 60_000,
  "1h": 60 * 60_000,
  "24h": 24 * 60 * 60_000,
};

/** Unknown or missing values fall back to "live" rather than failing the score. */
export function parseRange(value: string | null): RangeKey {
  return value === "30m" || value === "1h" || value === "24h" ? value : "live";
}

export type BuyMarkerKind = "recycled" | "new" | "experienced" | "unclassified";

export interface BuyMarker {
  ts: number;
  priceUsd: number;
  volumeUsd: number;
  wallet: string;
  kind: BuyMarkerKind;
}

export interface MomentumChartData {
  poolAddress: string | null;
  timeframe: OhlcvTimeframe;
  aggregate: number;
  granularityLabel: string;
  intervalMs: number;
  windowStartMs: number;
  windowEndMs: number;
  candles: OhlcvCandle[];
  markers: BuyMarker[];
  topBuyerSharePct: number | null;
  dominantWalletFlag: boolean;
}

export interface TokenScorePayload {
  token: TokenInfo;
  score: ScoreResult;
  momentumChart: MomentumChartData | null;
  computedAt: string;
}

interface GranularitySpec {
  timeframe: OhlcvTimeframe;
  aggregate: number;
  granularityLabel: string;
  intervalMs: number;
}

export function chooseOhlcvGranularity(windowMs: number): GranularitySpec {
  if (windowMs <= 8 * 60_000) {
    return { timeframe: "second", aggregate: 15, granularityLabel: "15s", intervalMs: 15_000 };
  }
  if (windowMs <= 90 * 60_000) {
    return { timeframe: "minute", aggregate: 1, granularityLabel: "1m", intervalMs: 60_000 };
  }
  if (windowMs <= 6 * 3_600_000) {
    return { timeframe: "minute", aggregate: 5, granularityLabel: "5m", intervalMs: 5 * 60_000 };
  }
  if (windowMs <= 24 * 3_600_000) {
    return { timeframe: "minute", aggregate: 15, granularityLabel: "15m", intervalMs: 15 * 60_000 };
  }
  if (windowMs <= 72 * 3_600_000) {
    return { timeframe: "hour", aggregate: 1, granularityLabel: "1h", intervalMs: 3_600_000 };
  }
  return { timeframe: "hour", aggregate: 4, granularityLabel: "4h", intervalMs: 4 * 3_600_000 };
}

function tradePriceUsd(t: TradeRow): number | null {
  if (t.priceUsd !== null && Number.isFinite(t.priceUsd) && t.priceUsd > 0) return t.priceUsd;
  if (t.tokenAmount > 0 && t.volumeUsd > 0) return t.volumeUsd / t.tokenAmount;
  return null;
}

async function buildMomentumChart(input: {
  trades: TradeRow[];
  firstTime: Map<string, boolean | null>;
  activity: Map<string, number | null>;
  tokenAddress: string;
  poolAddress: string | null;
}): Promise<MomentumChartData | null> {
  if (input.trades.length === 0) return null;
  const sorted = [...input.trades].sort((a, b) => a.ts - b.ts);
  const windowStartMs = sorted[0].ts;
  const windowEndMs = sorted[sorted.length - 1].ts;
  const windowMs = Math.max(0, windowEndMs - windowStartMs);

  const buyVolumeByWallet = new Map<string, number>();
  const sellers = new Set<string>();
  let totalBuyVolumeUsd = 0;

  for (const t of sorted) {
    if (t.kind === "buy") {
      totalBuyVolumeUsd += t.volumeUsd;
      if (t.wallet) {
        buyVolumeByWallet.set(t.wallet, (buyVolumeByWallet.get(t.wallet) ?? 0) + t.volumeUsd);
      }
    } else if (t.wallet) {
      sellers.add(t.wallet);
    }
  }

  const rankedBuyers = [...buyVolumeByWallet.entries()].sort((a, b) => b[1] - a[1]);
  const top20Buyers = new Set(rankedBuyers.slice(0, SMART_MONEY_CAP).map(([wallet]) => wallet));
  const topBuyerSharePct =
    totalBuyVolumeUsd > 0 && rankedBuyers.length > 0
      ? (rankedBuyers[0][1] / totalBuyVolumeUsd) * 100
      : null;
  const dominantWalletFlag =
    topBuyerSharePct !== null && topBuyerSharePct >= SINGLE_WALLET_SHARE_PCT;

  const markers: BuyMarker[] = [];
  for (const t of sorted) {
    if (t.kind !== "buy") continue;
    const priceUsd = tradePriceUsd(t);
    if (priceUsd === null || !(priceUsd > 0)) continue;

    let kind: BuyMarkerKind = "unclassified";
    if (t.wallet && top20Buyers.has(t.wallet)) {
      if (sellers.has(t.wallet)) {
        kind = "recycled";
      } else if (input.firstTime.get(t.wallet) === true) {
        kind = "new";
      } else {
        const distinctTokens = input.activity.get(t.wallet) ?? null;
        if (distinctTokens !== null && distinctTokens >= SMART_MONEY_MIN_TOKENS) {
          kind = "experienced";
        }
      }
    }

    markers.push({
      ts: t.ts,
      priceUsd,
      volumeUsd: t.volumeUsd,
      wallet: t.wallet,
      kind,
    });
  }

  let spec = chooseOhlcvGranularity(windowMs);
  let candles: OhlcvCandle[] = [];

  if (input.poolAddress) {
    const fetchCandlesFor = async (candidate: GranularitySpec): Promise<OhlcvCandle[]> => {
      const beforeTimestampSec =
        Math.ceil(windowEndMs / 1000) + Math.ceil(candidate.intervalMs / 1000);
      const limit = Math.min(
        1000,
        Math.max(12, Math.ceil(Math.max(windowMs, candidate.intervalMs) / candidate.intervalMs) + 4),
      );
      const raw = await getPoolOhlcv(input.poolAddress!, input.tokenAddress, {
        timeframe: candidate.timeframe,
        aggregate: candidate.aggregate,
        beforeTimestampSec,
        limit,
        includeEmpty: true,
      });
      return raw.filter(
        (c) => c.ts + candidate.intervalMs >= windowStartMs && c.ts <= windowEndMs,
      );
    };

    try {
      candles = await fetchCandlesFor(spec);
    } catch {
      candles = [];
    }

    if (candles.length === 0 && spec.timeframe === "second") {
      const fallbackSpec: GranularitySpec = {
        timeframe: "minute",
        aggregate: 1,
        granularityLabel: "1m",
        intervalMs: 60_000,
      };
      try {
        const fallbackCandles = await fetchCandlesFor(fallbackSpec);
        if (fallbackCandles.length > 0) {
          candles = fallbackCandles;
          spec = fallbackSpec;
        }
      } catch {
        candles = [];
      }
    }
  }

  return {
    poolAddress: input.poolAddress,
    timeframe: spec.timeframe,
    aggregate: spec.aggregate,
    granularityLabel: spec.granularityLabel,
    intervalMs: spec.intervalMs,
    windowStartMs,
    windowEndMs,
    candles,
    markers,
    topBuyerSharePct,
    dominantWalletFlag,
  };
}

/**
 * One token → one honest score. Every number comes from the CoinGecko Onchain
 * API: token trades (wallet-level), the 7-day holders chart and top holders,
 * plus the Coins API for the 24h price change shown on the card. "New money"
 * is checked against each buyer wallet's 29-day trade history, so a wallet
 * that has traded the token before does not count as fresh demand. The range
 * only changes which trades are read — holder growth always uses the 7-day
 * chart, and the card shows the actual window covered, which for a hot token
 * on 24h is shorter than a day because the range fetch is capped.
 */
export async function scoreToken(
  address: string,
  range: RangeKey = "live",
  options: { includeChart?: boolean } = {},
): Promise<TokenScorePayload> {
  const token = await getTokenInfo(address);

  // The wider-window context: a short window can flip on one burst rolling
  // in or out, so the card shows the net flow over a longer lookback beside
  // it. Live and 30m read against 1h, 1h against 24h, and 24h has no wider
  // window. The fetch is best-effort — if it fails, the card simply omits
  // the context line rather than failing the score.
  const contextRange: Exclude<RangeKey, "live"> | null =
    range === "live" || range === "30m" ? "1h" : range === "1h" ? "24h" : null;

  const [trades, holders, top, market, contextTrades, oldestPoolFromPools] = await Promise.all([
    range === "live"
      ? getTrades(address)
      : getTradesRange(address, Date.now() - RANGE_MS[range], Date.now()),
    getHoldersChart(address, 7),
    getTopHolders(address),
    token.coingeckoCoinId ? getCoinMarket(token.coingeckoCoinId) : Promise.resolve(null),
    contextRange
      ? getTradesRange(address, Date.now() - RANGE_MS[contextRange], Date.now()).catch(
          () => [] as TradeRow[],
        )
      : Promise.resolve([] as TradeRow[]),
    getOldestPoolCreatedAt(address),
  ]);

  token.oldestPoolCreatedAt = olderIsoTimestamp(token.oldestPoolCreatedAt, oldestPoolFromPools);

  if (market) {
    token.change24hPct = market.change24hPct;
    token.marketCapUsd = token.marketCapUsd ?? market.marketCapUsd;
    token.volume24hUsd = token.volume24hUsd ?? market.volume24hUsd;
    token.imageUrl = token.imageUrl ?? market.imageUrl;
    token.priceUsd = token.priceUsd ?? market.priceUsd;
  }

  // The two wallet-history reads are independent, so they run together: the
  // 29-day first-time check (up to 120 buyers) and the cross-token activity
  // check for the smart-money read (top 20 buyers).
  const [firstTime, activity] = await Promise.all([
    firstTimeFor(trades, address),
    activityFor(trades),
  ]);

  const score = buildScore({
    trades,
    holders,
    top10Pct: top.top10Pct,
    symbol: token.symbol,
    firstTime,
    activity,
    priceUsd: token.priceUsd,
    requestedHours: range === "live" ? null : RANGE_MS[range] / 3_600_000,
    contextTrades,
    contextRange: contextRange ?? undefined,
  });

  const tooThinToScore =
    score.bandLabel === "Too thin to score" ||
    (score.score === null && score.scoreRange === null);

  const momentumChart =
    options.includeChart && score.momentum !== null && !tooThinToScore
      ? await buildMomentumChart({
          trades,
          firstTime,
          activity,
          tokenAddress: address,
          poolAddress: token.topPoolAddress ?? null,
        })
      : null;

  return { token, score, momentumChart, computedAt: new Date().toISOString() };
}

/** First-time map for the window's buyers, keyed by wallet. Empty when there is nothing to check. */
async function firstTimeFor(trades: TradeRow[], address: string): Promise<Map<string, boolean | null>> {
  if (trades.length === 0) return new Map();
  const windowStartMs = Math.min(...trades.map((t) => t.ts));
  if (!Number.isFinite(windowStartMs)) return new Map();
  // Biggest buyers first: the score is volume-weighted, so the wallets that
  // matter most get checked first. Beyond the cap, wallets stay unknown and
  // fall back to the in-window read in buildScore.
  const buyVolumeByWallet = new Map<string, number>();
  for (const t of trades) {
    if (t.kind === "buy" && t.wallet) {
      buyVolumeByWallet.set(t.wallet, (buyVolumeByWallet.get(t.wallet) ?? 0) + t.volumeUsd);
    }
  }
  const buyers = [...buyVolumeByWallet.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([wallet]) => wallet);
  const checked = await checkFirstTimeBuyers(buyers.slice(0, 120), address, windowStartMs);
  return checked;
}

/** Activity map for the smart-money read: the top 20 buyers by volume. Empty when there is nothing to check. */
async function activityFor(trades: TradeRow[]): Promise<Map<string, number | null>> {
  if (trades.length === 0) return new Map();
  const windowStartMs = Math.min(...trades.map((t) => t.ts));
  if (!Number.isFinite(windowStartMs)) return new Map();
  const buyVolumeByWallet = new Map<string, number>();
  for (const t of trades) {
    if (t.kind === "buy" && t.wallet) {
      buyVolumeByWallet.set(t.wallet, (buyVolumeByWallet.get(t.wallet) ?? 0) + t.volumeUsd);
    }
  }
  const buyers = [...buyVolumeByWallet.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([wallet]) => wallet);
  return checkWalletActivity(buyers.slice(0, SMART_MONEY_CAP), windowStartMs);
}

/** Same as scoreToken but never throws: used by "My Bag" so one thin coin cannot break the page. */
export async function scoreTokenSafe(address: string): Promise<TokenScorePayload | { error: string }> {
  try {
    return await scoreToken(address);
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    return { error: "CoinGecko data for this token is unavailable right now." };
  }
}
