/**
 * Thin server-side client for the CoinGecko Onchain API (Analyst plan).
 *
 * The API key is read from process.env.COINGECKO_API_KEY and is never sent to
 * the browser: every call in this file runs inside a Next.js route handler.
 */

const BASE = "https://pro-api.coingecko.com/api/v3";

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function apiKey(): string {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) {
    throw new ApiError(500, "missing_api_key", "COINGECKO_API_KEY is not configured on the server.");
  }
  return key;
}

async function cgGet<T>(
  path: string,
  params: Record<string, string | number | undefined> = {},
  revalidate = 60,
): Promise<T> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  }

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      headers: { "x-cg-pro-api-key": apiKey(), accept: "application/json" },
      next: { revalidate },
    });
  } catch {
    throw new ApiError(502, "network_error", "Could not reach CoinGecko.");
  }

  if (res.status === 401 || res.status === 403) {
    throw new ApiError(res.status, "unauthorized", "CoinGecko rejected the API key for this plan.");
  }
  if (res.status === 404) {
    throw new ApiError(404, "not_found", "CoinGecko has no record for that address on Solana.");
  }
  if (res.status === 429) {
    throw new ApiError(429, "rate_limited", "CoinGecko rate limit reached. Try again in a moment.");
  }
  if (!res.ok) {
    throw new ApiError(res.status, "upstream_error", `CoinGecko returned ${res.status}.`);
  }
  return (await res.json()) as T;
}

/* ------------------------------------------------------------------ types */

export interface TokenInfo {
  address: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
  priceUsd: number | null;
  change24hPct?: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  totalSupply: number | null;
  /** Total reserves across the token's pools, in USD — the depth a seller sells into. Null when CoinGecko does not report it. */
  liquidityUsd: number | null;
  /** ISO timestamp of the token's oldest known liquidity pool (`pool_created_at`). Null when unavailable. */
  oldestPoolCreatedAt?: string | null;
  /** Primary pool address from `top_pools` (used for pool OHLCV candlesticks). Null when unavailable. */
  topPoolAddress?: string | null;
}

export interface TradeRow {
  kind: "buy" | "sell";
  ts: number;
  wallet: string;
  volumeUsd: number;
  poolDex: string;
  anomalous: boolean;
  /**
   * Token price in USD at this trade: price_to_in_usd for buys (the token is
   * what the trader receives), price_from_in_usd for sells (the token is what
   * the trader sends). Null when the API omits it.
   */
  priceUsd: number | null;
  /**
   * Tokens moved: received on a buy, sent on a sell. 0 when the API omits it.
   * Used to work out whether a wallet still holds the token (bought more
   * than it sold) and its average entry price.
   */
  tokenAmount: number;
}

export interface HolderPoint {
  ts: number;
  count: number;
}

export interface TopHoldersData {
  top10Pct: number | null;
  holders: { rank: number; address: string; label: string | null; percentage: number }[];
}

export interface WalletHolding {
  address: string;
  symbol: string;
  name: string;
  tokenType: string;
  balance: number;
  priceUsd: number | null;
  valueUsd: number;
  change24hPct: number | null;
  coingeckoCoinId: string | null;
}

export interface WalletBalances {
  wallet: string;
  totalValueUsd: number;
  totalHoldings: number;
  holdings: WalletHolding[];
}

export interface PoolToken {
  address: string;
  symbol: string;
  name: string;
  priceUsd: number | null;
  change24hPct: number | null;
  volume24hUsd: number | null;
  poolAddress: string;
}

/* ------------------------------------------------------------------ toast */

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/* -------------------------------------------------------------- endpoints */

