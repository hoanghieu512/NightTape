# Night Tape: judge guide

Night Tape answers one question: if I sell this tokenized US stock on Solana tonight, what do I actually get back? Every recorded number comes from a sell quote that was observed, not from a model.

Every command, route, field name and threshold below is taken from the code in this repository.

## What to check in 5 minutes

1. Open the live app at https://night-tape.vercel.app. The first screen tells one token's night. The token is picked by rule: the largest rise in exit cost from regular hours to the night among unflagged tokens (currently PLTRX). Four session panels (Regular hours, After hours, Overnight, Weekend) give the median exit cost of a $25,000 sell and the RFQ passes. A one-sentence result covers all 90 tokens. Then comes the live exit check: pick a token, press "Check exit now", and three sell sizes come back with exit cost and route. Below that, "The tape" shows the share of the 90 tokens with an RFQ sell quote on each recorded pass, with the bands of the New York session. "Exit cost by session" is a table of all 90 tokens.
2. Check that the deployment is configured: `curl -s "https://night-tape.vercel.app/api/health"`. Look at `ok`, `env` (each required variable is reported as `set` or `missing`, never its value), `universe.tokens` (number of mints in the universe) and `summary.present` / `summary.lastTs` (time of the newest tape line in the summary).
3. Check the market session: `curl -s "https://night-tape.vercel.app/api/market-session"`. Look at `phase`, `dayType`, `nyDate`, `nyTime`, `nextTransition`, `nextRegularOpen`, `lastRegularClose` and `referencePolicy`. No query parameters.
4. List the tokens that are tracked: `curl -s "https://night-tape.vercel.app/api/universe"`. Look at `generatedAt` and `tokens[]` with `mint`, `tokenSymbol`, `underlyingSymbol`, `coinId`, `decimals` and `issuer`. No query parameters. Copy one `mint` for the next steps.
5. Read the recorded summary: `curl -s "https://night-tape.vercel.app/api/tape/summary"`. Look at `meta` (`generatedAt`, `firstTs`, `lastTs`, `passes`, `lines`, `skippedLines`, `sourceFiles`), `phases`, `headline` (per phase: `tokens`, `shareWithRfq`, `shareWithNoOkQuote`, `medianExitCost`), `tokens` and `timeline`. Optional query parameter `mint`: `curl -s "https://night-tape.vercel.app/api/tape/summary?mint=<MINT>"` returns the block of one token (`mint`, `tokenSymbol`, `underlyingSymbol`, `coinId`, `issuer`, `latest`, `flags`, `phases`). An unknown mint returns HTTP 404 with `error` set to `UNKNOWN_MINT`.
6. Run the live exit check for one mint: `curl -s "https://night-tape.vercel.app/api/exit?mint=<MINT>"`. Query parameter `mint` is required and must be a base58 address of 32 to 44 characters (otherwise HTTP 400, `INVALID_MINT`). A mint outside the universe returns HTTP 404 (`UNKNOWN_MINT`). Look at `status`, `fromCache`, `fetchedAt`, `session`, `token`, `cg`, `reference`, `referenceReason`, `sizing`, `quotes` and `telemetry`. Each entry of `quotes` has `side`, `usd`, `status`, `swapType`, `outAmount`, `haircutVsMark` and `quality` (`flags` and `exitCost`).
7. Repeat step 6 within 30 seconds. The same object comes back with `fromCache` set to `true` and no new upstream call.
8. Compare a recorded `phases` entry in the summary for the same mint with the live `quotes` in step 6. The two are produced by the same line-building code (`buildTapeLine`), so field names and haircut formulas are the same.

Error bodies use the field `error`. The codes in the handlers are `SUMMARY_UNAVAILABLE` (503), `UNIVERSE_UNAVAILABLE` (503), `NOT_CONFIGURED` (503, with a `missing` list of variable names), `EXIT_CHECK_FAILED` (500) and `RATE_LIMITED_LOCAL` (429, see the section on the rate guard).

## Run it locally

