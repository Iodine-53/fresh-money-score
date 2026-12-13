import type { TokenInfo } from "@/lib/coingecko";
import type { ScoreResult } from "@/lib/score";
import type { MomentumChartData } from "@/lib/score-service";

export interface ScoreResponse {
  ok: true;
  token: TokenInfo & { id: string };
  score: ScoreResult;
  momentumChart?: MomentumChartData | null;
  computedAt: string;
  attribution: string;
}

export interface ApiError {
  ok: false;
  error: { code: string; message: string };
}

export interface TrendingToken {
  address: string;
  symbol: string;
  name: string;
  priceUsd: number | null;
  change24hPct: number | null;
  volume24hUsd: number | null;
}

export interface BagHolding {
  address: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  valueUsd: number;
  sharePct: number;
  change24hPct: number | null;
}

export interface BagTopHolding {
  address: string;
  scoreAddress: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  valueUsd: number;
  sharePct: number;
  score: ScoreResponse | { error: string } | null;
}

export interface BagResponse {
  ok: true;
  wallet: string;
  totalValueUsd: number;
  totalHoldings: number;
  stableValueUsd: number;
  stableSharePct: number;
  holdings: BagHolding[];
  topHolding: BagTopHolding | null;
  note: string | null;
  computedAt: string;
}

export function isScoreResponse(value: unknown): value is ScoreResponse {
  return Boolean(value && typeof value === "object" && (value as ScoreResponse).ok === true);
}
