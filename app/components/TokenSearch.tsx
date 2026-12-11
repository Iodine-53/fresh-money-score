"use client";

import { Search } from "lucide-react";
import { Spinner } from "./ui";
import type { TrendingToken } from "./api-types";
import { formatPct } from "@/lib/format";

export interface PopularToken {
  address: string;
  symbol: string;
  name: string;
}

/** Verified Solana mints, so the one-click chips never point at the wrong token. */
export const POPULAR_TOKENS: PopularToken[] = [
  { address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK", name: "Bonk" },
  { address: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", symbol: "WIF", name: "dogwifhat" },
  { address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", name: "Jupiter" },
  { address: "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv", symbol: "PENGU", name: "Pudgy Penguins" },
];

export function TokenSearch({
  query,
  onQueryChange,
  onSubmit,
  onPick,
  loading,
  activeAddress,
  trending,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: () => void;
  onPick: (address: string) => void;
  loading: boolean;
  activeAddress?: string;
  trending: TrendingToken[];
}) {
  const trendingChips = trending
    .filter((t) => !POPULAR_TOKENS.some((p) => p.address === t.address))
    .slice(0, 4);

  return (
    <div className="mt-8">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
        className="flex flex-col gap-2 sm:flex-row"
      >
        <div className="relative flex-1">
          <Search
            size={18}
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            spellCheck={false}
            autoComplete="off"
            placeholder="Paste a Solana token address — or type BONK, WIF, PENGU…"
            aria-label="Solana token address or ticker"
            className="h-14 w-full rounded-2xl border border-ink-700 bg-ink-850/80 pl-11 pr-4 font-mono text-[13px] text-white placeholder:font-sans placeholder:text-sm placeholder:text-muted focus:border-fresh/60 focus:outline-none focus:ring-2 focus:ring-fresh/20"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl bg-fresh px-7 text-sm font-bold text-black transition-colors hover:bg-[#a6e52a] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? <Spinner size={16} /> : null}
          {loading ? "Scoring…" : "Score it"}
        </button>
      </form>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[10px] uppercase tracking-[0.2em] text-muted">Popular</span>
        {POPULAR_TOKENS.map((token) => {
          const active = activeAddress === token.address;
          return (
            <button
              key={token.address}
              type="button"
              onClick={() => onPick(token.address)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? "border-fresh/60 bg-fresh/15 text-fresh"
                  : "border-ink-700 bg-ink-850 text-slate-300 hover:border-ink-600 hover:text-white"
              }`}
            >
              {token.symbol}
            </button>
          );
        })}

        {trendingChips.length > 0 && (
          <>
            <span className="ml-2 mr-1 text-[10px] uppercase tracking-[0.2em] text-muted">
              Trending now
            </span>
            {trendingChips.map((token) => (
              <button
                key={token.address}
                type="button"
                onClick={() => onPick(token.address)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeAddress === token.address
                    ? "border-fresh/60 bg-fresh/15 text-fresh"
                    : "border-ink-700 bg-ink-850 text-slate-300 hover:border-ink-600 hover:text-white"
                }`}
                title={token.name}
              >
                {token.symbol}
                {token.change24hPct !== null && (
                  <span
                    className={`ml-1.5 tabular-nums ${
                      token.change24hPct >= 0 ? "text-fresh" : "text-dangerish"
                    }`}
                  >
                    {formatPct(token.change24hPct, 0)}
                  </span>
                )}
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
