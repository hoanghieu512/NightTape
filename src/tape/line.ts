import type { PriceSnapshot } from "../core/models/index.ts";
import { getMarketSession, type ReferencePolicy, type SessionPhase } from "../core/session/marketSession.ts";
import type { JupiterQuoteResult } from "../providers/jupiter/classify.ts";
import { exitHaircut, impliedPriceFromBuy, pickSizingMark, type SizingMark } from "./amounts.ts";

export type TapeToken = {
  mint: string;
  tokenSymbol: string;
  coinId: string;
  underlyingSymbol: string;
  decimals: number;
};

export type TapeCgInput = {
  priceUsd: number | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
};

export type TapeQuoteStatus = JupiterQuoteResult["status"] | "SKIPPED";

export type TapeQuoteInput = {
  side: "sell" | "buy";
  usd: number;
  /** Input amount sent to Jupiter, or null when no request was made. */
  amountBaseUnits: string | null;
  /** Null when no request was made. */
  result: JupiterQuoteResult | null;
  /** Reason for a skipped quote. */
  skipReason?: string;
  ms: number | null;
};

export type TapeLineInput = {
  now: Date;
  token: TapeToken;
  cg: TapeCgInput | null;
  /** Finnhub reference snapshot, or null when none was fetched. */
  reference: PriceSnapshot | null;
  referenceReason?: string;
  quotes: readonly TapeQuoteInput[];
  ms: { cg: number | null; reference: number | null };
};

export type TapeQuoteLine = {
  side: "sell" | "buy";
  usd: number;
  status: TapeQuoteStatus;
  amountIn: string | null;
  router: string | null;
  swapType: string | null;
  routeLabels: string[];
  outAmount: string | null;
  inUsd: number | null;
  outUsd: number | null;
  priceImpactFraction: number | null;
  requestId: string | null;
  haircutVsCg: number | null;
  haircutVsRef: number | null;
  haircutVsMark: number | null;
  error: string | null;
  ms: number | null;
};

export type TapeLine = {
  ts: string;
  session: { phase: SessionPhase; referencePolicy: ReferencePolicy };
  mint: string;
  tokenSymbol: string;
  coinId: string;
  underlyingSymbol: string;
  cg: TapeCgInput;
  reference: { price: number; type: string; sourceTimestamp: string | null } | null;
  referenceReason: string | null;
  /** Mark price used to size every sell quote of this token, and where it came from. */
  sizing: SizingMark;
  quotes: TapeQuoteLine[];
  ms: { cg: number | null; reference: number | null };
};

function buildQuoteLine(
  input: TapeQuoteInput,
  token: TapeToken,
  cgPrice: number | null,
  refPrice: number | null,
  markPrice: number | null,
): TapeQuoteLine {
  const base: TapeQuoteLine = {
    side: input.side,
    usd: input.usd,
    status: "SKIPPED",
    amountIn: input.amountBaseUnits,
    router: null,
    swapType: null,
    routeLabels: [],
    outAmount: null,
    inUsd: null,
    outUsd: null,
    priceImpactFraction: null,
    requestId: null,
    haircutVsCg: null,
    haircutVsRef: null,
    haircutVsMark: null,
    error: input.skipReason ?? null,
    ms: input.ms,
  };
  const result = input.result;
  if (result === null) return base;

  base.status = result.status;
  if (result.status === "OK") {
    base.router = result.router;
    base.swapType = result.swapType;
    base.routeLabels = result.routeLabels;
    base.outAmount = result.outAmount;
    base.inUsd = result.inUsd;
    base.outUsd = result.outUsd;
    base.priceImpactFraction = result.priceImpactFraction;
    base.requestId = result.requestId;
    base.error = null;
    if (input.side === "sell") {
      base.haircutVsCg = exitHaircut(result.outAmount, input.amountBaseUnits, token.decimals, cgPrice);
      base.haircutVsRef = exitHaircut(result.outAmount, input.amountBaseUnits, token.decimals, refPrice);
      base.haircutVsMark = exitHaircut(result.outAmount, input.amountBaseUnits, token.decimals, markPrice);
    }
  } else {
    base.error = result.error;
  }
  return base;
}

/** Builds the JSON object recorded for one token in one pass. Holds no key and no request header. */
export function buildTapeLine(input: TapeLineInput): TapeLine {
  const session = getMarketSession(input.now);
  const cg: TapeCgInput = input.cg ?? { priceUsd: null, reserveUsd: null, volume24hUsd: null };

  const snapshot = input.reference;
  const refPrice = snapshot !== null && snapshot.priceUsd !== null ? snapshot.priceUsd : null;
  const reference =
    snapshot !== null && refPrice !== null
      ? { price: refPrice, type: snapshot.priceType, sourceTimestamp: snapshot.sourceTimestamp }
      : null;
  const referenceReason =
    reference !== null ? null : (input.referenceReason ?? (snapshot === null ? "not_fetched" : "unavailable"));

  // The first OK buy quote gives the buy-implied price.
  let buyImpliedPriceUsd: number | null = null;
  for (const q of input.quotes) {
    if (q.side !== "buy" || q.result === null || q.result.status !== "OK") continue;
    buyImpliedPriceUsd = impliedPriceFromBuy(q.usd, q.result.outAmount, input.token.decimals);
    if (buyImpliedPriceUsd !== null) break;
  }
  const sizing = pickSizingMark({ cgPriceUsd: cg.priceUsd, buyImpliedPriceUsd, referencePriceUsd: refPrice });

  return {
    ts: input.now.toISOString(),
    session: { phase: session.phase, referencePolicy: session.referencePolicy },
    mint: input.token.mint,
    tokenSymbol: input.token.tokenSymbol,
    coinId: input.token.coinId,
    underlyingSymbol: input.token.underlyingSymbol,
    cg,
    reference,
    referenceReason,
    sizing,
    quotes: input.quotes.map((q) => buildQuoteLine(q, input.token, cg.priceUsd, refPrice, sizing.priceUsd)),
    ms: input.ms,
  };
}