export function earliestPoolCreatedAt(
  pools: Array<{ attributes?: Record<string, unknown> }> | undefined,
  nowMs = Date.now(),
): string | null {
  if (!pools || pools.length === 0) return null;
  let oldestMs: number | null = null;
  for (const pool of pools) {
    const raw = pool?.attributes?.pool_created_at;
    if (typeof raw !== "string" || !raw) continue;
    const ts = Date.parse(raw);
    if (!Number.isFinite(ts) || ts <= 0 || ts > nowMs + 60_000) continue;
    if (oldestMs === null || ts < oldestMs) oldestMs = ts;
  }
  return oldestMs === null ? null : new Date(oldestMs).toISOString();
}

export function olderIsoTimestamp(a: string | null | undefined, b: string | null | undefined): string | null {
  const ta = a ? Date.parse(a) : NaN;
  const tb = b ? Date.parse(b) : NaN;
  const validA = Number.isFinite(ta);
  const validB = Number.isFinite(tb);
  if (validA && validB) return ta <= tb ? new Date(ta).toISOString() : new Date(tb).toISOString();
  if (validA) return new Date(ta).toISOString();
  if (validB) return new Date(tb).toISOString();
  return null;
}

/** GET /onchain/networks/solana/tokens/{address} */
export async function getTokenInfo(address: string): Promise<TokenInfo> {
  const body = await cgGet<{
    data: {
      attributes: Record<string, unknown>;
      relationships?: { top_pools?: { data?: Array<{ id?: string }> } };
    };
    included?: Array<{ id?: string; type?: string; attributes?: Record<string, unknown> }>;
  }>(`/onchain/networks/solana/tokens/${address}`, { include: "top_pools" }, 60);

  const a = body.data.attributes as Record<string, any>;
  const includedPools = (body.included ?? []).filter((item) => item.type === "pool");
  const topPoolRefId = body.data.relationships?.top_pools?.data?.[0]?.id;
  const matchedTopPool =
    (topPoolRefId ? includedPools.find((p) => p.id === topPoolRefId) : undefined) ??
    includedPools[0];
  const rawPoolAddr =
    str(matchedTopPool?.attributes?.address) ??
    (topPoolRefId ? topPoolRefId.replace(/^solana_/, "") : null) ??
    (matchedTopPool?.id ? matchedTopPool.id.replace(/^solana_/, "") : null);

  return {
    address,
    name: String(a.name ?? "Unknown token"),
    symbol: String(a.symbol ?? "?"),
    imageUrl: str(a.image_url),
    coingeckoCoinId: str(a.coingecko_coin_id),
    priceUsd: num(a.price_usd),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    volume24hUsd: num(a.volume_usd?.h24),
    totalSupply: num(a.normalized_total_supply ?? a.total_supply),
    liquidityUsd: num(a.total_reserve_in_usd),
    oldestPoolCreatedAt: earliestPoolCreatedAt(includedPools),
    topPoolAddress: rawPoolAddr,
  };
}

/**
 * GET /onchain/networks/solana/tokens/{address}/pools?page=1
 *
 * Returns the earliest `pool_created_at` among up to 20 top pools for the
 * token, or null if unavailable / the lookup fails.
 */
export async function getOldestPoolCreatedAt(address: string): Promise<string | null> {
  try {
    const body = await cgGet<{
      data?: Array<{ attributes?: Record<string, unknown> }>;
    }>(`/onchain/networks/solana/tokens/${address}/pools`, { page: 1 }, 300);
    return earliestPoolCreatedAt(body.data);
  } catch {
    return null;
  }
}

