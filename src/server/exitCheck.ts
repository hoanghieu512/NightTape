import { getMarketSession, type MarketSession } from "../core/session/marketSession.ts";
import { fetchOnchainSimplePrices } from "../providers/coingecko/client.ts";
import { createFinnhubReferenceProvider } from "../providers/finnhub/reference.ts";
import type { JupiterQuoteResult } from "../providers/jupiter/classify.ts";
import { fetchJupiterOrder } from "../providers/jupiter/client.ts";
import type { FetchLike } from "../providers/types.ts";
import {
  BUY_SIZES_USD,
  SELL_SIZES_USD,
  USDC_MINT,
  buyAmountBaseUnits,
  impliedPriceFromBuy,
  pickSizingMark,
  sellAmountBaseUnits,
  type SizingMark,
} from "../tape/amounts.ts";
import { buildTapeLine, type TapeCgInput, type TapeLine, type TapeQuoteInput, type TapeQuoteLine } from "../tape/line.ts";
import { assessQuote, type QuoteQuality } from "../tape/quality.ts";
import type { Universe, UniverseEntry } from "../tape/registry.ts";

/** How long a finished check for one mint is served again without any upstream call. */
export const EXIT_RESULT_TTL_MS = 30_000;
/** Local guard: at most this many Jupiter requests in any rolling window, across the process. */
export const JUPITER_MAX_REQUESTS = 40;
export const JUPITER_WINDOW_MS = 60_000;

export type TelemetryEntry = {
  provider: "coingecko" | "finnhub" | "jupiter";
  /** URL path only: no query string, no header, no key. */
  path: string;
  /** HTTP status, or null when the request threw. */
  status: number | null;
  ms: number;
  cached: boolean;
};

export type ExitQuote = TapeQuoteLine & { quality: QuoteQuality };

export type ExitCheckOk = {
  status: "OK";
  /** True when this object was served from the 30 second per-mint cache. */
  fromCache: boolean;
  fetchedAt: string;
  session: MarketSession;
  token: {
    mint: string;
    tokenSymbol: string;
    underlyingSymbol: string;
    coinId: string;
    decimals: number;
    issuer: string | null;
  };
  cg: TapeCgInput;
  reference: TapeLine["reference"];
  referenceReason: string | null;
  sizing: SizingMark;
  quotes: ExitQuote[];
  telemetry: TelemetryEntry[];
};

export type ExitCheckLimited = {
  status: "RATE_LIMITED_LOCAL";
  retryAfterSeconds: number;
  telemetry: TelemetryEntry[];
};

export type ExitCheckResult = ExitCheckOk | ExitCheckLimited;

/** Thrown for a mint that is not in the universe. */
export class UnknownMintError extends Error {
  readonly code = "UNKNOWN_MINT";
  readonly mint: string;
  constructor(mint: string) {
    super("Mint is not in the universe");
    this.name = "UnknownMintError";
    this.mint = mint;
  }
}

export type RateGuardDecision = { ok: true } | { ok: false; retryAfterSeconds: number };

export type RateGuard = {
  /** Reserves `count` requests at `nowMs`, or says how long to wait. Reserves nothing when it refuses. */
  tryAcquire(count: number, nowMs: number): RateGuardDecision;
};

/** Rolling-window request counter. */
export function createRateGuard(limit: number = JUPITER_MAX_REQUESTS, windowMs: number = JUPITER_WINDOW_MS): RateGuard {
  let stamps: number[] = [];
  return {
    tryAcquire(count, nowMs) {
      stamps = stamps.filter((stamp) => stamp > nowMs - windowMs);
      if (count > limit) return { ok: false, retryAfterSeconds: Math.ceil(windowMs / 1000) };
      if (stamps.length + count <= limit) {
        for (let i = 0; i < count; i++) stamps.push(nowMs);
        return { ok: true };
      }
      // The oldest stamp that must expire before `count` more requests fit.
      const blocking = stamps[stamps.length + count - limit - 1] as number;
      const waitMs = blocking + windowMs - nowMs;
      return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
    },
  };
}

