export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDC_DECIMALS = 6;

/** Sell sizes (token to USDC) in USD. */
export const SELL_SIZES_USD: readonly number[] = [1000, 5000, 25000];
/** Buy sizes (USDC to token) in USD. */
export const BUY_SIZES_USD: readonly number[] = [5000];

const BASE_UNITS_PATTERN = /^\d+$/;

/**
 * Token base units (integer, as a string) worth `usd` at `priceUsd`, rounded down.
 * Returns null when the price is null, zero, negative or not finite, when `usd` is not positive,
 * when decimals are not an integer from 0 to 18, or when the amount rounds down to zero.
 */
export function sellAmountBaseUnits(usd: number, priceUsd: number | null, decimals: number): string | null {
  if (priceUsd === null || !Number.isFinite(priceUsd) || priceUsd <= 0) return null;
  if (!Number.isFinite(usd) || usd <= 0) return null;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) return null;
  // Multiply before dividing so round figures such as 1000 USD at 100 USD stay exact.
  const units = Math.floor((usd * 10 ** decimals) / priceUsd);
  if (!Number.isFinite(units) || units < 1) return null;
  return BigInt(units).toString();
}

/** USDC base units (6 decimals, as a string) for a USD amount; null for a non-positive or non-finite amount. */
export function buyAmountBaseUnits(usd: number): string | null {
  if (!Number.isFinite(usd) || usd <= 0) return null;
  const units = Math.floor(usd * 10 ** USDC_DECIMALS);
  if (units < 1) return null;
  return BigInt(units).toString();
}

/**
 * Token price implied by a buy quote: `usdIn / (outTokenBaseUnits / 10^decimals)`.
 * Null when the amount is missing, not an integer string, zero, or when any input is invalid or the result is not finite.
 */
export function impliedPriceFromBuy(usdIn: number, outTokenBaseUnits: string | null, decimals: number): number | null {
  if (outTokenBaseUnits === null || !BASE_UNITS_PATTERN.test(outTokenBaseUnits)) return null;
  if (!Number.isFinite(usdIn) || usdIn <= 0) return null;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) return null;
  const tokens = Number(outTokenBaseUnits) / 10 ** decimals;
  if (!Number.isFinite(tokens) || tokens <= 0) return null;
  const price = usdIn / tokens;
  return Number.isFinite(price) ? price : null;
}

export type SizingSource = "coingecko" | "jupiter_buy_implied" | "reference";
export type SizingMark = { priceUsd: number | null; source: SizingSource | null };

function isUsablePrice(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** Picks the mark used to size sell quotes: CoinGecko, then buy-implied, then reference. First finite positive value wins. */
export function pickSizingMark(input: {
  cgPriceUsd: number | null;
  buyImpliedPriceUsd: number | null;
  referencePriceUsd: number | null;
}): SizingMark {
  if (isUsablePrice(input.cgPriceUsd)) return { priceUsd: input.cgPriceUsd, source: "coingecko" };
  if (isUsablePrice(input.buyImpliedPriceUsd)) return { priceUsd: input.buyImpliedPriceUsd, source: "jupiter_buy_implied" };
  if (isUsablePrice(input.referencePriceUsd)) return { priceUsd: input.referencePriceUsd, source: "reference" };
  return { priceUsd: null, source: null };
}

/**
 * Exit haircut as a fraction: `1 - receivedUsd / (tokens * markPriceUsd)`.
 * Null when any input is missing or invalid, or when the mark price is not positive.
 */
export function exitHaircut(
  outUsdcBaseUnits: string | null,
  tokenBaseUnits: string | null,
  decimals: number | null,
  markPriceUsd: number | null,
): number | null {
  if (outUsdcBaseUnits === null || tokenBaseUnits === null || decimals === null || markPriceUsd === null) return null;
  if (!BASE_UNITS_PATTERN.test(outUsdcBaseUnits) || !BASE_UNITS_PATTERN.test(tokenBaseUnits)) return null;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) return null;
  if (!Number.isFinite(markPriceUsd) || markPriceUsd <= 0) return null;
  const receivedUsd = Number(outUsdcBaseUnits) / 10 ** USDC_DECIMALS;
  const tokens = Number(tokenBaseUnits) / 10 ** decimals;
  const markValue = tokens * markPriceUsd;
  if (!Number.isFinite(receivedUsd) || !Number.isFinite(markValue) || markValue <= 0) return null;
  return 1 - receivedUsd / markValue;
}
