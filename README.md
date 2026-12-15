# Fresh Money Score

**A 0–100 read on whether a Solana token is pulling in fresh money — or just recycling its own volume.**

Paste any Solana token, or connect/paste a wallet to score what you hold. Every number comes from live
CoinGecko Onchain data (token trades, holders chart, top holders, wallet balances). Built for the
**Long Tail CoinGecko × Solana Hackathon — Consumer Apps track**.

**Live app:** <https://fresh-money-score.vercel.app>

![Fresh Money Score — BONK hero score, with the live trade window and band badges](public/assets/screenshots/score-hero.png)

---

## What it does

- **Score any Solana token.** Paste a mint address, type a ticker (`BONK`, `WIF`, `PENGU`), or tap a
  popular / trending chip.
- **Hero Fresh Money Score (0–100)** with a color band and an ↑ / ↓ / → trend:

  | Score | Band | Meaning |
  |---|---|---|
  | 70–100 | 🟢 **Strong fresh mix** | The mix is fresh-heavy: mostly first-time buying, little round-tripping, holders growing. |
  | 40–69 | 🟠 **Mixed fresh and recycled** | Some fresh demand, but a large share of volume round-trips. |
  | 0–39 | 🔴 **Mostly recycled** | Volume is dominated by wallets trading in circles. |

  Band labels describe the level (the mix right now), never the direction of the flow. When the
  level and the direction disagree, the card names it in one line under the story: a strong mix
  with fading flow reads "The mix is still strong, but the flow is fading.", and a recycled mix
  with rising flow reads "The mix is weak, but fresh buying is picking up." A mixed band gets no
  line — it already says the read is mixed.

- **One plain-English story sentence** grounded in the actual metrics (no boilerplate).
- **"Why this score?"** — collapsed by default, showing the three plain metrics: **New money %**,
  **Recycled / wash activity %**, and **7-day holder growth %**, plus the trade window, wallet counts
  and top-10 concentration.
- **People Check** — three reads on the holders, from the same trade window: how many are
  **underwater** (and the break-even wall they need to sell without a loss, plus the median
  loss of the underwater holders, so a 96% underwater read with a 5% median loss reads as
  mild, not catastrophic), the **median hold**
  between buying and selling, and what the **first-hour (genesis) buyers** did — still holding or
  already out.
- **Fresh Volume Momentum** — whether the fresh buying is accelerating or drying up: the window
  split into 4 equal slices, fresh buy volume per slice, and the % change of the Theil-Sen
  median trend across all four slices, with an Accelerating / Steady / Declining badge; the
  card flags the read as thin when fewer than 15 fresh buyers bought in the whole window.
  When the read is thin, the headline % and badge are hidden and the card says "Not enough
  data" instead — a bold green number on few buyers flips sign as the window rolls, so it is
  not presented as a verdict. The bars stay: they are the data. The momentum is fresh volume
  in dollars; the score's trend pill is the fresh share, so the two cannot be confused.
- **Net inflow** — buy volume minus sell volume in the window, shown as a pill in the hero
  badges ("Net selling 22.2%" in red, "Net buying" in green, "Net flow neutral" in grey when
  under 2% of turnover) and with its share of turnover in the small line below the story:
  under 2% of turnover it reads "basically neutral", because a few thousand dollars
  on hundreds of thousands of turnover is noise, not a signal. A short window can flip on one
  burst rolling in or out, so the card also shows the net flow over a wider window beside it
  (Live and 30m read against 1h, 1h against 24h) — a green 30m inside a larger outflow reads
  as what it is.