/** GET /onchain/networks/solana/tokens/multi/{addresses} — one call for many tokens. */export async function getTokensMulti(addresses: string[]): Promise<Map<string, TokenInfo>> {
  const out = new Map<string, TokenInfo>();
  if (addresses.length === 0) return out;

  try {
    const body = await cgGet<{ data?: { attributes: Record<string, any> }[] }>(
      `/onchain/networks/solana/tokens/multi/${addresses.join(",")}`,
      {},
      120,
    );
    for (const item of body.data ?? []) {
      const a = item.attributes as Record<string, any>;
      const address = String(a.address ?? "");
      if (!address) continue;
      out.set(address, {
        address,
        name: String(a.name ?? "Unknown token"),
        symbol: String(a.symbol ?? "?"),
        imageUrl: str(a.image_url),
        coingeckoCoinId: str(a.coingecko_coin_id),
        priceUsd: num(a.price_usd),
        fdvUsd: num(a.fdv_usd),
        marketCapUsd: num(a.market_cap_usd),
        volume24hUsd: num(a.volume_usd?.h24),
        totalSupply: num(a.normalized_total_supply ?? a.total_supply),
        liquidityUsd: num(a.total_reserve_in_usd),
        oldestPoolCreatedAt: null,
        topPoolAddress: null,
      });
    }
  } catch (err) {
    // Icons are cosmetic; a multi lookup failure should not break the bag view.
    if (!(err instanceof ApiError)) throw err;
  }
  return out;
}

/**
 * One trade row from the token-trades endpoints (live and range share the
 * same attribute shape). Returns null for a row with an unusable timestamp —
 * a bad timestamp would poison every downstream time computation (window
 * start, history range), so the row is dropped instead of carried as NaN.
 * Typed explicitly so `kind` stays "buy" | "sell": an untyped map callback
 * widens it to string and fails the build (see the b397e21 fix).
 */
function parseTradeRow(row: Record<string, any>): TradeRow | null {
  const a = row.attributes as Record<string, any>;
  const isBuy = a.kind !== "sell";
  const ts = Date.parse(a.block_timestamp);
  if (!Number.isFinite(ts)) return null;
  return {
    kind: isBuy ? "buy" : "sell",
    ts,
    wallet: String(a.tx_from_address ?? ""),
    volumeUsd: num(a.volume_in_usd) ?? 0,
    poolDex: String(a.pool_dex ?? ""),
    anomalous: Boolean(a.is_anomalous),
    priceUsd: num(isBuy ? a.price_to_in_usd : a.price_from_in_usd),
    tokenAmount: num(isBuy ? a.to_token_amount : a.from_token_amount) ?? 0,
  };
}

/**
 * GET /onchain/networks/solana/tokens/{address}/trades
 *
 * CoinGecko returns at most the 300 most recent trades. Filtering to trades of
 * at least $100 stretches that window from minutes to hours (up to ~1 day for
 * mid-cap tokens), which is what the wallet-based wash signal needs.
 */
export async function getTrades(address: string, minVolumeUsd = 100): Promise<TradeRow[]> {
  const body = await cgGet<{ data?: Record<string, any>[] }>(
    `/onchain/networks/solana/tokens/${address}/trades`,
    { trade_volume_in_usd_greater_than: minVolumeUsd },
    60,
  );
  const rows = body.data ?? [];
  return rows.map(parseTradeRow).filter((t): t is TradeRow => t !== null);
}

const MAX_RANGE_TRADES = 1000;
const RANGE_PAGE_SIZE = 300;

/**
 * GET /onchain/networks/solana/tokens/{address}/trades/range
 *
 * Trades inside an absolute window. The endpoint caps a window at 30 days
 * per call and pages with `meta.next_cursor` (per_page up to 300). A hot
 * token can do thousands of trades in a day, so the fetch stops at
 * MAX_RANGE_TRADES and the score reads the most recent trades in the range
 * — the card always shows the actual window covered, never the requested
 * range as if it were complete.
 */
export async function getTradesRange(
  address: string,
  fromMs: number,
  toMs: number,
  minVolumeUsd = 100,
  maxTrades = MAX_RANGE_TRADES,
): Promise<TradeRow[]> {
  const from = new Date(fromMs).toISOString().slice(0, 16);
  const to = new Date(toMs).toISOString().slice(0, 16);
  const out: TradeRow[] = [];
  let cursor: string | undefined;
  do {
    const body = await cgGet<{
      data?: Record<string, any>[];
      meta?: { next_cursor?: string | null };
    }>(
      `/onchain/networks/solana/tokens/${address}/trades/range`,
      {
        trade_volume_in_usd_greater_than: minVolumeUsd,
        from,
        to,
        per_page: RANGE_PAGE_SIZE,
        cursor,
      },
      60,
    );
    for (const row of body.data ?? []) {
      const trade = parseTradeRow(row);
      if (trade) out.push(trade);
      if (out.length >= maxTrades) break;
    }
    cursor = body.meta?.next_cursor || undefined;
  } while (cursor !== undefined && out.length < maxTrades);
  return out;
}

