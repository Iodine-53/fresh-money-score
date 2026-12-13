"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { ArrowRight, Wallet } from "lucide-react";
import type { BagResponse, ScoreResponse } from "./api-types";
import { BAND_COPY } from "@/lib/score";
import { formatPct, formatSharePct, formatUsdCompact, isEstablishedToken, shortAddress } from "@/lib/format";
import { BAND_STYLE, BandBadge, Skeleton, Spinner } from "./ui";

/** A real, small Solana wallet (≈$1.7k, mostly memecoins) so the demo works without a browser wallet. */
export const SAMPLE_WALLET = "GNu9PBWSCpGG3u2EowdPAE2DWS9Ufy9YoW9kBrCK4ftC";

function isScored(value: unknown): value is ScoreResponse {
  return Boolean(value && typeof value === "object" && (value as ScoreResponse).ok === true);
}

export function BagPanel({ onOpenToken }: { onOpenToken: (address: string) => void }) {
  const { publicKey, connected } = useWallet();
  const [input, setInput] = useState("");
  const [bag, setBag] = useState<BagResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const run = useCallback(async (wallet: string) => {
    const trimmed = wallet.trim();
    if (!trimmed) {
      setError("Paste a Solana wallet address first.");
      return;
    }
    const id = ++requestId.current;
    setInput(trimmed);
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/my-bag?wallet=${encodeURIComponent(trimmed)}`);
      const json = await res.json();
      if (id !== requestId.current) return;
      if (!res.ok || !json.ok) {
        throw new Error(json?.error?.message ?? "Could not read that wallet.");
      }
      setBag(json as BagResponse);
    } catch (err) {
      if (id !== requestId.current) return;
      setBag(null);
      setError((err as Error).message);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  // Connected wallet → score the bag automatically.
  useEffect(() => {
    if (publicKey) void run(publicKey.toBase58());
  }, [publicKey, run]);

  // Deep link: /?bag=<wallet> opens straight onto that bag (shareable).
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("bag");
    if (fromUrl) void run(fromUrl);
  }, [run]);

  const top = bag?.topHolding ?? null;
  const topScore = top && isScored(top.score) ? top.score : null;
  const topError = top && top.score && !isScored(top.score) ? (top.score as { error: string }).error : null;
  const band = topScore ? BAND_COPY[topScore.score.band] : null;
  const topRawBandLabel = topScore && band ? (topScore.score.bandLabel ?? band.label) : null;
  const topEstablishedExistingHolders = Boolean(
    topScore &&
      topRawBandLabel === "Mostly recycled" &&
      topScore.score.band === "recycled" &&
      isEstablishedToken(topScore.token.oldestPoolCreatedAt, Date.parse(topScore.computedAt) || Date.now()),
  );

  return (
    <section
      id="my-bag"
      className="rounded-3xl border border-ink-700 bg-ink-850/80 p-6 shadow-card backdrop-blur"
    >
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-[0.24em] text-muted">My bag</p>
          <h2 className="mt-1 text-lg font-semibold leading-tight">Score what you hold</h2>
        </div>
        <span className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-white/5">
          <Wallet size={16} className="text-fresh" />
        </span>
      </header>

      <p className="mt-2 text-xs leading-relaxed text-muted">
        Connect a wallet or paste any Solana address — we score your biggest non-stablecoin position.
      </p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(input);
        }}
        className="mt-4 flex gap-2"
      >
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Wallet address"
          spellCheck={false}
          aria-label="Solana wallet address"
          className="h-10 min-w-0 flex-1 rounded-xl border border-ink-700 bg-black/30 px-3 font-mono text-[11px] text-white placeholder:font-sans placeholder:text-xs placeholder:text-muted focus:border-fresh/60 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-ink-600 bg-ink-800 px-3 text-xs font-semibold text-slate-200 hover:bg-ink-700 disabled:opacity-60"
        >
          {loading ? <Spinner size={13} /> : "Check"}
        </button>
      </form>

      <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
        <button
          type="button"
          onClick={() => void run(SAMPLE_WALLET)}
          className="font-semibold text-fresh underline decoration-fresh/40 underline-offset-2 hover:decoration-fresh"
        >
          Try a sample wallet
        </button>
        {connected && publicKey && (
          <span className="font-mono text-muted">connected · {shortAddress(publicKey.toBase58())}</span>
        )}
      </div>

      {loading && !bag && (
        <div className="mt-5 space-y-3">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}

      {error && (
        <p className="mt-4 rounded-xl border border-dangerish/30 bg-dangerish/10 px-3 py-2 text-xs leading-relaxed text-dangerish">
          {error}
        </p>
      )}

      {bag && (
        <div className="mt-5 animate-fade-up">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[10px] uppercase tracking-[0.18em] text-muted">Bag value</p>
              <p className="font-mono text-2xl tabular-nums text-white">
                {formatUsdCompact(bag.totalValueUsd)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] uppercase tracking-[0.18em] text-muted">In stablecoins</p>
              <p className="font-mono text-sm tabular-nums text-slate-300">
                {formatPct(bag.stableSharePct, 0)}
              </p>
            </div>
          </div>

          {top && (
            <div className="mt-4 rounded-2xl border border-white/8 bg-black/30 p-4">
              <p className="text-[10px] uppercase tracking-[0.18em] text-muted">
                Biggest non-stable position
              </p>

              <div className="mt-2 flex items-center gap-2.5">
                {top.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={top.imageUrl}
                    alt=""
                    width={32}
                    height={32}
                    className="h-8 w-8 rounded-full border border-white/10 object-cover"
                  />
                ) : (
                  <div className="grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-ink-800 text-[10px] font-bold">
                    {top.symbol.slice(0, 2)}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{top.symbol}</p>
                  <p className="text-[11px] text-muted">
                    {formatUsdCompact(top.valueUsd)} · {formatPct(top.sharePct, 0)} of bag
                  </p>
                </div>

                {topScore && (
                  <div className="ml-auto text-right">
                    <p
                      className={`font-mono text-3xl font-semibold leading-none tabular-nums ${
                        topEstablishedExistingHolders
                          ? BAND_STYLE.unknown.text
                          : BAND_STYLE[topScore.score.band].text
                      }`}
                    >
                      {topScore.score.score ?? "–"}
                    </p>
                    <p className="text-[9px] uppercase tracking-[0.18em] text-muted">of 100</p>
                  </div>
                )}
              </div>

              {topScore && band && (
                <>
                  <div className="mt-3">
                    <BandBadge
                      band={topScore.score.band}
                      label={
                        topEstablishedExistingHolders
                          ? "Mostly existing holders"
                          : (topScore.score.bandLabel ?? band.label)
                      }
                      neutral={topEstablishedExistingHolders}
                    />
                  </div>

                  <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-white/8 pt-3 text-center">
                    <div>
                      <dt className="text-[9px] uppercase tracking-wider text-muted">New money</dt>
                      <dd className="mt-0.5 font-mono text-xs tabular-nums text-slate-200">
                        {formatSharePct(topScore.score.metrics.newMoneyPct)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[9px] uppercase tracking-wider text-muted">Recycled</dt>
                      <dd className="mt-0.5 font-mono text-xs tabular-nums text-slate-200">
                        {formatSharePct(topScore.score.metrics.recycledPct)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[9px] uppercase tracking-wider text-muted">Holders 7d</dt>
                      <dd className="mt-0.5 font-mono text-xs tabular-nums text-slate-200">
                        {formatPct(topScore.score.metrics.holderGrowthPct)}
                      </dd>
                    </div>
                  </dl>

                  <button
                    type="button"
                    onClick={() => onOpenToken(topScore.token.address)}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
                  >
                    Open the full breakdown
                    <ArrowRight size={13} />
                  </button>
                </>
              )}

              {topError && (
                <p className="mt-3 text-[11px] leading-relaxed text-amberish">{topError}</p>
              )}
            </div>
          )}

          {!top && bag.note && (
            <p className="mt-4 rounded-xl border border-white/8 bg-black/25 px-3 py-2 text-xs leading-relaxed text-muted">
              {bag.note}
            </p>
          )}

          {bag.holdings.length > 0 && (
            <ul className="mt-4 space-y-1.5">
              {bag.holdings.slice(0, 4).map((holding) => (
                <li key={`${holding.address}-${holding.symbol}`}>
                  <button
                    type="button"
                    onClick={() => onOpenToken(holding.address)}
                    className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-white/5"
                  >
                    {holding.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={holding.imageUrl}
                        alt=""
                        width={18}
                        height={18}
                        className="h-[18px] w-[18px] rounded-full"
                      />
                    ) : (
                      <span className="h-[18px] w-[18px] rounded-full bg-ink-700" />
                    )}
                    <span className="text-[11px] font-medium text-slate-300">{holding.symbol}</span>
                    <span className="ml-auto font-mono text-[11px] tabular-nums text-muted">
                      {formatUsdCompact(holding.valueUsd)}
                    </span>
                    <span className="w-10 text-right font-mono text-[10px] tabular-nums text-muted">
                      {formatPct(holding.sharePct, 0)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <p className="mt-3 text-[10px] leading-relaxed text-muted">
            Wallet read-only, via CoinGecko balances. Nothing is signed or sent.
          </p>
        </div>
      )}
    </section>
  );
}