export type ExitCheckState = {
  guard: RateGuard;
  results: Map<string, { at: number; result: ExitCheckOk }>;
  inflight: Map<string, Promise<ExitCheckResult>>;
};

export function createExitCheckState(guard: RateGuard = createRateGuard()): ExitCheckState {
  return { guard, results: new Map(), inflight: new Map() };
}

export type ExitCheckDeps = {
  universe: Universe;
  keys: { coingecko: string; jupiter: string; finnhub: string };
  /** All network goes through this function. */
  fetchImpl: FetchLike;
  /** Epoch ms when a fresh cached response exists for the URL; used only to label telemetry. */
  cachedAt?: (url: string) => number | null;
  state: ExitCheckState;
  now?: () => Date;
};

function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return "";
  }
}

function instrument(
  provider: TelemetryEntry["provider"],
  deps: ExitCheckDeps,
  sink: TelemetryEntry[],
): FetchLike {
  return async (url, init) => {
    const cached = deps.cachedAt !== undefined && deps.cachedAt(url) !== null;
    const start = Date.now();
    try {
      const res = await deps.fetchImpl(url, init);
      sink.push({ provider, path: pathOf(url), status: res.status, ms: Date.now() - start, cached });
      return res;
    } catch (error) {
      sink.push({ provider, path: pathOf(url), status: null, ms: Date.now() - start, cached: false });
      throw error;
    }
  };
}

function isUsablePrice(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value > 0;
}

function issuerOf(entry: UniverseEntry): string | null {
  const issuer = (entry as UniverseEntry & { issuer?: unknown }).issuer;
  return typeof issuer === "string" && issuer !== "" ? issuer : null;
}