/** GET /onchain/networks/solana/tokens/{address}/holders_chart */
export async function getHoldersChart(address: string, days = 7): Promise<HolderPoint[]> {
  try {
    const body = await cgGet<{ data: { attributes: { token_holders_list: [string, number][] } } }>(
      `/onchain/networks/solana/tokens/${address}/holders_chart`,
      { days },
      300,
    );
    const list = body.data.attributes.token_holders_list ?? [];
    return list.map(([ts, count]) => ({ ts: Date.parse(ts), count: Number(count) }));
  } catch (err) {
    // A young token can have no holder history yet; the score degrades instead
    // of failing the whole response.
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) return [];
    throw err;
  }
}

/** GET /onchain/networks/solana/tokens/{address}/top_holders */
export async function getTopHolders(address: string): Promise<TopHoldersData> {
  try {
    const body = await cgGet<{
      data: { attributes: { holders?: Record<string, any>[] } };
    }>(`/onchain/networks/solana/tokens/${address}/top_holders`, {}, 300);

    const raw = body.data.attributes.holders ?? [];
    const holders = raw.map((h) => ({
      rank: Number(h.rank),
      address: String(h.address),
      label: str(h.label),
      percentage: num(h.percentage) ?? 0,
    }));
    const top10Pct = holders.length
      ? holders.slice(0, 10).reduce((sum, h) => sum + h.percentage, 0)
      : null;
    return { top10Pct, holders: holders.slice(0, 10) };
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) {
      return { top10Pct: null, holders: [] };
    }
    throw err;
  }
}

/* ------------------------------------------- 29-day first-time check */

/**
 * GET /onchain/networks/solana/wallets/{address}/trades?token=...&from=...&to=...
 *
 * First page only (per_page=1): existence is the answer. Returns true when the
 * wallet traded this token inside [from, to], false when it did not, and null
 * when the check itself failed, so the caller can fall back to the in-window
 * read instead of guessing. A 404/400 means "no record for that wallet" and
 * counts as no prior trades.
 */
export async function walletTradedTokenBefore(
  wallet: string,
  token: string,
  fromISO: string,
  toISO: string,
): Promise<boolean | null> {
  try {
    const body = await cgGet<{ data?: Record<string, unknown>[] }>(
      `/onchain/networks/solana/wallets/${wallet}/trades`,
      { token, from: fromISO, to: toISO, per_page: 1 },
      3600,
    );
    return (body.data?.length ?? 0) > 0;
  } catch (err) {
    // 404 means "no record for that wallet" → no prior trades. Anything else
    // (400 malformed request, 429, 401/403, network) is unknown, not proof of
    // first-time — the caller falls back instead of counting fresh money.
    if (err instanceof ApiError && err.status === 404) return false;
    return null;
  }
}

/** ISO `YYYY-MM-DDTHH:MM` (the docs' recommended format), hour-floored so the Data Cache key is stable within the hour. Flooring (not ceiling) is deliberate: `to` must not pass the window start, or a wallet whose first-ever trade lands inside the current window would wrongly count as "traded before". The price is a 0–59 minute blind spot at the edge of a 29-day lookback — negligible. */
function toHourISO(ms: number): string {
  const d = new Date(ms);
  d.setUTCMinutes(0, 0, 0);
  return d.toISOString().slice(0, 16);
}

const HISTORY_LOOKBACK_DAYS = 29;
const HISTORY_CONCURRENCY = 10;