- **Flow cap** — when the money is leaving (net outflow) *and* the fresh buying is falling
  (declining momentum), the score is capped at 49 — below the top of "mixed" — so the headline cannot
  read healthy while sellers are winning. This is a stated guardrail, not a calibrated weight: it
  does not pretend to know how much momentum should matter, it just bounds the headline when the
  flow is clearly against it. The card shows a red "Fading" badge next to the band badge, same
  size, and the reason under the story ("Capped at 49 — net outflow 21% of turnover and fresh
  volume declining 68%"). The tension line above covers the partial case, when only one signal is
  fading.
- **Thin / single-wallet cap** — when the read rests on very few buyers, or one wallet dominates the fresh buying, the score is capped at 65, so a thin sample cannot read as a strong verdict.
- **Score range on thin data** — when confidence is medium or low (under 100 trades, under 30
  buyers, or missing holder history) the ring shows a likely range (say 58–72) instead of one
  precise-looking number; the range narrows as the trade count grows, and stretches down to the
  pessimistic score when the 29-day history check was incomplete.
- **Burst detection** — when over 40% of a window's trades land in a single minute, the card
  flags it as burst-driven: the score leans on a short burst, so read it with care.
- **Fragility flags** — the numbers are never capped or smoothed, but the card names it when a
  read leans on a narrow base: one wallet accounting for 35% or more of the fresh buying
  ("Single-wallet driven"), or holders flipping fast (median hold under 15 minutes with at
  least 30% of buyers already sold). A whale buy is real buying pressure; the flag just says
  the green pills may rest on it.
- **Smart money (lite)** — whether the experienced wallets are accumulating or exiting: the top
  20 buyers by volume are checked for how many different tokens they traded in the 29 days
  before the window (at least 3 counts as experienced), and their net buying is shown — with the
  other wallets' net stated when the two point opposite ways.
- **Confidence badge** — high / medium / low, shown on the card next to the band, driven by trade
  count, buyer count, holder history, history completeness, window coverage, window span, and
  fresh-buyer breadth; it drops a
  level when the 29-day history check was incomplete, the window covers less than half of the
  range selected, the window spans under an hour, or fewer than 15 fresh buyers bought (the
  fresh leg is 45% of the score, so thin fresh data makes the score itself less certain).
- **Liquidity and slippage** — total reserves across the token's pools, and the estimated price
  impact of a $1,000 sell, so a buyer can see whether they can realistically exit.
- **My Bag** — connect a wallet (Phantom / Solflare) or paste any Solana address (there is a
  one-click sample wallet) to score the biggest non-stablecoin position in that wallet.
- **Share / Blink** — copies a shareable link, and the app is a **Solana Action (Blink)** endpoint
  that renders as a card in X, Phantom and other Blink clients.
- `Data by CoinGecko` attribution in the footer.

Deep links: `/?token=<mint>`, `/?bag=<wallet>` (opens straight onto that bag), `/?why=1` (breakdown open), `/?range=<30m|1h|24h>` (score that window).

## Screenshots

| "Why this score?" — the three plain metrics | Fresh Volume Momentum — every buy, coloured by wallet type | My Bag — score what you already hold |
|---|---|---|
| ![Why this score, expanded](public/assets/screenshots/why-this-score.png) | ![Fresh Volume Momentum candlestick chart](public/assets/screenshots/fresh-volume-momentum.png) | ![My Bag on a sample wallet](public/assets/screenshots/my-bag.png) |

All screenshots are the live app at <https://fresh-money-score.vercel.app> reading real CoinGecko Onchain data.

## Quick start

```bash
cd fresh-money-score
cp .env.example .env.local        # then paste your CoinGecko Analyst key
npm install
npm run dev                       # http://localhost:3000
# or
npm run build && npm start
```

Requires Node 18+ (built and verified on Node 22, Next.js 14.2.35, React 18.3).

### Environment

`.env.example`:

```bash
# CoinGecko Onchain API key (Analyst plan). Server-side only — never expose it to the browser.
COINGECKO_API_KEY=

# Optional: a private Solana RPC for wallet connect (defaults to the public mainnet endpoint).
NEXT_PUBLIC_SOLANA_RPC_URL=
```

`COINGECKO_API_KEY` is read **only** inside `lib/coingecko.ts`, which runs exclusively in Next.js
route handlers. It is never prefixed with `NEXT_PUBLIC_`, never sent to the client, and `.env*` is
git-ignored.

## API

| Route | What it returns |
|---|---|
| `GET /api/score?token=<mint or ticker>&range=<live \| 30m \| 1h \| 24h>` | Token metadata + score, band, trend, metrics, story, People Check, Momentum, smart money, and liquidity |
| `GET /api/my-bag?wallet=<address>` | Wallet total, non-stable holdings, and the score of the biggest position |
| `GET /api/trending` | Trending Solana base tokens from trending pools (the chips) |
| `GET /api/actions/fresh-money?token=<mint>` | Solana Actions metadata (`type: "action"`) |
| `POST /api/actions/fresh-money?token=<mint>` | Blink response (`type: "message"`) with the score line |
| `GET /actions.json` | Actions registry for Blink clients |

```bash
curl "http://localhost:3000/api/score?token=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"
curl "http://localhost:3000/api/my-bag?wallet=GNu9PBWSCpGG3u2EowdPAE2DWS9Ufy9YoW9kBrCK4ftC"
```

Errors are JSON: `{ "ok": false, "error": { "code": "token_not_found", "message": "…" } }` with a
matching HTTP status (400 bad input, 404 unknown token/address, 429 CoinGecko rate limit, 5xx upstream).

## How the score works

All inputs are wallet-level and come from CoinGecko. Nothing is simulated.

1. **Trade window.** The **300 most recent trades of at least $100** for the token
   (the "Live" view), or a fixed lookback — **30m, 1h or 24h** — via the
   trades/range endpoint (`/onchain/networks/solana/tokens/{address}/trades/range`,
   cursor pagination, up to 1,000 trades). A hot token can do thousands of trades in a
   day, so the range fetch is capped and the card shows the actual window covered, which
   can be shorter than the range picked — a busy token's "24h" can be its last 1.35h. The
   card states the coverage ("covers 1.4h of 24h selected") and confidence drops a level
   when less than half of the requested window is covered. Holder growth always uses the
   7-day chart whatever the range. There is no 1y option: the range endpoint caps a window at
   30 days per call. The $100 floor stretches the window from minutes to hours —
   for hot tokens at peak it can be under an hour (observed ~57 minutes for BONK, WIF and JUP),
   for quieter tokens it reaches hours or ~a day. Each trade gives the signing wallet, side
   (buy/sell) and USD volume. Scores for different tokens therefore cover different spans —
   the window is always shown on the card, and the score is a read on that window, not on the
   token's whole history.
2. **New money %** — share of **buy volume** that came from wallets trading the token for the
   first time in the **29 days before the window** (`/networks/solana/wallets/{address}/trades`
   with `token`, `from` and `to`). A wallet that traded the token before does not count as fresh
   demand, even if it only bought inside the window. When the history check fails for a wallet,
   that wallet falls back to the in-window read (bought and never sold back inside the window)
   and the card flags the history as incomplete, instead of guessing.
3. **Recycled / wash activity %** — share of **all volume** from wallets that appear on **both**
   sides of the tape (bought and sold the same token in the window), plus any trade CoinGecko flags
   as anomalous. This is what round-trip / wash trading looks like from the outside.
4. **7-day holder growth %** — first vs last point of `/tokens/{address}/holders_chart?days=7`.
5. **Score**

   ```
   score = 0.45 × freshMoney      (new money %, first-time buyers, 60%+ earns full marks)
         + 0.30 × cleanliness     (100 − recycled %)
         + 0.25 × holderGrowth    (−4% → 0, +8% → 100)
         − concentration penalty  (top-10 holders above 60% of supply)
   ```

6. **Trend (↑/→/↓)** — the fresh share (percentage points of buy volume from first-time buyers)
   on the **recent half** of the window vs the **earlier half**; a ≥5-point swing sets the arrow.
   The trend is the share, the momentum is the volume in dollars — they are named differently on
   the card so they cannot be confused.
7. **Confidence** — `high` with ≥100 trades from ≥30 buyers and holder history, `medium` with
   ≥30 trades from ≥10 buyers, otherwise `low`. Then four honesty drops, one level each: an
   incomplete 29-day history check, a window covering less than half of what was asked for
   (a busy token's "24h" can be its last 1.35h), a window spanning under an hour (one market
   regime — Live and the 30m range on a hot token top out at medium; a quiet token whose Live
   window spans hours is unaffected), and thin fresh data (fewer than 15 distinct first-time
   buyers — the fresh leg is 45% of the score, so it then rests on few wallets; the same flag
   widens the range and hides the momentum headline). Below 30 trades the score is withheld (`null`)
   rather than guessed, and the story says so. The card shows the confidence as a badge next to
   the band, with the reason (trade count, buyer count, holder history, history completeness,
   window coverage, window span, fresh-buyer breadth) in the breakdown. A window of many trades from a handful of wallets is less
   trustworthy than the same trades from many wallets, which is why buyer count is part of the
   rule.
8. **Score range** — when a score exists it carries an interval, not just a point. The half-width
   shrinks with sample size (±15 at 30 trades, ±5 at 100, ±2 at 300+), and widens by 5 points
   when the fresh data is thin (fewer than 15 distinct first-time buyers), because the fresh
   leg — 45% of the score — then rests on few wallets. When the 29-day history
   check failed for some wallets, the low end extends to the pessimistic score — the same formula
   with unknown wallets counted as NOT fresh. The card shows the range instead of the number when
   confidence is medium or low; on high confidence it shows the number.
9. **Burst detection** — the densest 60-second span of the window (sliding window, so a burst
   straddling a clock minute is not split). Over 40% of trades in one minute with 30+ trades
   flags the window as burst-driven. A burst can be genuine news, not manipulation — the flag
   only says the score leans on one minute of trading.

## People Check

Same trade window as the score (Live's 300 trades, or the picked 30m / 1h / 24h range, up to
1,000 trades), but about the holders instead of the price. Each trade
carries its executed price (`price_to_in_usd` for buys, `price_from_in_usd` for sells) and the
tokens moved, so per wallet we know its average entry price, its net holding (bought minus
sold), and its first buy → first sell times.

1. **Underwater** — among wallets that bought more than they sold in the window (current
   holders, as far as the window can see) with a known average entry price: the share whose
   entry is above the current price, the share of their buy volume, and the **break-even wall**
   (their volume-weighted average entry — the price the token must reach for them to sell
   without a loss). Underwater holders are waiting to sell at breakeven, so a high share is
   overhead supply sitting above the price. The % alone is binary, so the card also shows the
   **median loss** of the underwater holders (as a % of their average entry price): 96%
   underwater with a 5% median loss is a mild dip, with a 40% median loss it is a rout. The card
   also states how much of the buying the read describes — the holders' buy volume as a share of all buy volume. On a flipper-heavy
   token that share can be a few percent, in which case the card says so ("a thin slice"):
   the underwater % is a cliff — entries cluster in a tight band, so a small price move
   through the wall flips most holders from underwater to above water at once. When fewer than
   30 holders can be priced, the card says the sample is small and the % is noisy.
2. **Musical chairs** — the **median** minutes from a wallet's first buy to its first sell after
   it (median, not mean, so one diamond hand cannot hide a hundred flippers), and the share of
   buyers who sold after buying. Needs at least 3 wallets that sold to report a median.
3. **Genesis buyers** — wallets whose first buy landed in the **first hour of the window**:
   how many, how much they bought, and the share still holding. When holder history confirms
   the window starts near launch, the card says "Launch hour"; otherwise it says "First hour in
   view", because for an older token the window's first hour is not the token's first hour.

The card colours each headline number: red means the holders are working against a buyer
(most underwater, very short holds, early buyers gone), green means they are on the buyer's
side (few underwater, long holds, early buyers still in), amber sits between.

**Limits.** "Holders" means net buyers inside the window — a wallet that bought before the
window is invisible. The underwater read needs the current price and per-trade prices; when
either is missing it reports nothing rather than guessing. The first-hour read is only the
launch hour for tokens young enough that the window covers their life.

**Honest limits.** A wallet that bought and sold is *statistically* a round-trip, not proven wash
trading — market makers look the same from the outside, which is why the app says "recycled / wash
activity". `tx_from_address` is the signing wallet; aggregator routes can make one wallet appear on
many pairs. The window covers the 300 most recent ≥$100 trades (Live) or the picked 30m / 1h /
24h range (up to 1,000 trades), so its length varies with volume and two tokens' scores are
not measured over identical spans. The 45/30/25 weights and the 60% /
−4% / +8% calibration points are heuristic choices, not fitted to outcomes — there is no backtest
yet, so the score is a principled heuristic, not a validated predictor. This is a heuristic signal
for consumers, **not financial advice**.

## Fresh Volume Momentum

The score is a snapshot; momentum says whether the fresh buying behind it is accelerating or
drying up. The window is split into 4 equal time slices and fresh buy volume (same first-time
definition as the score) is read per slice. The headline is the % change of the **Theil-Sen
median trend** across all four slices: the median of the six pairwise slopes, with the fitted
line's value at the last slice minus its value at the first, as a % of the fitted first value.
The median slope is used deliberately — a least-squares line on 4 points is swung by one
outlier slice (one $7.5K first slice against $640/$724 slices reads −88% by least squares and
about −66% by the median slope). **≥ +20% is Accelerating, ≤ −20% is Declining, anything between
is Steady**. A fitted line that starts at or below 10% of the mean and ends above it reads as
Accelerating ("From zero" — no % can be computed from nothing). Using all four slices means one
endpoint — a mid-window spike or a quiet first hour — cannot set the badge on its own. A single
number still cannot capture a spike-then-fall shape, so the card shows the four slices as bars
plus the count of new buyers in the latest slice: the bars are the real read, the % is only the
overall direction. When fewer than 15 distinct fresh buyers bought in the whole window the card
says the read is thin and replaces the headline % and badge with "Not enough data", because one
wallet can move the bars. The momentum is fresh **volume** in
dollars; the score's trend pill is the fresh **share** (percentage points) — the two are named
differently on the card so they cannot be confused: the share can hold while the dollars fall.

It needs the score's 30-trade floor — on a thin window the
shape is noise, so the panel simply does not render. It does not change the score; it is a
separate read on the same data, so it costs no extra API calls.

## Smart money and liquidity

**Smart money (lite).** The question is not just whether the buying is fresh, but whether the
wallets doing it have done this before. For the top 20 buyers by volume, the app checks the
wallet-trades endpoint with NO token filter and counts how many DIFFERENT tokens the wallet
traded in the 29 days before the window (from its most recent 100 trades, excluding SOL, which
sits on one side of nearly every Solana swap). A wallet counts as experienced when it traded at
least 3 different tokens — a bot hammering one token clears "any trade" but not this. The panel
shows how many of the top 20 are experienced, how much they bought (and what share of all
buying that is), and their net position — buy volume minus sell volume in the window — labelled
accumulating, exiting, or even. When the experienced wallets and everyone else point opposite
ways, the panel says so: the other wallets' net is stated next to the overall net inflow. Only
the top 20 are checked, because each check is an API call; the long tail stays unchecked. If
every check fails, the panel does not render at all — there is no read, not a "zero smart
money" read. "Experienced" is a proxy for breadth of activity, not a guarantee of skill: a busy
wallet can still be wrong. Realized profit or win rate would be a stronger read, but it needs
each wallet's full trade history (many paginated calls per wallet) and is not in this build.

**Liquidity and slippage.** The token endpoint reports total reserves across the token's pools
(`total_reserve_in_usd`) — the depth a seller sells into. The card shows the reserves and the
estimated price impact of a $1,000 sell, constant-product approximation: impact ≈ size /
(reserve + size). Under 1% reads green, 1–5% amber, over 5% red. It is a rough guide, not a
quote: reserves move, the estimate ignores fees and routing, and a token with deep reserves
on paper can still be hard to exit if the pools are fragmented.

## How the CoinGecko API is used

Base URL `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key: $COINGECKO_API_KEY`
(all calls server-side, `lib/coingecko.ts`):

| Endpoint | Used for |
|---|---|
| `/onchain/networks/solana/tokens/{address}` | Name, symbol, image, price, market cap, 24h volume, total reserves (liquidity) |
| `/onchain/networks/solana/tokens/multi/{addresses}` | One call for the icons/metadata of a wallet's holdings |
| `/onchain/networks/solana/tokens/{address}/trades?trade_volume_in_usd_greater_than=100` | Wallet-level trades → new money, recycled volume, trend |
| `/onchain/networks/solana/tokens/{address}/trades/range?from=…&to=…` | Time-window trades (30m / 1h / 24h picker), cursor pages of 300, up to 1,000 trades |
| `/onchain/networks/solana/wallets/{address}/trades?token=…&from=…&to=…` | 29-day history per buyer wallet → first-time check (first page only, `per_page=1`) |
| `/onchain/networks/solana/wallets/{address}/trades?from=…&to=…` | Same endpoint, no token filter → distinct-token count per wallet for the smart-money read (top 20 buyers, first 100 trades) |
| `/onchain/networks/solana/tokens/{address}/holders_chart?days=7` | 7-day holder count → holder growth |
| `/onchain/networks/solana/tokens/{address}/top_holders` | Top-10 concentration (scoring penalty + "why" panel) |
| `/onchain/wallets/{address}/balances?networks=solana` | "My Bag": wallet holdings and their value |
| `/onchain/networks/solana/trending_pools` | Trending chips under the search bar |
| `/onchain/search/pools?query=…&network=solana` | Ticker → mint address (`BONK`, `wif`, …) |
| `/coins/markets?ids=…` | 24h price change for the token card |

Responses are cached with `next.revalidate` (60s for live scoring data, 120–300s for metadata), and
the responses carry `Cache-Control: s-maxage` headers. The key never leaves the server.

## How Solana is used

- **Token identity** is the SPL mint address; popular chips are pinned, everything else resolves
  through CoinGecko search.
- **Wallet connect** uses `@solana/wallet-adapter-react` + `@solana/wallet-adapter-react-ui` with the
  Phantom and Solflare adapters, over `NEXT_PUBLIC_SOLANA_RPC_URL` (public mainnet by default).
- **My Bag** sends only the public key to `/api/my-bag`; the app **never asks for a signature** and
  never sends a transaction. Wallet data is read-only.
- **Blink (Solana Actions)**:
  - `app/actions.json/route.ts` publishes the rules (`/api/actions/**`).
  - `app/api/actions/fresh-money/route.ts` answers `GET` (action card) and `POST` (`type: "message"`
    with the score line), with the Actions CORS headers, `X-Action-Version` and
    `X-Blockchain-Ids: solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`.
  - Paste `https://<your-host>/api/actions/fresh-money?token=<mint>` into X or Phantom to render the
    card; the icon is `public/fresh-money-icon.png`.

## Project structure

```
app/
  page.tsx                     # home
  layout.tsx                   # metadata, wallet provider, global styles
  providers.tsx                # ConnectionProvider + WalletProvider + WalletModalProvider
  globals.css                  # Tailwind + dark theme + wallet-adapter theme overrides
  components/
    Dashboard.tsx              # page state, token loading, layout, footer
    TokenSearch.tsx            # search + popular/trending chips
    ScoreCard.tsx              # hero score, band, trend, story, "Why this score?", People Check, Momentum, Smart money, share/blink
    BagPanel.tsx               # My Bag: connect / paste / sample wallet
    WalletButton.tsx           # client-only WalletMultiButton
    ui.tsx                     # badge, fading badge, net flow pill, trend pill, metric bar, skeletons
    api-types.ts               # shared response types
  api/
    score/route.ts             # GET /api/score
    my-bag/route.ts            # GET /api/my-bag
    trending/route.ts          # GET /api/trending
    actions/fresh-money/route.ts  # Blink GET/POST/OPTIONS
  actions.json/route.ts        # Blink registry
lib/
  coingecko.ts                 # server-only API client + response mapping
  score.ts                     # pure scoring engine (window stats, trend, story, People Check, Momentum, smart money, slippage)
  score-service.ts             # token → score orchestration
  format.ts                    # number/price/percent formatting
```

## Attribution

**Data by CoinGecko** — powered by the CoinGecko Onchain API (Analyst). Solana wallet connect via
`@solana/wallet-adapter`. Built for the Long Tail CoinGecko × Solana Hackathon, Consumer Apps track.
