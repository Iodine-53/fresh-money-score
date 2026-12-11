import { NextResponse } from "next/server";

export const dynamic = "force-static";

/**
 * Actions registry. Blink-aware clients fetch {origin}/actions.json to learn
 * which paths on this domain are Solana Actions.
 */
export function GET() {
  return NextResponse.json(
    {
      rules: [{ pathPattern: "/api/actions/**", apiPath: "/api/actions/**" }],
    },
    { headers: { "Access-Control-Allow-Origin": "*" } },
  );
}