/**
 * For each buyer wallet, did it trade this token in the 29 days before the
 * current trade window? Returns wallet → true (first-time) / false (traded
 * before) / null (check failed — caller falls back to the in-window read).
 * History is a fixed past range, so it is cached for an hour; wallets are
 * checked in parallel, ten at a time, to keep the score route fast.
 */
export async function checkFirstTimeBuyers(
  buyers: string[],
  token: string,
  windowStartMs: number,
): Promise<Map<string, boolean | null>> {
  const out = new Map<string, boolean | null>();
  if (buyers.length === 0) return out;
  const to = toHourISO(windowStartMs);
  const from = toHourISO(windowStartMs - HISTORY_LOOKBACK_DAYS * 24 * 3_600_000);
  for (let i = 0; i < buyers.length; i += HISTORY_CONCURRENCY) {
    const chunk = buyers.slice(i, i + HISTORY_CONCURRENCY);
    const results = await Promise.all(
      chunk.map((wallet) => walletTradedTokenBefore(wallet, token, from, to)),
    );
    chunk.forEach((wallet, j) => {
      const traded = results[j];
      out.set(wallet, traded === null ? null : !traded);
    });
    // A whole chunk of unknowns means a systemic failure (rate limit, bad
    // key, outage) — stop firing more requests and let the rest fall back.
    if (results.every((r) => r === null)) {
      for (const wallet of buyers.slice(i + HISTORY_CONCURRENCY)) out.set(wallet, null);
      break;
    }
  }
  return out;
}

/* ------------------------------------------- smart money (cross-token) */

// Wrapped SOL: nearly every Solana swap has it on one side, so it is
// excluded from the distinct-token count — otherwise every one-token trader
// would count as two tokens.
const SOL_MINT = "So11111111111111111111111111111111111111112";

/**
 * GET /onchain/networks/solana/wallets/{address}/trades?from=...&to=...
 * (no `token` filter) — how many DIFFERENT tokens did the wallet trade
 * inside [from, to]? First page only (per_page=100, the most recent trades):
 * the count is a breadth read, not a full history. Returns the distinct
 * non-SOL token count (0 when the wallet has no trades in the range), and
 * null when the check itself failed. A 404 means "no record for that
 * wallet" and counts as 0, not unknown.
 */
export async function walletDistinctTokensBefore(
  wallet: string,
  fromISO: string,
  toISO: string,
): Promise<number | null> {
  try {
    const body = await cgGet<{ data?: Record<string, unknown>[] }>(
      `/onchain/networks/solana/wallets/${wallet}/trades`,
      { from: fromISO, to: toISO, per_page: 100 },
      3600,
    );
    const tokens = new Set<string>();
    for (const row of body.data ?? []) {
      const a = row.attributes as Record<string, any> | undefined;
      if (!a) continue;
      for (const key of ["from_token_address", "to_token_address"]) {
        const addr = typeof a[key] === "string" ? a[key] : "";
        if (addr && addr !== SOL_MINT) tokens.add(addr);
      }
    }
    return tokens.size;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return 0;
    return null;
  }
}

export const SMART_MONEY_CAP = 20;

/**
 * For each of the top buyers, how many different tokens did it trade in the
 * 29 days before the current trade window? Returns wallet → distinct-token
 * count / null (check failed). Same range, caching and chunking as the
 * first-time check. Only the top SMART_MONEY_CAP buyers are checked: the
 * smart-money read is about the wallets moving the most money, and each
 * check is an API call.
 */