- Prerequisite: Node 22.18 or newer (tested on Node 24.14.1). The scripts are started as `node scripts/<name>.ts`, which needs Node's built-in type stripping, on by default from Node 22.18.0. `engines.node` in `package.json` is `>=22.12.0`, which is enough for the web app but not for the scripts on Node 22.12 to 22.17.
- Install: `npm ci`
- Keys: the code reads `CG_API_KEY`, `JUPITER_API_KEY` and `FINNHUB_API_KEY`. `.env.example` in the repository root lists the three names with empty values. Never commit a key. `.env` and `.env.*` are listed in `.gitignore`.
- Scripts: they call `loadEnvFromDir()` (`src/lib/env/index.ts`), which reads only `<NIGHTTAPE_ENV_DIR>/.env`. They never read a `.env` in the repository root, so set `NIGHTTAPE_ENV_DIR` to a directory that holds the `.env` file, or export the three variables in the shell.
- Web app: Next.js loads a root `.env` or `.env.local` by its own built-in loading, and `next.config.ts` additionally loads `<NIGHTTAPE_ENV_DIR>/.env` when that variable is set and the file exists. Variables that are already set in the process environment are not overridden.
- Start the app: `npm run dev`
- Run the tests: `npm test` (runs `vitest run`). Type check: `npm run typecheck` (runs `tsc --noEmit`).

## Reproduce the numbers

1. Build the token universe (needs `CG_API_KEY`): `node scripts/build-registry.ts` or `node scripts/build-registry.ts --top N`. It writes `src/registry/universe.json`.
2. Run one recording pass (needs all three keys): `node scripts/record-tape.ts`. It reads `src/registry/universe.json`, prints `set` or `missing` for each key, and appends one JSON line per token to `data/tape/<UTC date>.jsonl`. If the universe file is missing it stops and tells you to run `scripts/build-registry.ts` first. If any of the three keys is missing, it exits with code 1 before any request. After an unexpected error, `main().catch` logs "record-tape failed: <message>" and exits with code 0, on purpose, so that a scheduler loop keeps going. Check the console output.
3. Run the summarizer: `node scripts/summarize-tape.ts`. It reads every `data/tape/*.jsonl` file (sorted by file name) and writes `data/summary/tape-summary.json`. It prints the number of passes, lines, skipped lines and tokens.
4. The recording schedule (every 30 minutes) is not implemented in this repository. For the first recording window, a shell loop on one Mac (not in this repository) ran `node scripts/record-tape.ts` every 30 minutes under `caffeinate`, from 11 Dec 2026 14:50 UTC. Each pass took a few minutes for 90 mints. The raw tape files `data/tape/*.jsonl` (one file per UTC day) ship with the repository, so the summary can be rebuilt. `data/summary/tape-summary.json` is the committed output.

What one tape line contains (`src/tape/line.ts`):

- `ts`: ISO time of the pass for this token.
- `session`: `phase` and `referencePolicy`.
- `mint`, `tokenSymbol`, `coinId`, `underlyingSymbol`.
- `cg`: `priceUsd`, `reserveUsd`, `volume24hUsd` (all can be null).
- `reference`: `price`, `type`, `sourceTimestamp`, or null. `referenceReason` explains a null reference (`not_fetched` or `unavailable`).
- `sizing`: `priceUsd` and `source` (`coingecko`, `jupiter_buy_implied` or `reference`), the mark used to size the sell quotes.
- `quotes`: one entry per request. Fields: `side`, `usd`, `status`, `amountIn`, `router`, `swapType`, `routeLabels`, `outAmount`, `inUsd`, `outUsd`, `priceImpactFraction`, `requestId`, `haircutVsCg`, `haircutVsRef`, `haircutVsMark`, `error`, `ms`.
- `ms`: `cg` and `reference`, the time taken by those two requests.

Quote sizes: sells of 1000, 5000 and 25000 USD (token to USDC) and one buy of 5000 USD (USDC to token). Quote `status` is one of `OK`, `NO_ROUTE`, `INVALID_MINT`, `RATE_LIMITED`, `HTTP_ERROR`, `NETWORK_ERROR` or `SKIPPED` (no request was made, for example `no_mark_price`).

Determinism: `summarizeTape` in `src/tape/summary.ts` is a pure function. The same lines in the same order with the same `generatedAt` give the same JSON. When `generatedAt` is not passed it defaults to the last timestamp seen. The script `scripts/summarize-tape.ts` passes the current time as `generatedAt`, so `meta.generatedAt` differs between runs and the whole file hash will differ too. To check that everything else is identical, run the summarizer twice and hash the file without that line:

```
node scripts/summarize-tape.ts
grep -v '"generatedAt"' data/summary/tape-summary.json | shasum -a 256
node scripts/summarize-tape.ts
grep -v '"generatedAt"' data/summary/tape-summary.json | shasum -a 256
```

The two hashes must match. `meta.generatedAt` is the only key with that name in the summary file.

## How the numbers are computed

- Mark: the CoinGecko on-chain token price in USD (`cg.priceUsd`). It is used to size the sell quotes. If CoinGecko has no usable price, the recorder uses the first price implied by the buy quote (`usdIn / (tokens out)`), and if that is missing too, the reference price. The choice is recorded in `sizing.source`. A usable price is a finite number above 0.
- Reference price: the Finnhub quote field `c` for the underlying stock symbol, valid only when `c > 0` and the timestamp `t > 0`. Its `type` is `LIVE_TRADFI` in the `REGULAR` phase and `LAST_OFFICIAL_CLOSE` in every other phase. Otherwise the reference is unavailable and `reference` is null.
- Sell size to token amount: `floor(usd * 10^decimals / mark)` base units. If the mark is missing or the amount rounds to zero the quote is `SKIPPED` with `error` set to `no_mark_price`.
- Haircut vs mark (`haircutVsMark`, sell quotes only): `1 - receivedUsd / (tokens * mark)`, where `receivedUsd` is `outAmount / 10^6` (USDC has 6 decimals) and `tokens` is `amountIn / 10^decimals`. Here `mark` is `sizing.priceUsd`. `haircutVsCg` and `haircutVsRef` use the same formula with the CoinGecko price and the reference price. A positive value means the quote pays less than the mark. The summary uses only `haircutVsMark`.
- Exit cost: `haircutVsMark` of a sell quote with status `OK` and no quality flag. For a quote with a flag, or a status other than `OK`, the exit cost is null and it is left out of the statistics. `medianExitCost` and `p90ExitCost` are the 50th and 90th percentile (linear interpolation) of the exit costs of one token, phase and size, rounded to 6 decimals. The headline `medianExitCost` is the median of all exit costs of the `25000` USD sells in that phase.
- Session classification (`src/core/session/marketSession.ts`), New York wall clock, start inclusive and end exclusive. On a trading day from Monday to Thursday: `OVERNIGHT_CLOSED` from 00:00, `PRE_MARKET` from 04:00, `REGULAR` from 09:30, `AFTER_HOURS` from 16:00, `OVERNIGHT_CLOSED` from 20:00. On an early-close day `AFTER_HOURS` starts at 13:00 and the evening phase at 17:00. On a Friday the evening phase is `WEEKEND` instead, so `WEEKEND` runs from Friday 20:00 (17:00 on an early-close Friday) through Saturday until Sunday 20:00, and Sunday from 20:00 is `OVERNIGHT_CLOSED` when Monday is a trading day (Sunday stays `WEEKEND` all day when Monday is a holiday or outside the calendar coverage). Tokenized stock market makers quote 24 hours a day on weekdays and leave for the weekend at about these times, as the recorded tape shows. A market holiday is `MARKET_HOLIDAY`. A date outside the calendar coverage in `src/core/calendar/nyse.ts`, or an invalid time, is `UNKNOWN`. `referencePolicy` is `LIVE_TRADFI` in `REGULAR` and `LAST_OFFICIAL_CLOSE` otherwise (`UNKNOWN` when the phase is unknown). The summary recomputes each line's phase from its timestamp with this classifier, and uses the phase stored on the line only when the classifier returns `UNKNOWN`.
- `MARK_SUSPECT` (`src/tape/quality.ts`): both the CoinGecko price and the reference price are finite and above 0, and `abs(cg / reference - 1) > 0.2`. It applies to every quote of that tape line.
- `QUOTE_SUSPECT`: a sell quote whose `haircutVsMark` is below `-0.02`, which means it pays more than 2% above the mark.
- What the summary does with flagged lines: they are still counted in `samples`, `ok`, `rfq`, `noRoute` and in the route shares. An `OK` quote with a flag is counted in `suspect`, and its exit cost is not added to the median or the 90th percentile. In `tokens[mint].flags` the token gets `MARK_SUSPECT` when any of its lines is mark suspect and `QUOTE_SUSPECT` when any of its sell quotes is quote suspect. The live exit check marks each quote with `quality.flags` and sets `quality.exitCost` to null when a flag is set.
- Route types: a quote counts as RFQ when `status` is `OK` and `swapType` is `rfq` (`SizeStats.rfq`, and the headline `shareWithRfq` is the share of tokens with at least one RFQ quote in that phase for the 25000 USD sell). `NO_ROUTE` means the router returned no usable quote (`SizeStats.noRoute`). The headline `shareWithNoOkQuote` is the share of tokens with no `OK` quote at that size in that phase. Any other status except `SKIPPED` is counted in `otherError`. In the recorded OK quotes, `swapType` has three values: `rfq` (15,737), `aggregator` (11,108) and `aggregator+rfq` (9). The code counts a quote as RFQ only when `swapType` is exactly `rfq`, so the 9 mixed quotes count as not RFQ. An OK quote that is not RFQ is reported with its `router`, `swapType` and `routeLabels` as returned by Jupiter.
- Pass grouping: tape lines in the same 10-minute UTC bucket count as one pass in `meta.passes` and in `timeline`.
- Live check cache: a finished check for one mint is served again for 30 seconds (`EXIT_RESULT_TTL_MS`), with `fromCache` set to `true`. Upstream responses are also cached in the server: CoinGecko for 30 seconds and Finnhub for 60 seconds. Jupiter quotes are never cached.
- Jupiter rate guard: at most 40 Jupiter requests in any rolling 60 second window for the whole server process (`JUPITER_MAX_REQUESTS`, `JUPITER_WINDOW_MS`). One live check uses 3 requests (the three sell sizes), or 4 when CoinGecko has no usable price and a buy quote is needed first. When the guard refuses, Jupiter is not called and the API returns HTTP 429 with a `retry-after` header in seconds and the body `{"error":"RATE_LIMITED_LOCAL","retryAfterSeconds":<n>,"telemetry":[...]}`.

