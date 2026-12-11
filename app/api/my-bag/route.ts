import { NextResponse, type NextRequest } from "next/server";
import {
  ApiError,
  getTokensMulti,
  getWalletBalances,
  looksLikeSolanaAddress,
  type WalletHolding,
} from "@/lib/coingecko";
import { scoreTokenSafe } from "@/lib/score-service";

export const dynamic = "force-dynamic";

/** Dollars that are not really a token bet. */
const STABLE_SYMBOLS = new Set([
  "USDC", "USDT", "USD1", "USDG", "USDS", "PYUSD", "DAI", "FDUSD", "USDE", "TUSD",
  "BUSD", "EURC", "USDD", "FRAX", "LUSD", "GHO", "USDY", "USDL", "USDP", "USX",
]);

const NATIVE_SOL = "11111111111111111111111111111111";
const WRAPPED_SOL = "So11111111111111111111111111111111111111112";

/**
 * GET /api/my-bag?wallet=<address>
 *
 * Scores the wallet's biggest non-stablecoin Solana holding, so "My Bag" is a
 * real read on the user's own money instead of a generic market view.
 */
export async function GET(request: NextRequest) {
  const wallet = (request.nextUrl.searchParams.get("wallet") ?? "").trim();

  if (!looksLikeSolanaAddress(wallet)) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "invalid_wallet", message: "That doesn't look like a Solana wallet address." },
      },
      { status: 400 },
    );
  }

  try {
    const balances = await getWalletBalances(wallet);

    const isStable = (h: WalletHolding) => STABLE_SYMBOLS.has(h.symbol.toUpperCase());
    const stableValueUsd = balances.holdings
      .filter(isStable)
      .reduce((sum, h) => sum + h.valueUsd, 0);

    const candidates = balances.holdings
      .filter((h) => !isStable(h) && h.valueUsd >= 1)
      .sort((a, b) => b.valueUsd - a.valueUsd);

    const top = candidates.slice(0, 6);
    const meta = await getTokensMulti(top.map((h) => h.address));

    const holdings = top.map((h) => {
      const info = meta.get(h.address);
      return {
        address: h.address,
        symbol: info?.symbol ?? h.symbol,
        name: info?.name ?? h.name,
        imageUrl: info?.imageUrl ?? null,
        valueUsd: h.valueUsd,
        sharePct: balances.totalValueUsd > 0 ? (h.valueUsd / balances.totalValueUsd) * 100 : 0,
        change24hPct: h.change24hPct,
      };
    });

    const leader = candidates[0];
    let topHolding = null as null | {
      address: string;
      scoreAddress: string;
      symbol: string;
      name: string;
      imageUrl: string | null;
      valueUsd: number;
      sharePct: number;
      score: Awaited<ReturnType<typeof scoreTokenSafe>> | null;
    };

    if (leader) {
      const scoreAddress = leader.address === NATIVE_SOL ? WRAPPED_SOL : leader.address;
      const info = meta.get(leader.address);
      const raw = await scoreTokenSafe(scoreAddress);
      const scorePayload =
        "error" in raw
          ? raw
          : { ok: true as const, ...raw, attribution: "Data by CoinGecko" };

      topHolding = {
        address: leader.address,
        scoreAddress,
        symbol: info?.symbol ?? leader.symbol,
        name: info?.name ?? leader.name,
        imageUrl: info?.imageUrl ?? null,
        valueUsd: leader.valueUsd,
        sharePct: balances.totalValueUsd > 0 ? (leader.valueUsd / balances.totalValueUsd) * 100 : 0,
        score: scorePayload,
      };
    }

    return NextResponse.json(
      {
        ok: true,
        wallet,
        totalValueUsd: balances.totalValueUsd,
        totalHoldings: balances.totalHoldings,
        stableValueUsd,
        stableSharePct:
          balances.totalValueUsd > 0 ? (stableValueUsd / balances.totalValueUsd) * 100 : 0,
        holdings,
        topHolding,
        note: topHolding
          ? null
          : "Every holding in this wallet is a stablecoin or dust, so there is nothing to score.",
        attribution: "Data by CoinGecko",
        computedAt: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" } },
    );
  } catch (error) {
    const apiError =
      error instanceof ApiError
        ? error
        : new ApiError(500, "internal_error", "Could not read that wallet from CoinGecko.");

    return NextResponse.json(
      { ok: false, error: { code: apiError.code, message: apiError.message } },
      { status: apiError.status },
    );
  }
}
