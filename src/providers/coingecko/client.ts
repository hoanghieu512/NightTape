import type { FetchLike, ProviderResult } from "../types.ts";
import {
  batchMints,
  mapCoinSolanaListing,
  mapOnchainSimplePrices,
  mapRwaMarkets,
  mapRwaTickerCoinIds,
  type OnchainPrice,
  type RwaMarket,
  type SolanaListing,
} from "./mappers.ts";

export const COINGECKO_BASE_URL = "https://pro-api.coingecko.com/api/v3";
export const MAX_MINTS_PER_PRICE_REQUEST = 30;

export type CoinGeckoOptions = {
  apiKey: string;
  fetchImpl: FetchLike;
  baseUrl?: string;
  now?: () => Date;
};

type RawResult = { ok: true; status: number; body: string } | { ok: false; status: number | null; message: string };

/** One GET with the key in a header. Failure messages carry the endpoint label only, never a URL or a key. */
async function getText(opts: CoinGeckoOptions, pathAndQuery: string, label: string): Promise<RawResult> {
  const base = opts.baseUrl ?? COINGECKO_BASE_URL;
  let status: number;
  let body: string;
  try {
    const res = await opts.fetchImpl(`${base}${pathAndQuery}`, {
      method: "GET",
      headers: { "x-cg-pro-api-key": opts.apiKey, accept: "application/json" },
    });
    status = res.status;
    body = await res.text();
  } catch {
    return { ok: false, status: null, message: `${label}: network error` };
  }
  if (status !== 200) return { ok: false, status, message: `${label}: HTTP ${status}` };
  return { ok: true, status, body };
}

function toResult<T>(raw: RawResult, opts: CoinGeckoOptions, map: (body: string) => T): ProviderResult<T> {
  if (!raw.ok) {
    const reason = raw.status === 429 ? "rate_limited" : raw.status === 403 ? "plan_restricted" : "error";
    return { ok: false, reason, httpStatus: raw.status, message: raw.message };
  }
  const now = opts.now ?? ((): Date => new Date());
  return { ok: true, data: map(raw.body), dataMode: "LIVE", fetchedAt: now().toISOString(), httpStatus: raw.status };
}

/** Fetches the tokenized stock list from `/rwas/markets`. */
export async function fetchRwaMarkets(opts: CoinGeckoOptions): Promise<ProviderResult<RwaMarket[]>> {
  const raw = await getText(opts, "/rwas/markets?asset_type=stock&per_page=250", "/rwas/markets");
  return toResult(raw, opts, mapRwaMarkets);
}

/** Fetches the unique coin ids listed in `/rwas/{rwaId}/tickers`. */
export async function fetchRwaTickerCoinIds(opts: CoinGeckoOptions, rwaId: string): Promise<ProviderResult<string[]>> {
  const raw = await getText(opts, `/rwas/${encodeURIComponent(rwaId)}/tickers`, "/rwas/{id}/tickers");
  return toResult(raw, opts, mapRwaTickerCoinIds);
}

/** Fetches `/coins/{coinId}` and maps its Solana listing (null when the coin is not on Solana). */
export async function fetchCoinSolanaListing(
  opts: CoinGeckoOptions,
  coinId: string,
): Promise<ProviderResult<SolanaListing | null>> {
  const query = "localization=false&tickers=false&market_data=false&community_data=false&developer_data=false";
  const raw = await getText(opts, `/coins/${encodeURIComponent(coinId)}?${query}`, "/coins/{id}");
  return toResult(raw, opts, mapCoinSolanaListing);
}

export type OnchainPricesOutcome = {
  prices: Record<string, OnchainPrice>;
  /** One message per failed batch; the other batches still contribute prices. */
  errors: string[];
};

/** Fetches prices, reserve, 24h volume and market cap for the mints, at most 30 mints per request. */
export async function fetchOnchainSimplePrices(
  opts: CoinGeckoOptions,
  mints: readonly string[],
  betweenBatches?: () => Promise<void>,
): Promise<OnchainPricesOutcome> {
  const prices: Record<string, OnchainPrice> = {};
  const errors: string[] = [];
  const batches = batchMints(mints, MAX_MINTS_PER_PRICE_REQUEST);
  for (let i = 0; i < batches.length; i++) {
    if (i > 0 && betweenBatches !== undefined) await betweenBatches();
    const batch = batches[i] as string[];
    const query = "include_total_reserve_in_usd=true&include_24hr_vol=true&include_market_cap=true";
    const raw = await getText(
      opts,
      `/onchain/simple/networks/solana/token_price/${batch.join(",")}?${query}`,
      "/onchain/simple/networks/solana/token_price",
    );
    if (!raw.ok) {
      errors.push(raw.message);
      continue;
    }
    Object.assign(prices, mapOnchainSimplePrices(raw.body));
  }
  return { prices, errors };
}
