import { formatEtStamp, formatUsd } from "./format.ts";
import { routeLabel } from "./routeLabel.ts";
import { phaseLabel } from "./story.ts";

export const EXIT_SELL_SIZES = [1000, 5000, 25000] as const;

export const EXIT_NETWORK_MESSAGE = "The exit check could not be reached.";
export const EXIT_UNREADABLE_MESSAGE = "The exit check returned an unreadable response.";

export type LiveQuoteRow = {
  usd: number;
  outUsd: number | null;
  exitCost: number | null;
  route: string;
  flags: string[];
};

/** Benchmarks from the `/api/exit` body. Any value that is missing or not finite is null. */
export type LiveBenchmark = {
  phase: string | null;
  cgPriceUsd: number | null;
  referencePrice: number | null;
  referenceType: string | null;
};

export type LiveExitOk = {
  ok: true;
  fromCache: boolean;
  fetchedAt: string;
  quotes: LiveQuoteRow[];
  benchmark: LiveBenchmark;
};

export type LiveExitError = {
  ok: false;
  message: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function messageOf(body: unknown): string | null {
  if (!isRecord(body) || typeof body.message !== "string") return null;
  const message = body.message.trim();
  return message === "" ? null : message;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function stringFlags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item !== "");
}

function quoteRows(quotes: unknown[]): LiveQuoteRow[] {
  return EXIT_SELL_SIZES.map((usd) => {
    const match = quotes.find((item) => isRecord(item) && item.side === "sell" && item.usd === usd);
    if (match === undefined || !isRecord(match)) {
      return { usd, outUsd: null, exitCost: null, route: "-", flags: [] };
    }
    const quality = isRecord(match.quality) ? match.quality : {};
    const status = typeof match.status === "string" && match.status !== "" ? match.status : "-";
    const swapType = typeof match.swapType === "string" ? match.swapType : null;
    return {
      usd,
      outUsd: numberOrNull(match.outUsd),
      exitCost: numberOrNull(quality.exitCost),
      route: status === "-" ? "-" : routeLabel({ status, swapType }),
      flags: stringFlags(quality.flags),
    };
  });
}

function readBenchmark(body: Record<string, unknown>): LiveBenchmark {
  const session = isRecord(body.session) ? body.session : {};
  const cg = isRecord(body.cg) ? body.cg : {};
  const reference = isRecord(body.reference) ? body.reference : {};
  return {
    phase: typeof session.phase === "string" && session.phase !== "" ? session.phase : null,
    cgPriceUsd: numberOrNull(cg.priceUsd),
    referencePrice: numberOrNull(reference.price),
    referenceType: typeof reference.type === "string" && reference.type !== "" ? reference.type : null,
  };
}

function rateLimitMessage(body: unknown): string {
  if (!isRecord(body) || typeof body.retryAfterSeconds !== "number" || !Number.isFinite(body.retryAfterSeconds)) {
    return "Rate limit reached, try again later.";
  }
  if (body.retryAfterSeconds < 0) return "Rate limit reached, try again later.";
  const seconds = Math.ceil(body.retryAfterSeconds);
  return `Rate limit reached, try again in ${seconds} s`;
}

/** Turns an `/api/exit` HTTP status and JSON body into rows or a plain error. */
export function interpretExitHttp(status: number, body: unknown): LiveExitOk | LiveExitError {
  if (status === 200) {
    if (!isRecord(body) || body.status !== "OK" || !Array.isArray(body.quotes)) {
      return { ok: false, message: "The exit check returned an unexpected response." };
    }
    return {
      ok: true,
      fromCache: body.fromCache === true,
      fetchedAt: typeof body.fetchedAt === "string" ? body.fetchedAt : "",
      quotes: quoteRows(body.quotes),
      benchmark: readBenchmark(body),
    };
  }
  if (status === 429) return { ok: false, message: rateLimitMessage(body) };
  if (status === 503 && isRecord(body) && body.error === "NOT_CONFIGURED") {
    return { ok: false, message: "Exit check is not configured." };
  }
  if (status === 400) return { ok: false, message: messageOf(body) ?? "The mint is not valid." };
  if (status === 404) return { ok: false, message: messageOf(body) ?? "This mint is not in the universe." };
  if (status === 500) return { ok: false, message: messageOf(body) ?? "The exit check failed." };
  return { ok: false, message: messageOf(body) ?? "The exit check is unavailable." };
}

export function exitCaption(fromCache: boolean, fetchedAt: string): string {
  if (fetchedAt === "") return fromCache ? "Cached quote, time unknown." : "Live quote, time unknown.";
  const when = formatEtStamp(fetchedAt);
  return fromCache
    ? `Cached quote from ${when} (reused for up to 30 s).`
    : `Live quote fetched ${when}.`;
}

function referenceTypeWord(type: string | null): string | null {
  if (type === "LIVE_TRADFI") return "live";
  if (type === "LAST_OFFICIAL_CLOSE") return "last official close";
  return null;
}

/** One short line: session, CoinGecko price and reference. Parts that are null are left out. */
export function benchmarkLine(benchmark: LiveBenchmark): string {
  const parts: string[] = [];
  if (benchmark.phase !== null) parts.push(`Session: ${phaseLabel(benchmark.phase)}.`);
  if (benchmark.cgPriceUsd !== null) parts.push(`CoinGecko price ${formatUsd(benchmark.cgPriceUsd)}.`);
  if (benchmark.referencePrice !== null) {
    const word = referenceTypeWord(benchmark.referenceType);
    const suffix = word === null ? "" : ` (${word})`;
    parts.push(`Reference ${formatUsd(benchmark.referencePrice)}${suffix}.`);
  }
  return parts.join(" ");
}
