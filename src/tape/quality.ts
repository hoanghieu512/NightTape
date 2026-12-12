import type { TapeLine, TapeQuoteLine } from "./line.ts";

/**
 * A CoinGecko on-chain price that differs from the Finnhub reference by more than 20% points to a stale
 * or thin pool, or to a reference quoted for a different share class. A sell haircut measured against such
 * a mark says nothing about the exit, so the quote is not used for cost statistics.
 */
export const MARK_SUSPECT_RELATIVE_GAP = 0.2;

/**
 * A sell that pays more than 2% above the mark is not a real exit cost. Recorded cases show the mark is
 * off (the pool prices the token far from the reference) rather than the router paying a premium.
 */
export const QUOTE_SUSPECT_HAIRCUT = -0.02;

export type QualityFlag = "MARK_SUSPECT" | "QUOTE_SUSPECT";

export type QuoteQuality = {
  flags: QualityFlag[];
  /** The haircut versus the mark when the quote is OK and no flag is set, else null. */
  exitCost: number | null;
};

function isPositiveFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** True when the CoinGecko price and the reference price are both usable and disagree by more than the threshold. */
export function isMarkSuspect(line: Pick<TapeLine, "cg" | "reference">): boolean {
  const cg = line.cg?.priceUsd;
  const ref = line.reference?.price;
  if (!isPositiveFinite(cg) || !isPositiveFinite(ref)) return false;
  return Math.abs(cg / ref - 1) > MARK_SUSPECT_RELATIVE_GAP;
}

/** True when a sell quote pays more than the mark by more than the threshold. */
export function isQuoteSuspect(quote: Pick<TapeQuoteLine, "side" | "haircutVsMark">): boolean {
  if (quote.side !== "sell") return false;
  const haircut = finiteOrNull(quote.haircutVsMark);
  return haircut !== null && haircut < QUOTE_SUSPECT_HAIRCUT;
}

/** Flags one quote of a tape line and returns the cost that may be used in statistics. Never falls back to another haircut field. */
export function assessQuote(line: Pick<TapeLine, "cg" | "reference">, quote: TapeQuoteLine): QuoteQuality {
  const flags: QualityFlag[] = [];
  if (isMarkSuspect(line)) flags.push("MARK_SUSPECT");
  if (isQuoteSuspect(quote)) flags.push("QUOTE_SUSPECT");
  const haircut = finiteOrNull(quote.haircutVsMark);
  const exitCost = quote.status === "OK" && flags.length === 0 ? haircut : null;
  return { flags, exitCost };
}