## Risk handling and limits

- Night Tape does not trade. It has no wallet connection, no transaction is built (the quote requests carry no taker), and it gives no advice. It reports observed quotes.
- Quotes are indicative. A quote is not a guarantee that a sell of that size would fill at that price.
- Known data issues and the flag that catches each:
  - CoinGecko price far from the Finnhub reference (stale or thin pool, or a different share class): `MARK_SUSPECT`.
  - A sell quote that pays more than 2% above the mark: `QUOTE_SUSPECT`.
  - No reference price: `reference` is null and `referenceReason` says why. `MARK_SUSPECT` cannot be set for that line.
  - No usable quote: `NO_ROUTE` or another non-`OK` status, counted separately and never turned into a cost.
- The recorder runs on one machine, so gaps can happen. Every pass is timestamped, and a gap shows as missing passes in `timeline` (compare the `ts` values) and in `meta.passes`.
- Local rate limiting protects the Jupiter key on the live check (see the rate guard above). The recorder paces its Jupiter requests 1.1 seconds apart and retries a `RATE_LIMITED` response once after 5 seconds.
- Keys live only in the environment of the machine or the deployment, or in a `.env` file outside version control. They are sent in request headers, never in a URL, and they are not written to the tape. Telemetry in the exit check shows only the URL path, never the query string or a header. `GET /api/health` reports only `set` or `missing`.
- Reference prices outside the regular session are the last official close, not a live price. In every recorded line outside `REGULAR`, the reference is `LAST_OFFICIAL_CLOSE` with `sourceTimestamp` 2026-12-11T21:00:00Z (16:00 ET, the Friday close): `c` is the last official close and `t` the close time. In `REGULAR` the timestamps follow the pass times (`LIVE_TRADFI`).

## How CoinGecko is used

- Price, reserve and volume of each mint (the mark): `GET https://pro-api.coingecko.com/api/v3/onchain/simple/networks/solana/token_price/<mint,mint,...>?include_total_reserve_in_usd=true&include_24hr_vol=true&include_market_cap=true`, up to 30 mints per request, key in the `x-cg-pro-api-key` header. It feeds `cg.priceUsd` (the mark and the sell sizing), `cg.reserveUsd` and `cg.volume24hUsd`. The market cap is requested but the tape line does not store it.
- Token universe (`scripts/build-registry.ts`): `GET /rwas/markets?asset_type=stock&per_page=250`, `GET /rwas/{id}/tickers` and `GET /coins/{id}` on the same base URL. They produce `src/registry/universe.json`: the list of Solana mints, their decimals and their underlying stock symbol.
- Attribution: "Data provided by CoinGecko", linked to https://www.coingecko.com/, in the footer of the page.

