"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowUpRight, Repeat2, Users, Wallet2 } from "lucide-react";
import type { ScoreResponse, TrendingToken } from "./api-types";
import { ScoreCard } from "./ScoreCard";
import { TokenSearch } from "./TokenSearch";
import { BagPanel } from "./BagPanel";
import { WalletButton } from "./WalletButton";
import { Skeleton } from "./ui";

const DEFAULT_TOKEN = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"; // BONK

export function Dashboard() {
  const [query, setQuery] = useState("");

  return <DashboardInner query={query} setQuery={setQuery} />;
}

function DashboardInner({
  query,
  setQuery,
}: {
  query: string;
  setQuery: (value: string) => void;
}) {
  const [data, setData] = useState<ScoreResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trending, setTrending] = useState<TrendingToken[]>([]);
  const [origin, setOrigin] = useState("");
  const requestId = useRef(0);
  const mainRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async (token: string) => {
    const trimmed = token.trim();
    if (!trimmed) return;
    const id = ++requestId.current;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/score?token=${encodeURIComponent(trimmed)}`);
      const json = await res.json();
      if (id !== requestId.current) return;

      if (!res.ok || !json.ok) {
        throw new Error(json?.error?.message ?? "Could not score that token.");
      }

      setData(json as ScoreResponse);
      const address = (json as ScoreResponse).token.address;
      const url = new URL(window.location.href);
      url.searchParams.set("token", address);
      window.history.replaceState(null, "", url.toString());
    } catch (err) {
      if (id !== requestId.current) return;
      setError((err as Error).message);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  const openToken = useCallback(
    (address: string) => {
      setQuery(address);
      void load(address);
      mainRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [load, setQuery],
  );

  useEffect(() => {
    setOrigin(window.location.origin);
    const fromUrl = new URLSearchParams(window.location.search).get("token");
    void load(fromUrl || DEFAULT_TOKEN);

    fetch("/api/trending")
      .then((res) => res.json())
      .then((json) => {
        if (json?.ok && Array.isArray(json.tokens)) setTrending(json.tokens);
      })
      .catch(() => {
        /* chips are a nicety; the search box still works */
      });
  }, [load]);

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 pt-6">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-fresh text-black shadow-glow">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path
                d="M12 19V5M12 5l-6 6M12 5l6 6"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <div>
            <p className="text-sm font-semibold leading-none">Fresh Money Score</p>
            <p className="mt-1 text-[9px] uppercase tracking-[0.22em] text-muted">Solana · CoinGecko</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <a
            href="#my-bag"
            className="hidden rounded-xl border border-ink-700 bg-ink-850 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white sm:inline-flex"
          >
            My bag
          </a>
          <WalletButton />
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-20">
        <section className="pt-10 sm:pt-14">
          <p className="inline-flex items-center gap-2 rounded-full border border-fresh/25 bg-fresh/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-fresh">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-fresh" />
            Live on-chain data
          </p>

          <h1 className="mt-5 max-w-3xl text-[34px] font-semibold leading-[1.06] tracking-tight sm:text-[56px]">
            Is this token getting{" "}
            <span className="text-fresh">fresh money</span>, or recycling its own?
          </h1>

          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-slate-300">
            Paste any Solana token. We read its actual trades, wallet by wallet, and score 0–100 on how
            much of the buying is new money — not wash volume from wallets trading in circles.
          </p>
        </section>

        <TokenSearch
          query={query}
          onQueryChange={setQuery}
          onSubmit={() => void load(query)}
          onPick={openToken}
          loading={loading}
          activeAddress={data?.token.address}
          trending={trending}
        />

        <div ref={mainRef} className="mt-8 grid scroll-mt-6 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-6">
            {loading && !data && (
              <div className="rounded-3xl border border-ink-700 bg-ink-850/60 p-7">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-11 w-11 rounded-full" />
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-3 w-40" />
                  </div>
                </div>
                <div className="mt-8 flex items-center gap-8">
                  <Skeleton className="h-44 w-44 rounded-full" />
                  <div className="flex-1 space-y-3">
                    <Skeleton className="h-6 w-32" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-4/5" />
                    <Skeleton className="h-4 w-2/3" />
                  </div>
                </div>
              </div>
            )}

            {loading && data && (
              <p className="flex items-center gap-2 text-xs text-muted">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-fresh" />
                Scoring {query.trim() || "token"}…
              </p>
            )}

            {error && (
              <div className="rounded-3xl border border-dangerish/30 bg-dangerish/[0.07] p-6">
                <div className="flex items-start gap-3">
                  <AlertTriangle size={18} className="mt-0.5 shrink-0 text-dangerish" />
                  <div>
                    <p className="text-sm font-semibold text-white">That one didn&apos;t score</p>
                    <p className="mt-1 text-sm leading-relaxed text-slate-300">{error}</p>
                    <p className="mt-2 text-xs leading-relaxed text-muted">
                      Tip: a Solana token address is 32–44 characters. Tickers like BONK, WIF and JUP
                      work too.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {data && !error && <ScoreCard data={data} origin={origin} />}

            <HowItWorks />
          </div>

          <aside className="lg:sticky lg:top-6">
            <BagPanel onOpenToken={openToken} />
          </aside>
        </div>

        <footer className="mt-14 flex flex-col items-start justify-between gap-4 border-t border-white/8 pt-6 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span className="font-semibold text-slate-300">Data by CoinGecko</span>
            <span className="hidden sm:inline">·</span>
            <span>Built for the Long Tail CoinGecko × Solana Hackathon</span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <a
              href="https://www.coingecko.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
            >
              coingecko.com
              <ArrowUpRight size={12} />
            </a>
            <a
              href="/api/actions/fresh-money?token=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
            >
              Blink endpoint
              <ArrowUpRight size={12} />
            </a>
          </div>
        </footer>
      </main>
    </div>
  );
}

const STEPS = [
  {
    icon: Wallet2,
    title: "Every trade, by wallet",
    body: "CoinGecko's token trades endpoint gives the signing wallet for each buy and sell. We group them, so a token with 300 trades and 60 wallets reads very differently from one with 300 trades and 290 wallets.",
  },
  {
    icon: Repeat2,
    title: "Fresh vs recycled",
    body: "Wallets that only bought = new money. Wallets that bought and sold the same token inside the window = round-trip volume. The score is 45% new money, 30% cleanliness, 25% seven-day holder growth.",
  },
  {
    icon: Users,
    title: "Does the crowd grow?",
    body: "The 7-day holders chart shows whether real people keep arriving. Holder growth is the part wash trading cannot fake cheaply, so it carries a quarter of the score.",
  },
];

function HowItWorks() {
  return (
    <section className="rounded-3xl border border-ink-700 bg-ink-900/50 p-6">
      <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">How the score works</h2>
      <div className="mt-5 grid gap-6 sm:grid-cols-3">
        {STEPS.map((step) => (
          <div key={step.title}>
            <span className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-white/5">
              <step.icon size={15} className="text-fresh" />
            </span>
            <h3 className="mt-3 text-sm font-semibold text-white">{step.title}</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">{step.body}</p>
          </div>
        ))}
      </div>
      <p className="mt-5 border-t border-white/8 pt-4 text-[11px] leading-relaxed text-muted">
        Heuristic, not financial advice. Analysis uses the 300 most recent trades of at least $100 per
        token plus the 7-day holders chart — no wallet, no signing, read-only.
      </p>
    </section>
  );
}