async function runCheck(entry: UniverseEntry, deps: ExitCheckDeps): Promise<ExitCheckResult> {
  const now = deps.now?.() ?? new Date();
  const session = getMarketSession(now);
  const telemetry: TelemetryEntry[] = [];

  // One CoinGecko on-chain price call for this mint.
  const cgStart = Date.now();
  const cgOutcome = await fetchOnchainSimplePrices(
    { apiKey: deps.keys.coingecko, fetchImpl: instrument("coingecko", deps, telemetry) },
    [entry.mint],
  );
  const cgMs = Date.now() - cgStart;
  const cgPrice = cgOutcome.prices[entry.mint];
  const cg: TapeCgInput =
    cgPrice === undefined
      ? { priceUsd: null, reserveUsd: null, volume24hUsd: null }
      : { priceUsd: cgPrice.priceUsd, reserveUsd: cgPrice.reserveUsd, volume24hUsd: cgPrice.volume24hUsd };

  // One Finnhub reference for the underlying symbol.
  const finnhub = createFinnhubReferenceProvider({
    apiKey: deps.keys.finnhub,
    fetchImpl: instrument("finnhub", deps, telemetry),
    now: () => now,
  });
  const refStart = Date.now();
  const snapshot = await finnhub.getReferencePrice(entry.underlyingSymbol, session);
  const refMs = Date.now() - refStart;
  const referencePriceUsd = snapshot.priceUsd;

  // The recorder sizes sells from CoinGecko; with no CoinGecko price it asks for one buy first.
  const needBuy = !isUsablePrice(cg.priceUsd);
  const jupiterRequests = SELL_SIZES_USD.length + (needBuy ? BUY_SIZES_USD.length : 0);
  const decision = deps.state.guard.tryAcquire(jupiterRequests, now.getTime());
  if (!decision.ok) {
    return { status: "RATE_LIMITED_LOCAL", retryAfterSeconds: decision.retryAfterSeconds, telemetry };
  }

  const jupiterFetch = instrument("jupiter", deps, telemetry);
  const quote = async (
    inputMint: string,
    outputMint: string,
    amount: string,
  ): Promise<{ result: JupiterQuoteResult; ms: number }> => {
    const start = Date.now();
    const result = await fetchJupiterOrder({
      apiKey: deps.keys.jupiter,
      fetchImpl: jupiterFetch,
      inputMint,
      outputMint,
      amount,
    });
    return { result, ms: Date.now() - start };
  };

  const quotes: TapeQuoteInput[] = [];
  let buyImpliedPriceUsd: number | null = null;
  if (needBuy) {
    for (const usd of BUY_SIZES_USD) {
      const amount = buyAmountBaseUnits(usd);
      if (amount === null) continue;
      const { result, ms } = await quote(USDC_MINT, entry.mint, amount);
      quotes.push({ side: "buy", usd, amountBaseUnits: amount, result, ms });
      if (buyImpliedPriceUsd === null && result.status === "OK") {
        buyImpliedPriceUsd = impliedPriceFromBuy(usd, result.outAmount, entry.decimals);
      }
    }
  }

  const mark = pickSizingMark({ cgPriceUsd: cg.priceUsd, buyImpliedPriceUsd, referencePriceUsd });
  for (const usd of SELL_SIZES_USD) {
    const amount = sellAmountBaseUnits(usd, mark.priceUsd, entry.decimals);
    if (amount === null) {
      quotes.push({ side: "sell", usd, amountBaseUnits: null, result: null, skipReason: "no_mark_price", ms: null });
      continue;
    }
    const { result, ms } = await quote(entry.mint, USDC_MINT, amount);
    quotes.push({ side: "sell", usd, amountBaseUnits: amount, result, ms });
  }

  const line = buildTapeLine({
    now,
    token: {
      mint: entry.mint,
      tokenSymbol: entry.tokenSymbol,
      coinId: entry.coinId,
      underlyingSymbol: entry.underlyingSymbol,
      decimals: entry.decimals,
    },
    cg,
    reference: snapshot,
    quotes,
    ms: { cg: cgMs, reference: refMs },
  });

  const ok: ExitCheckOk = {
    status: "OK",
    fromCache: false,
    fetchedAt: line.ts,
    session,
    token: {
      mint: entry.mint,
      tokenSymbol: entry.tokenSymbol,
      underlyingSymbol: entry.underlyingSymbol,
      coinId: entry.coinId,
      decimals: entry.decimals,
      issuer: issuerOf(entry),
    },
    cg: line.cg,
    reference: line.reference,
    referenceReason: line.referenceReason,
    sizing: line.sizing,
    quotes: line.quotes.map((q) => ({ ...q, quality: assessQuote(line, q) })),
    telemetry,
  };
  deps.state.results.set(entry.mint, { at: now.getTime(), result: ok });
  return ok;
}

/**
 * Live exit check for one mint of the universe: CoinGecko price, Finnhub reference, then Jupiter sell quotes
 * (token to USDC) at the recorder sell sizes. Throws UnknownMintError for a mint outside the universe.
 * A finished check is reused for 30 seconds. Returns RATE_LIMITED_LOCAL, without calling Jupiter, when the
 * process-wide Jupiter budget is used up.
 */
export async function checkExit(mint: string, deps: ExitCheckDeps): Promise<ExitCheckResult> {
  const entry = deps.universe.entries.find((e) => e.mint === mint);
  if (entry === undefined) throw new UnknownMintError(mint);

  const nowMs = (deps.now?.() ?? new Date()).getTime();
  const cached = deps.state.results.get(mint);
  if (cached !== undefined) {
    if (nowMs - cached.at < EXIT_RESULT_TTL_MS && nowMs >= cached.at) return { ...cached.result, fromCache: true };
    deps.state.results.delete(mint);
  }

  const running = deps.state.inflight.get(mint);
  if (running !== undefined) return running;

  const promise = runCheck(entry, deps).finally(() => {
    deps.state.inflight.delete(mint);
  });
  deps.state.inflight.set(mint, promise);
  return promise;
}