export async function checkWalletActivity(
  buyers: string[],
  windowStartMs: number,
): Promise<Map<string, number | null>> {
  const out = new Map<string, number | null>();
  if (buyers.length === 0) return out;
  const to = toHourISO(windowStartMs);
  const from = toHourISO(windowStartMs - HISTORY_LOOKBACK_DAYS * 24 * 3_600_000);
  for (let i = 0; i < buyers.length; i += HISTORY_CONCURRENCY) {
    const chunk = buyers.slice(i, i + HISTORY_CONCURRENCY);
    const results = await Promise.all(
      chunk.map((wallet) => walletDistinctTokensBefore(wallet, from, to)),
    );
    chunk.forEach((wallet, j) => out.set(wallet, results[j]));
    if (results.every((r) => r === null)) {
      for (const wallet of buyers.slice(i + HISTORY_CONCURRENCY)) out.set(wallet, null);
      break;
    }
  }
  return out;
}

/** GET /onchain/wallets/{address}/balances?networks=solana */export async function getWalletBalances(wallet: string): Promise<WalletBalances> {
  const body = await cgGet<{ data: { attributes: Record<string, any> } }>(
    `/onchain/wallets/${wallet}/balances`,
    { networks: "solana" },
    60,
  );
  const a = body.data.attributes;
  const holdings: WalletHolding[] = (a.balances ?? []).map((b: Record<string, any>) => ({
    address: String(b.address),
    symbol: String(b.symbol ?? "?"),
    name: String(b.name ?? ""),
    tokenType: String(b.token_type ?? "spl"),
    balance: num(b.balance) ?? 0,
    priceUsd: num(b.price_usd),
    valueUsd: num(b.value_usd) ?? 0,
    change24hPct: num(b.h24_price_change_percentage),
    coingeckoCoinId: str(b.coingecko_coin_id),
  }));

  return {
    wallet,
    totalValueUsd: num(a.total_value_usd) ?? 0,
    totalHoldings: num(a.total_holdings) ?? holdings.length,
    holdings,
  };
}

