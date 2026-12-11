import { NextResponse, type NextRequest } from "next/server";
import { ApiError, resolveTokenAddress } from "@/lib/coingecko";
import { scoreToken } from "@/lib/score-service";

export const dynamic = "force-dynamic";

/**
 * GET /api/score?token=<mint address | ticker>
 *
 * Server-side only: this is where COINGECKO_API_KEY is used, so the browser
 * never sees the key.
 */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("token") ?? "";
  const startedAt = Date.now();

  try {
    const address = await resolveTokenAddress(query);
    const payload = await scoreToken(address);

    return NextResponse.json(
      {
        ok: true,
        token: { ...payload.token, id: address },
        score: payload.score,
        computedAt: payload.computedAt,
        attribution: "Data by CoinGecko",
        elapsedMs: Date.now() - startedAt,
      },
      { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" } },
    );
  } catch (error) {
    const apiError =
      error instanceof ApiError
        ? error
        : new ApiError(500, "internal_error", "Something went wrong while scoring that token.");

    return NextResponse.json(
      { ok: false, error: { code: apiError.code, message: apiError.message } },
      { status: apiError.status },
    );
  }
}
