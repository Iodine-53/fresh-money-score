import {
  ApiError,
  getCoinMarket,
  getHoldersChart,
  getTokenInfo,
  getTopHolders,
  getTrades,
  type TokenInfo,
} from "./coingecko";
import { buildScore, type ScoreResult } from "./score";

export interface TokenScorePayload {
  token: TokenInfo;
  score: ScoreResult;
  computedAt: string;
}

/**
 * One token → one honest score. Every number comes from the CoinGecko Onchain
 * API: token trades (wallet-level), the 7-day holders chart and top holders,
 * plus the Coins API for the 24h price change shown on the card.
 */
export async function scoreToken(address: string): Promise<TokenScorePayload> {
  const token = await getTokenInfo(address);

  const [trades, holders, top, market] = await Promise.all([
    getTrades(address),
    getHoldersChart(address, 7),
    getTopHolders(address),
    token.coingeckoCoinId ? getCoinMarket(token.coingeckoCoinId) : Promise.resolve(null),
  ]);

  if (market) {
    token.change24hPct = market.change24hPct;
    token.marketCapUsd = token.marketCapUsd ?? market.marketCapUsd;
    token.volume24hUsd = token.volume24hUsd ?? market.volume24hUsd;
    token.imageUrl = token.imageUrl ?? market.imageUrl;
    token.priceUsd = token.priceUsd ?? market.priceUsd;
  }

  const score = buildScore({
    trades,
    holders,
    top10Pct: top.top10Pct,
    symbol: token.symbol,
  });

  return { token, score, computedAt: new Date().toISOString() };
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
