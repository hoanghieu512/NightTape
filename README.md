# Night Tape

If I sell this tokenized US stock on Solana tonight, what do I actually get back? Night Tape records real Jupiter sell quotes for 90 tokenized US stock mints around the clock and shows what the exit cost was in each phase of the New York session. The numbers are observed quotes, not a model.

Submission for the Superteam Long Tail hackathon, Trading & Financial Markets track.

## Live app

https://night-tape.vercel.app

## Demo video

https://youtu.be/GMKDtj05O2c (2:40)

## Screenshots

![Desktop view](docs/screenshots/desktop.png)

![Mobile view](docs/screenshots/mobile.png)

![The tape](docs/screenshots/tape.png)

## What you see

- The first screen tells one token's night. The token is picked by rule: the largest rise in exit cost from regular hours to the night among unflagged tokens. Four session panels (Regular hours, After hours, Overnight, Weekend) give the median exit cost of a $25,000 sell and the RFQ passes.
- A one-sentence result across all 90 tokens.
- The live exit check: pick a token, press "Check exit now", and three sell sizes come back with exit cost and route.
- "The tape": the share of the 90 tokens with an RFQ sell quote on each recorded pass, with the bands of the New York session.
- "Exit cost by session": a table of all 90 tokens.

## How it works

- A recorder (`scripts/record-tape.ts`) runs one pass over 90 Solana mints of tokenized US stocks. The first recording window ran a pass every 30 minutes from a shell loop outside this repository.
- For each mint it asks Jupiter for sells of $1,000, $5,000 and $25,000 into USDC, and one $5,000 buy. It stores one JSON line per token and pass in `data/tape/<UTC date>.jsonl`.
- The mark is the CoinGecko on-chain token price. Exit cost is the haircut of a sell quote against that mark: `1 - received USD / (tokens * mark)`.
- Each line carries the phase of the New York session (pre-market, regular, after hours, overnight, weekend, holiday), computed from an NYSE calendar. A Finnhub price of the underlying stock is stored as a reference. Outside regular hours it is the last official close.
- Quality flags: `MARK_SUSPECT` when the CoinGecko price and the reference differ by more than 20%, and `QUOTE_SUSPECT` when a sell pays more than 2% above the mark. A flagged quote is kept but is not counted in the median exit cost.
- `scripts/summarize-tape.ts` turns the tape files into `data/summary/tape-summary.json`, which the page and `/api/tape/summary` serve.

## How CoinGecko API is used

- On-chain token price: `/onchain/simple/networks/solana/token_price/<mints>` gives the price (the mark and the sell sizing), the pool reserve and the 24 hour volume of each mint, up to 30 mints per request.
- Token universe (`scripts/build-registry.ts`): `/rwas/markets?asset_type=stock`, `/rwas/{id}/tickers` and `/coins/{id}` produce `src/registry/universe.json`, the list of Solana mints with decimals and underlying stock symbol.
- The key is sent in the `x-cg-pro-api-key` header. Details are in [JUDGE.md](JUDGE.md#how-coingecko-is-used).

## How Solana is used

- Quotes come from the Jupiter swap v2 order endpoint (`https://api.jup.ag/swap/v2/order`). For a sell, the input is the SPL mint of the tokenized stock and the output is the USDC mint (`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`).
- The response gives the router, swap type (`rfq` or aggregator), route labels and output amount, from which the exit cost is computed.
- No wallet is connected, no transaction is built and nothing is sent to the chain.

## Run it locally

- Node 22.18 or newer (tested on Node 24.14.1). The scripts run TypeScript directly with `node scripts/<name>.ts`, which needs Node's built-in type stripping, on by default from 22.18.0.
- `npm ci`
- Keys: `CG_API_KEY`, `JUPITER_API_KEY` and `FINNHUB_API_KEY`. `.env.example` lists the names. The web app (`npm run dev`) loads a `.env` or `.env.local` in the repository root. The scripts read only `<NIGHTTAPE_ENV_DIR>/.env`, so set `NIGHTTAPE_ENV_DIR` or export the three variables. Variables already set in the process win.
- `npm run dev` starts the app. `npm test` runs the tests. `npm run typecheck` runs the type check.
- Scripts: `node scripts/build-registry.ts` (universe), `node scripts/record-tape.ts` (one pass), `node scripts/summarize-tape.ts` (summary).

## Reproduce the numbers

The raw tape files `data/tape/*.jsonl` ship with the repository, and `node scripts/summarize-tape.ts` rebuilds `data/summary/tape-summary.json` from them. Apart from `meta.generatedAt`, the output is the same on every run. [JUDGE.md](JUDGE.md) has the five-minute check, the field list, the formulas and the hash check.

## Risk handling and limits

- No trading: no wallet, no transaction, no advice. Quotes are indicative and do not guarantee a fill.
- Suspect data is flagged (`MARK_SUSPECT`, `QUOTE_SUSPECT`). Missing routes are counted as no route and never turned into a cost.
- The recorder ran on one machine, so gaps are possible. Every pass is timestamped.
- The live check is rate limited to 40 Jupiter requests per rolling minute and cached for 30 seconds.
- Outside regular hours the reference price is the last official close, not a live price. Keys stay in the environment and are never written to the tape.

## New work statement

Night Tape started on 11 Dec 2026 from a fresh repository. Its first commit (e9a81a5) brought in provider-free modules from the author's earlier project AfterBell, built 3 to 9 Dec 2026 (inside this hackathon's window) for a different hackathon. Those modules are: the NYSE calendar and New York session classifier (`src/core/calendar`, `src/core/session`, `src/core/time`), the shared models, risk engine and thresholds (`src/core/models`, `src/core/risk`), the Finnhub reference price provider and its fixtures (`src/providers/finnhub`), the snapshot store (`src/providers/snapshots`), the caching fetch helper (`src/server/cachingFetch.ts`), small UI parse and type helpers (`src/lib/ui`) and the configs.

Everything else is new in Night Tape (11 to 13 Dec): the CoinGecko universe builder, the Jupiter quote provider, the tape recorder and the recorded data, the tape summary and quality flags, the live exit check with its rate guard and cache, the five API routes, the whole web UI and the identity.

## Attribution

Data provided by CoinGecko: https://www.coingecko.com/
