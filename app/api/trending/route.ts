import { NextResponse } from "next/server";
import { ApiError, getTrendingPools } from "@/lib/coingecko";

export const dynamic = "force-dynamic";

const STABLE_SYMBOLS = new Set(["USDC", "USDT", "USD1", "USDG", "USDS", "PYUSD", "DAI", "FDUSD", "USDE"]);

/**
 * GET /api/trending
 *
 * The token chips under the search bar: what Solana is actually trading right
 * now, straight from CoinGecko's trending pools.
 */
export async function GET() {
  try {
    const pools = await getTrendingPools(12);
    const tokens = pools.filter((pool) => pool.address && !STABLE_SYMBOLS.has(pool.symbol.toUpperCase()));

    return NextResponse.json(
      { ok: true, tokens, attribution: "Data by CoinGecko" },
      { headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300" } },
    );
  } catch (error) {
    const apiError =
      error instanceof ApiError
        ? error
        : new ApiError(500, "internal_error", "Could not load trending Solana tokens.");

    return NextResponse.json(
      { ok: false, error: { code: apiError.code, message: apiError.message } },
      { status: apiError.status },
    );
  }
}
