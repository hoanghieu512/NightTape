// Builds src/registry/universe.json from CoinGecko only. Usage: node scripts/build-registry.ts [--top N]
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { requireEnvOrExit } from "../src/lib/env/index.ts";
import {
  fetchCoinSolanaListing,
  fetchRwaMarkets,
  fetchRwaTickerCoinIds,
  type CoinGeckoOptions,
} from "../src/providers/coingecko/client.ts";
import { dedupeByMint, parseTopN, rankStocksByMarketCap, type Universe, type UniverseEntry } from "../src/tape/registry.ts";
import { createPacer, realFetch } from "./shared.ts";

const MIN_GAP_MS = 250;

async function main(): Promise<void> {
  const env = requireEnvOrExit(["CG_API_KEY"]);
  const topN = parseTopN(process.argv.slice(2));
  const opts: CoinGeckoOptions = { apiKey: env.CG_API_KEY as string, fetchImpl: realFetch };
  const pace = createPacer(MIN_GAP_MS);

  await pace();
  const marketsResult = await fetchRwaMarkets(opts);
  if (!marketsResult.ok) {
    console.error(`Could not list stocks: ${marketsResult.message}`);
    process.exit(1);
  }
  const stocks = rankStocksByMarketCap(marketsResult.data);
  const selected = stocks.slice(0, topN);

  const entries: UniverseEntry[] = [];
  const seenCoins = new Set<string>();
  let listingsFound = 0;

  for (const stock of selected) {
    await pace();
    const tickersResult = await fetchRwaTickerCoinIds(opts, stock.rwaId);
    if (!tickersResult.ok) {
      console.warn(`${stock.symbol}: tickers failed (${tickersResult.message})`);
      continue;
    }
    for (const coinId of tickersResult.data) {
      if (seenCoins.has(coinId)) continue;
      seenCoins.add(coinId);
      await pace();
      const coinResult = await fetchCoinSolanaListing(opts, coinId);
      if (!coinResult.ok) {
        console.warn(`${stock.symbol}: coin ${coinId} failed (${coinResult.message})`);
        continue;
      }
      const listing = coinResult.data;
      if (listing === null) continue;
      listingsFound += 1;
      entries.push({
        rwaId: stock.rwaId,
        underlyingSymbol: stock.symbol,
        underlyingName: stock.name,
        coinId: listing.coinId,
        tokenName: listing.tokenName,
        tokenSymbol: listing.tokenSymbol,
        mint: listing.mint,
        decimals: listing.decimals,
        verification: {
          chain: ["/rwas/markets", `/rwas/${stock.rwaId}/tickers`, `/coins/${listing.coinId}`],
          verifiedAt: new Date().toISOString(),
        },
      });
    }
  }

  const unique = dedupeByMint(entries);
  const universe: Universe = { generatedAt: new Date().toISOString(), source: "coingecko", entries: unique };
  const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/registry/universe.json");
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, `${JSON.stringify(universe, null, 2)}\n`, "utf8");

  console.log(
    `Stocks scanned: ${selected.length} of ${stocks.length}. Solana listings found: ${listingsFound}. ` +
      `Unique mints written: ${unique.length}.`,
  );
}

main().catch((error: unknown) => {
  console.error(`build-registry failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exit(1);
});
