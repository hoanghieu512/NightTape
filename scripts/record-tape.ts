// Runs one recording pass over src/registry/universe.json. Usage: node scripts/record-tape.ts
import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PriceSnapshot } from "../src/core/models/index.ts";
import { getMarketSession } from "../src/core/session/marketSession.ts";
import { requireEnvOrExit } from "../src/lib/env/index.ts";
import { fetchOnchainSimplePrices } from "../src/providers/coingecko/client.ts";
import type { OnchainPrice } from "../src/providers/coingecko/mappers.ts";
import { createFinnhubReferenceProvider } from "../src/providers/finnhub/reference.ts";
import type { JupiterQuoteResult } from "../src/providers/jupiter/classify.ts";
import { fetchJupiterOrder } from "../src/providers/jupiter/client.ts";
import {
  BUY_SIZES_USD,
  SELL_SIZES_USD,
  USDC_MINT,
  buyAmountBaseUnits,
  impliedPriceFromBuy,
  pickSizingMark,
  sellAmountBaseUnits,
} from "../src/tape/amounts.ts";
import { buildTapeLine, type TapeQuoteInput } from "../src/tape/line.ts";
import { parseUniverse, type UniverseEntry } from "../src/tape/registry.ts";
import { createPacer, realFetch, sleep } from "./shared.ts";

const CG_GAP_MS = 250;
const FINNHUB_GAP_MS = 1100;
const JUPITER_GAP_MS = 1100;
const RATE_LIMIT_WAIT_MS = 5000;

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function main(): Promise<void> {
  const env = requireEnvOrExit();
  const cgKey = env.CG_API_KEY as string;
  const jupiterKey = env.JUPITER_API_KEY as string;
  const finnhubKey = env.FINNHUB_API_KEY as string;

  let universeText: string;
  try {
    universeText = await readFile(path.join(rootDir, "src/registry/universe.json"), "utf8");
  } catch {
    console.error("Missing src/registry/universe.json. Run scripts/build-registry.ts first.");
    process.exit(1);
  }
  const universe = parseUniverse(universeText);
  if (universe === null) {
    console.error("src/registry/universe.json is not a valid universe file.");
    process.exit(1);
  }
  const entries = universe.entries;

  const now = new Date();
  const session = getMarketSession(now);

  // CoinGecko prices, reserve and volume, batched.
  const cgStart = Date.now();
  const cgPace = createPacer(CG_GAP_MS);
  await cgPace();
  const cgOutcome = await fetchOnchainSimplePrices(
    { apiKey: cgKey, fetchImpl: realFetch },
    entries.map((e) => e.mint),
    cgPace,
  );
  const cgMs = Date.now() - cgStart;
  for (const message of cgOutcome.errors) console.warn(`CoinGecko: ${message}`);

  // Finnhub reference per unique underlying symbol.
  const finnhub = createFinnhubReferenceProvider({ apiKey: finnhubKey, fetchImpl: realFetch });
  const finnhubPace = createPacer(FINNHUB_GAP_MS);
  const references = new Map<string, { snapshot: PriceSnapshot; ms: number }>();
  for (const symbol of new Set(entries.map((e) => e.underlyingSymbol))) {
    await finnhubPace();
    const start = Date.now();
    const snapshot = await finnhub.getReferencePrice(symbol, session);
    references.set(symbol, { snapshot, ms: Date.now() - start });
  }

  // Jupiter quotes per token.
  const jupiterPace = createPacer(JUPITER_GAP_MS);
  const quote = async (inputMint: string, outputMint: string, amount: string): Promise<{ result: JupiterQuoteResult; ms: number }> => {
    const start = Date.now();
    await jupiterPace();
    let result = await fetchJupiterOrder({ apiKey: jupiterKey, fetchImpl: realFetch, inputMint, outputMint, amount });
    if (result.status === "RATE_LIMITED") {
      await sleep(RATE_LIMIT_WAIT_MS);
      await jupiterPace();
      result = await fetchJupiterOrder({ apiKey: jupiterKey, fetchImpl: realFetch, inputMint, outputMint, amount });
    }
    return { result, ms: Date.now() - start };
  };

  const dateUtc = now.toISOString().slice(0, 10);
  const outDir = path.join(rootDir, "data", "tape");
  await mkdir(outDir, { recursive: true });
  const outFile = path.join(outDir, `${dateUtc}.jsonl`);

  for (const entry of entries) {
    const cg: OnchainPrice | undefined = cgOutcome.prices[entry.mint];
    const reference = references.get(entry.underlyingSymbol);
    const referencePrice = reference?.snapshot.priceUsd ?? null;
    const quotes = await recordQuotes(entry, cg?.priceUsd ?? null, referencePrice, quote);
    const line = buildTapeLine({
      now,
      token: {
        mint: entry.mint,
        tokenSymbol: entry.tokenSymbol,
        coinId: entry.coinId,
        underlyingSymbol: entry.underlyingSymbol,
        decimals: entry.decimals,
      },
      cg: cg === undefined ? null : { priceUsd: cg.priceUsd, reserveUsd: cg.reserveUsd, volume24hUsd: cg.volume24hUsd },
      reference: reference?.snapshot ?? null,
      quotes,
      ms: { cg: cgMs, reference: reference?.ms ?? null },
    });
    await appendFile(outFile, `${JSON.stringify(line)}\n`, "utf8");
    const summary = line.quotes.map((q) => `${q.side}${q.usd}:${q.status}`).join(" ");
    console.log(`${entry.tokenSymbol} ${summary}`);
  }
  console.log(`Wrote ${entries.length} lines to data/tape/${dateUtc}.jsonl`);
}

type QuoteFn = (inputMint: string, outputMint: string, amount: string) => Promise<{ result: JupiterQuoteResult; ms: number }>;

/**
 * Requests the buy quotes first, then the sell quotes for one token.
 * Sells are sized from the best available mark (CoinGecko, buy-implied, reference).
 * Sells with no mark are recorded as skipped.
 */
async function recordQuotes(
  entry: UniverseEntry,
  cgPrice: number | null,
  referencePrice: number | null,
  quote: QuoteFn,
): Promise<TapeQuoteInput[]> {
  const quotes: TapeQuoteInput[] = [];
  let buyImpliedPriceUsd: number | null = null;
  for (const usd of BUY_SIZES_USD) {
    const amount = buyAmountBaseUnits(usd);
    if (amount === null) continue;
    const { result, ms } = await quote(USDC_MINT, entry.mint, amount);
    quotes.push({ side: "buy", usd, amountBaseUnits: amount, result, ms });
    if (buyImpliedPriceUsd === null && result.status === "OK") {
      buyImpliedPriceUsd = impliedPriceFromBuy(usd, result.outAmount, entry.decimals);
    }
  }
  const mark = pickSizingMark({ cgPriceUsd: cgPrice, buyImpliedPriceUsd, referencePriceUsd: referencePrice });
  for (const usd of SELL_SIZES_USD) {
    const amount = sellAmountBaseUnits(usd, mark.priceUsd, entry.decimals);
    if (amount === null) {
      quotes.push({ side: "sell", usd, amountBaseUnits: null, result: null, skipReason: "no_mark_price", ms: null });
      continue;
    }
    const { result, ms } = await quote(entry.mint, USDC_MINT, amount);
    quotes.push({ side: "sell", usd, amountBaseUnits: amount, result, ms });
  }
  return quotes;
}

main().catch((error: unknown) => {
  console.error(`record-tape failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exit(0);
});