/** GET /onchain/networks/solana/trending_pools */
export async function getTrendingPools(limit = 12): Promise<PoolToken[]> {
  const body = await cgGet<{ data?: Record<string, any>[] }>(
    `/onchain/networks/solana/trending_pools`,
    { page: 1 },
    120,
  );
  const pools = body.data ?? [];
  const seen = new Set<string>();
  const out: PoolToken[] = [];

  for (const pool of pools) {
    const a = pool.attributes as Record<string, any>;
    const base = pool.relationships?.base_token?.data?.id as string | undefined;
    if (!base) continue;
    const address = base.replace(/^solana_/, "");
    if (seen.has(address)) continue;
    seen.add(address);

    // Pool attributes give us the pool's name as "BONK / SOL"; the token symbol
    // itself lives on the token endpoint, so derive it from the pair name.
    const pairName = String(a.name ?? "");
    const symbol = pairName.split("/")[0].trim();

    out.push({
      address,
      symbol: symbol || "?",
      name: pairName || symbol,
      priceUsd: num(a.base_token_price_usd),
      change24hPct: num(a.price_change_percentage?.h24),
      volume24hUsd: num(a.volume_usd?.h24),
      poolAddress: String(a.address ?? ""),
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** GET /onchain/search/pools — used to turn "bonk" or "wif" into a mint address. */
export async function searchPools(query: string): Promise<PoolToken[]> {
  const body = await cgGet<{ data?: Record<string, any>[] }>(
    `/onchain/search/pools`,
    { query, network: "solana", page: 1 },
    300,
  );
  const pools = body.data ?? [];
  return pools.map((pool) => {
    const a = pool.attributes as Record<string, any>;
    const pairName = String(a.name ?? "");
    const symbol = pairName.split("/")[0].trim();
    return {
      address: String(pool.relationships?.base_token?.data?.id ?? "").replace(/^solana_/, ""),
      symbol,
      name: pairName,
      priceUsd: num(a.base_token_price_usd),
      change24hPct: num(a.price_change_percentage?.h24),
      volume24hUsd: num(a.volume_usd?.h24),
      poolAddress: String(a.address ?? ""),
    };
  });
}

/** GET /coins/markets — 24h change and market cap for a known CoinGecko coin id. */
export async function getCoinMarket(coinId: string): Promise<{
  priceUsd: number | null;
  change24hPct: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  imageUrl: string | null;
} | null> {
  try {
    const body = await cgGet<Record<string, any>[]>(
      `/coins/markets`,
      { vs_currency: "usd", ids: coinId, price_change_percentage: "24h" },
      120,
    );
    const row = body[0];
    if (!row) return null;
    return {
      priceUsd: num(row.current_price),
      change24hPct: num(row.price_change_percentage_24h),
      marketCapUsd: num(row.market_cap),
      volume24hUsd: num(row.total_volume),
      imageUrl: str(row.image),
    };
  } catch {
    // Market decoration is optional; the onchain numbers carry the score.
    return null;
  }
}

const BASE58_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export function looksLikeSolanaAddress(value: string): boolean {
  return BASE58_MINT.test(value.trim());
}

/** Accepts a mint address or a ticker/name and returns a mint address. */
export async function resolveTokenAddress(query: string): Promise<string> {
  const q = query.trim();
  if (!q) throw new ApiError(400, "empty_query", "Paste a Solana token address or type a ticker like BONK.");
  if (looksLikeSolanaAddress(q)) return q;

  const pools = (await searchPools(q)).filter((p) => p.address);
  const lower = q.toLowerCase();
  const match =
    pools.find((p) => p.symbol.toLowerCase() === lower) ??
    pools.find((p) => p.symbol.toLowerCase().startsWith(lower)) ??
    pools.find((p) => p.name.toLowerCase().includes(lower));

  if (!match) {
    throw new ApiError(404, "token_not_found", `Couldn't find a Solana token called "${q}". Try pasting its mint address.`);
  }
  return match.address;
}

export type OhlcvTimeframe = "second" | "minute" | "hour" | "day";

export interface OhlcvCandle {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volumeUsd: number;
}

/**
 * GET /onchain/networks/solana/pools/{pool_address}/ohlcv/{timeframe}
 *
 * Returns OHLCV candles sorted oldest-first (ms timestamps). Throws ApiError
 * on upstream errors so callers can choose to fall back or degrade cleanly.
 */
export async function getPoolOhlcv(
  poolAddress: string,
  tokenAddress: string,
  options: {
    timeframe: OhlcvTimeframe;
    aggregate: number;
    beforeTimestampSec?: number;
    limit?: number;
    includeEmpty?: boolean;
  },
): Promise<OhlcvCandle[]> {
  const body = await cgGet<{
    data?: { attributes?: { ohlcv_list?: unknown[] } };
  }>(
    `/onchain/networks/solana/pools/${poolAddress}/ohlcv/${options.timeframe}`,
    {
      aggregate: options.aggregate,
      before_timestamp: options.beforeTimestampSec,
      limit: Math.min(1000, Math.max(1, options.limit ?? 100)),
      currency: "usd",
      token: tokenAddress,
      include_empty_intervals: options.includeEmpty === false ? "false" : "true",
    },
    30,
  );

  const raw = body.data?.attributes?.ohlcv_list ?? [];
  const candles: OhlcvCandle[] = [];
  for (const entry of raw) {
    if (!Array.isArray(entry) || entry.length < 6) continue;
    const rawTs = Number(entry[0]);
    const open = Number(entry[1]);
    const high = Number(entry[2]);
    const low = Number(entry[3]);
    const close = Number(entry[4]);
    const volumeUsd = Number(entry[5]);
    if (
      !Number.isFinite(rawTs) ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close) ||
      open <= 0 ||
      high <= 0 ||
      low <= 0 ||
      close <= 0
    ) {
      continue;
    }
    const ts = rawTs < 1e12 ? rawTs * 1000 : rawTs;
    candles.push({
      ts,
      open,
      high,
      low,
      close,
      volumeUsd: Number.isFinite(volumeUsd) ? volumeUsd : 0,
    });
  }
  candles.sort((a, b) => a.ts - b.ts);
  return candles;
}
