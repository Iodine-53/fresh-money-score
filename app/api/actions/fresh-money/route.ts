import { NextResponse, type NextRequest } from "next/server";
import { ApiError, resolveTokenAddress } from "@/lib/coingecko";
import { scoreToken } from "@/lib/score-service";
import { BAND_COPY } from "@/lib/score";
import { formatPct, formatSharePct } from "@/lib/format";

export const dynamic = "force-dynamic";

/**
 * Solana Actions (Blink) endpoint.
 *
 *   GET  /api/actions/fresh-money?token=<mint>  → action metadata (a card that
 *        renders in X, Phantom, Backpack and any Blink-aware client)
 *   POST /api/actions/fresh-money?token=<mint>  → what the card shows once
 *        someone presses "Share my score"
 */
const SOLANA_MAINNET = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.1.3",
  "X-Blockchain-Ids": SOLANA_MAINNET,
};

function originOf(request: NextRequest): string {
  const proto = request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "");
  const host =
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    request.nextUrl.host;
  return `${proto}://${host}`;
}

function actionUrl(request: NextRequest, address: string): string {
  const url = new URL(request.nextUrl.pathname, originOf(request));
  url.searchParams.set("token", address);
  return url.toString();
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("token") ?? "BONK";

  try {
    const address = await resolveTokenAddress(query);
    const { token, score } = await scoreToken(address);
    const origin = originOf(request);
    const href = actionUrl(request, address);
    const bandLabel = score.bandLabel ?? BAND_COPY[score.band].label;

    return NextResponse.json(
      {
        type: "action",
        icon: `${origin}/fresh-money-icon.png`,
        title: `Fresh Money Score — ${token.symbol}`,
        description: `${token.symbol} scores ${score.score ?? "–"}/100: ${bandLabel}. ${score.story}`,
        label: "Share my score",
        links: {
          actions: [
            { label: "Share my score", href },
            { label: "Open the full breakdown", href: `${origin}/?token=${address}` },
          ],
        },
      },
      { headers: { ...CORS_HEADERS, "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" } },
    );
  } catch (error) {
    const apiError =
      error instanceof ApiError ? error : new ApiError(500, "internal_error", "Could not build this Blink.");
    return NextResponse.json(
      { ok: false, error: { code: apiError.code, message: apiError.message } },
      { status: apiError.status, headers: CORS_HEADERS },
    );
  }
}

export async function POST(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("token") ?? "BONK";

  try {
    const address = await resolveTokenAddress(query);
    const { token, score } = await scoreToken(address);

    if (score.score === null) {
      return NextResponse.json(
        {
          type: "message",
          data: `${token.symbol} has too little recent on-chain trade data for an honest Fresh Money Score yet.`,
        },
        { headers: CORS_HEADERS },
      );
    }

    const bandLabel = score.bandLabel ?? BAND_COPY[score.band].label;
    const arrow = score.trend.direction === "up" ? "↑" : score.trend.direction === "down" ? "↓" : "→";

    return NextResponse.json(
      {
        type: "message",
        data:
          `${token.symbol} — Fresh Money Score ${score.score}/100 ${arrow} ${bandLabel}. ` +
          `New money: ${formatSharePct(score.metrics.newMoneyPct)} · Recycled: ${formatSharePct(score.metrics.recycledPct)} · ` +
          `Holders 7d: ${formatPct(score.metrics.holderGrowthPct)}. Data by CoinGecko.`,
      },
      { headers: CORS_HEADERS },
    );
  } catch (error) {
    const apiError =
      error instanceof ApiError ? error : new ApiError(500, "internal_error", "Could not build this Blink.");
    return NextResponse.json(
      { ok: false, error: { code: apiError.code, message: apiError.message } },
      { status: apiError.status, headers: CORS_HEADERS },
    );
  }
}