## How Solana is used

- Quotes: `GET https://api.jup.ag/swap/v2/order?inputMint=<mint>&outputMint=<mint>&amount=<base units>`, key in the `x-api-key` header. For a sell, `inputMint` is the SPL token mint of the tokenized stock and `outputMint` is USDC (`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`). For the buy, the two are swapped. The response feeds `status`, `router`, `swapType`, `routeLabels`, `outAmount`, `inUsd`, `outUsd`, `priceImpactFraction` and `requestId` of each quote, and from `outAmount` the haircut and the exit cost.
- Mints and decimals come from the CoinGecko listing of each token on the Solana network. No wallet is used and nothing is sent to the chain.

## Example figures from the first recording window

These figures come from the first 40 recording passes, 11 Dec 2026 14:50 UTC to 12 Dec 2026 11:45 UTC, 90 Solana mints of 40 tokenized stocks, a $25,000 sell into USDC. They are a fixed record of that window. The live summary replaces them: use `https://night-tape.vercel.app/api/tape/summary` for current numbers. Counts are out of 90 mints, as written in the findings notes of that window.

| Session | Window (UTC) | Mints with an RFQ quote | Mints with no route | Median exit cost |
|---|---|---|---|---|
| REGULAR | 11 Dec 15:20 to 20:50 | about 63 of 90 | 4 of 90 | 0.35 to 0.39% |
| AFTER_HOURS | 11 Dec 21:20 to 12 Dec 00:20 | 61 to 63 of 90 | 4 of 90 | 0.35 to 0.37% |
| AFTER_HOURS (last pass, 19:50 ET) | 12 Dec 00:50 | 19 of 90 | 36 of 90 | 0.50% |
| OVERNIGHT_CLOSED | 12 Dec 01:20 to 04:30 | about 41 of 90 | 13 to 15 of 90 | 0.47% |
| WEEKEND | 12 Dec 05:00 to 11:45 | 32 to 42 of 90 | 14 to 24 of 90 | 0.47 to 0.51% |

Notes on this window: in the first window the 90th percentile exit cost went from about 4 to 6% in the day to 47 to 81% at night. One gap with no pass occurred between 02:50 and 04:30 UTC on 12 Dec (3 passes missing). The window covers one night and one weekend morning only. This table uses the session labels of the first classifier; under the current classifier the OVERNIGHT_CLOSED row (Friday night) belongs to WEEKEND.

## Figures from the full recording

The full recording has 138 passes from 11 Dec 2026 14:50 UTC to 14 Dec 2026 14:47 UTC (Friday 09:50 ET to Monday 09:47 ET), 90 Solana mints, a $25,000 sell into USDC. These are the `headline` values of the committed `data/summary/tape-summary.json`, with phases from the current classifier.

| Session | Passes | Mints with an RFQ quote | Mints with no usable quote | Median exit cost |
|---|---|---|---|---|
| REGULAR | 14 | 64 of 90 (71%) | 3 of 90 | 0.37% |
| AFTER_HOURS | 8 | 63 of 90 (70%) | 4 of 90 | 0.37% |
| OVERNIGHT_CLOSED | 16 | 64 of 90 (71%) | 3 of 90 | 0.37% |
| PRE_MARKET | 11 | 63 of 90 (70%) | 3 of 90 | 0.37% |
| WEEKEND | 89 | 43 of 90 (48%) | 12 of 90 | 0.47% |

Per pass, the number of mints with an RFQ quote falls from 61 of 90 at Friday 19:28 ET to 19 at 19:58 ET and about 40 from 20:28 ET, stays near 40 through Saturday and Sunday, and returns to 60 of 90 at Sunday 20:17 ET, then 60 to 64 overnight and in pre-market on Monday. Gaps longer than 45 minutes with no pass: Friday 21:58 to 23:37 ET and Sunday 05:15 to 07:47 ET.
