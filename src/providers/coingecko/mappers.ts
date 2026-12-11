export type RwaMarket = {
  rwaId: string;
  symbol: string;
  name: string;
  assetType: string;
  tokenizedMarketCapUsd: number | null;
};

export type SolanaListing = {
  coinId: string;
  tokenName: string;
  tokenSymbol: string;
  mint: string;
  decimals: number;
};

export type OnchainPrice = {
  priceUsd: number | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  marketCapUsd: number | null;
};

/** Parses JSON text; returns undefined when it is not valid JSON. */
function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Converts a number or numeric string to a finite number; anything else is null. */
function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Maps the `/rwas/markets` body to stock entries only. Invalid bodies give an empty list. */
export function mapRwaMarkets(body: string): RwaMarket[] {
  const parsed = parseJson(body);
  if (!Array.isArray(parsed)) return [];
  const result: RwaMarket[] = [];
  for (const item of parsed as unknown[]) {
    if (!isRecord(item)) continue;
    if (item.asset_type !== "stock") continue;
    const { id, symbol, name } = item;
    if (typeof id !== "string" || id === "") continue;
    if (typeof symbol !== "string" || symbol === "") continue;
    const data = item.tokenized_market_data;
    const marketCap = isRecord(data) ? toFiniteNumber(data.market_cap) : null;
    result.push({
      rwaId: id,
      symbol: symbol.toUpperCase(),
      name: typeof name === "string" && name !== "" ? name : symbol.toUpperCase(),
      assetType: "stock",
      tokenizedMarketCapUsd: marketCap,
    });
  }
  return result;
}

/** Maps the `/rwas/{id}/tickers` body to the unique `coin_id` values, first-seen order kept. */
export function mapRwaTickerCoinIds(body: string): string[] {
  const parsed = parseJson(body);
  if (!isRecord(parsed) || !Array.isArray(parsed.tickers)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const ticker of parsed.tickers as unknown[]) {
    if (!isRecord(ticker)) continue;
    const coinId = ticker.coin_id;
    if (typeof coinId !== "string" || coinId === "" || seen.has(coinId)) continue;
    seen.add(coinId);
    result.push(coinId);
  }
  return result;
}

/** Maps a `/coins/{id}` body to its Solana listing, or null when the coin has no Solana entry. */
export function mapCoinSolanaListing(body: string): SolanaListing | null {
  const parsed = parseJson(body);
  if (!isRecord(parsed)) return null;
  const platforms = parsed.detail_platforms;
  if (!isRecord(platforms)) return null;
  const solana = platforms.solana;
  if (!isRecord(solana)) return null;
  const mint = solana.contract_address;
  const decimals = solana.decimal_place;
  if (typeof mint !== "string" || mint === "") return null;
  if (typeof decimals !== "number" || !Number.isInteger(decimals) || decimals < 0 || decimals > 18) return null;
  const { id, name, symbol } = parsed;
  if (typeof id !== "string" || id === "") return null;
  return {
    coinId: id,
    tokenName: typeof name === "string" ? name : "",
    tokenSymbol: typeof symbol === "string" ? symbol.toUpperCase() : "",
    mint,
    decimals,
  };
}

/** Reads one attribute map (mint to value) from the price response. */
function attributeMap(attributes: Record<string, unknown>, name: string): Record<string, unknown> {
  const value = attributes[name];
  return isRecord(value) ? value : {};
}

/**
 * Maps the onchain simple price body to a map from mint to price, reserve, 24h volume and market cap.
 * Unparseable values and null become null. A zero reserve is treated as unknown and becomes null.
 */
export function mapOnchainSimplePrices(body: string): Record<string, OnchainPrice> {
  const parsed = parseJson(body);
  if (!isRecord(parsed) || !isRecord(parsed.data)) return {};
  const attributes = parsed.data.attributes;
  if (!isRecord(attributes)) return {};
  const prices = attributeMap(attributes, "token_prices");
  const reserves = attributeMap(attributes, "total_reserve_in_usd");
  const volumes = attributeMap(attributes, "h24_volume_usd");
  const caps = attributeMap(attributes, "market_cap_usd");

  const mints = new Set<string>([
    ...Object.keys(prices),
    ...Object.keys(reserves),
    ...Object.keys(volumes),
    ...Object.keys(caps),
  ]);
  const result: Record<string, OnchainPrice> = {};
  for (const mint of mints) {
    const reserve = toFiniteNumber(reserves[mint]);
    result[mint] = {
      priceUsd: toFiniteNumber(prices[mint]),
      reserveUsd: reserve === 0 ? null : reserve,
      volume24hUsd: toFiniteNumber(volumes[mint]),
      marketCapUsd: toFiniteNumber(caps[mint]),
    };
  }
  return result;
}

/** Splits a list into groups of at most `size` items; duplicates are removed first, order kept. */
export function batchMints(mints: readonly string[], size = 30): string[][] {
  const unique = [...new Set(mints)];
  const groups: string[][] = [];
  for (let i = 0; i < unique.length; i += size) groups.push(unique.slice(i, i + size));
  return groups;
}
