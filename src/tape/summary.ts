import { SELL_SIZES_USD } from "./amounts.ts";
import { getMarketSession } from "../core/session/marketSession.ts";
import type { TapeLine, TapeQuoteLine } from "./line.ts";
import { assessQuote, isMarkSuspect, isQuoteSuspect, type QualityFlag } from "./quality.ts";
import type { Universe, UniverseEntry } from "./registry.ts";

/** One recording pass writes all its lines within a few minutes; lines in the same 10-minute UTC bucket form one pass. */
export const PASS_BUCKET_MS = 10 * 60 * 1000;

const PHASE_ORDER: readonly string[] = ["REGULAR", "AFTER_HOURS", "OVERNIGHT_CLOSED", "WEEKEND", "PRE_MARKET"];

/** The size used for the headline numbers and the timeline. */
export const HEADLINE_SIZE_USD = 25000;

export type SizeStats = {
  samples: number;
  ok: number;
  /** OK quotes routed by an RFQ market maker (`swapType` is "rfq"). */
  rfq: number;
  noRoute: number;
  /** Any status other than OK, NO_ROUTE or SKIPPED. */
  otherError: number;
  skipped: number;
  /** OK quotes that carry a quality flag. */
  suspect: number;
  medianExitCost: number | null;
  p90ExitCost: number | null;
  lastSeen: string;
};

export type TokenLatest = {
  ts: string;
  phase: string;
  cg: { priceUsd: number | null; reserveUsd: number | null; volume24hUsd: number | null };
  reference: { price: number; type: string; sourceTimestamp: string | null } | null;
};

export type TokenSummary = {
  mint: string;
  tokenSymbol: string;
  underlyingSymbol: string;
  coinId: string;
  issuer: string | null;
  latest: TokenLatest;
  flags: QualityFlag[];
  /** Phase, then sell size in USD, then the statistics. */
  phases: Record<string, Record<string, SizeStats>>;
};

export type TimelineEntry = {
  ts: string;
  phase: string;
  tokens: number;
  sell25k: { samples: number; ok: number; rfq: number; noRoute: number; medianExitCost: number | null };
};

export type PhaseHeadline = {
  /** Tokens with at least one $25k sell sample in the phase. */
  tokens: number;
  shareWithRfq: number | null;
  shareWithNoOkQuote: number | null;
  medianExitCost: number | null;
};

export type TapeSummary = {
  meta: {
    generatedAt: string;
    firstTs: string | null;
    lastTs: string | null;
    passes: number;
    lines: number;
    skippedLines: number;
    sourceFiles: string[];
  };
  phases: string[];
  headline: Record<string, PhaseHeadline>;
  tokens: Record<string, TokenSummary>;
  timeline: TimelineEntry[];
};

export type SummarizeOptions = {
  /** Names of the files the lines came from; only the file name part is kept. */
  sourceFiles?: readonly string[];
  /** Defaults to the last timestamp seen, so the same input always gives the same output. */
  generatedAt?: string;
};

/** Orders phases: the known ones first in a fixed order, then any other value alphabetically. */
export function comparePhases(a: string, b: string): number {
  const ia = PHASE_ORDER.indexOf(a);
  const ib = PHASE_ORDER.indexOf(b);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function round6(value: number): number {
  const rounded = Math.round(value * 1e6) / 1e6;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function round6OrNull(value: number | null): number | null {
  return value === null ? null : round6(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validates one tape line, given as parsed JSON or as JSON text. Returns null when it cannot be used:
 * bad JSON, or a missing or invalid `ts`, `mint`, `quotes` or `session.phase`.
 */
export function parseTapeLine(input: unknown): TapeLine | null {
  let value: unknown = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch {
      return null;
    }
  }
  if (!isRecord(value)) return null;
  const { ts, mint, quotes, session } = value;
  if (typeof ts !== "string" || !Number.isFinite(Date.parse(ts))) return null;
  if (typeof mint !== "string" || mint === "") return null;
  if (!Array.isArray(quotes)) return null;
  if (!isRecord(session) || typeof session.phase !== "string" || session.phase === "") return null;

  const cg = isRecord(value.cg) ? value.cg : {};
  const ref = isRecord(value.reference) ? value.reference : null;
  const refPrice = ref === null ? null : finiteOrNull(ref.price);
  return {
    ts,
    session: {
      phase: session.phase as TapeLine["session"]["phase"],
      referencePolicy: (typeof session.referencePolicy === "string"
        ? session.referencePolicy
        : "UNKNOWN") as TapeLine["session"]["referencePolicy"],
    },
    mint,
    tokenSymbol: typeof value.tokenSymbol === "string" ? value.tokenSymbol : "",
    coinId: typeof value.coinId === "string" ? value.coinId : "",
    underlyingSymbol: typeof value.underlyingSymbol === "string" ? value.underlyingSymbol : "",
    cg: {
      priceUsd: finiteOrNull(cg.priceUsd),
      reserveUsd: finiteOrNull(cg.reserveUsd),
      volume24hUsd: finiteOrNull(cg.volume24hUsd),
    },
    reference:
      ref !== null && refPrice !== null
        ? {
            price: refPrice,
            type: typeof ref.type === "string" ? ref.type : "",
            sourceTimestamp: typeof ref.sourceTimestamp === "string" ? ref.sourceTimestamp : null,
          }
        : null,
    referenceReason: typeof value.referenceReason === "string" ? value.referenceReason : null,
    sizing: { priceUsd: null, source: null },
    quotes: (quotes as unknown[]).filter(isRecord) as unknown as TapeQuoteLine[],
    ms: { cg: null, reference: null },
  };
}

/** Linear-interpolated quantile of an ascending list; null for an empty list. */
function quantile(sorted: readonly number[], p: number): number | null {
  const n = sorted.length;
  if (n === 0) return null;
  const pos = (n - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo] as number;
  const b = sorted[hi] as number;
  return a + (b - a) * (pos - lo);
}

function sortedAscending(values: readonly number[]): number[] {
  return [...values].sort((x, y) => x - y);
}

type SizeAcc = {
  samples: number;
  ok: number;
  rfq: number;
  noRoute: number;
  otherError: number;
  skipped: number;
  suspect: number;
  costs: number[];
  lastSeenMs: number;
};

function newSizeAcc(): SizeAcc {
  return { samples: 0, ok: 0, rfq: 0, noRoute: 0, otherError: 0, skipped: 0, suspect: 0, costs: [], lastSeenMs: Number.NEGATIVE_INFINITY };
}

type TokenAcc = {
  mint: string;
  latestMs: number;
  latest: TapeLine;
  latestPhase: string;
  flags: Set<QualityFlag>;
  phases: Map<string, Map<number, SizeAcc>>;
};

type PassAcc = {
  earliestMs: number;
  phase: string;
  mints: Set<string>;
  sell25k: SizeAcc;
};

function addSample(acc: SizeAcc, line: TapeLine, quote: TapeQuoteLine, tsMs: number): void {
  const quality = assessQuote(line, quote);
  acc.samples += 1;
  if (tsMs > acc.lastSeenMs) acc.lastSeenMs = tsMs;
  const status: unknown = quote.status;
  if (status === "OK") {
    acc.ok += 1;
    if (quote.swapType === "rfq") acc.rfq += 1;
    if (quality.flags.length > 0) acc.suspect += 1;
  } else if (status === "NO_ROUTE") {
    acc.noRoute += 1;
  } else if (status === "SKIPPED") {
    acc.skipped += 1;
  } else {
    acc.otherError += 1;
  }
  if (quality.exitCost !== null) acc.costs.push(quality.exitCost);
}

function toSizeStats(acc: SizeAcc): SizeStats {
  const sorted = sortedAscending(acc.costs);
  return {
    samples: acc.samples,
    ok: acc.ok,
    rfq: acc.rfq,
    noRoute: acc.noRoute,
    otherError: acc.otherError,
    skipped: acc.skipped,
    suspect: acc.suspect,
    medianExitCost: round6OrNull(quantile(sorted, 0.5)),
    p90ExitCost: round6OrNull(quantile(sorted, 0.9)),
    lastSeen: new Date(acc.lastSeenMs).toISOString(),
  };
}

function issuerOf(entry: UniverseEntry | undefined): string | null {
  if (entry === undefined) return null;
  const issuer = (entry as UniverseEntry & { issuer?: unknown }).issuer;
  return typeof issuer === "string" && issuer !== "" ? issuer : null;
}

function phaseOf(line: TapeLine, tsMs: number): string {
  const phase = getMarketSession(new Date(tsMs)).phase;
  return phase === "UNKNOWN" ? line.session.phase : phase;
}

function baseName(file: string): string {
  const parts = file.split(/[\\/]/);
  return parts[parts.length - 1] ?? file;
}

/**
 * Aggregates tape lines into the summary shown by the API. Pure and deterministic: the same lines in the
 * same order give the same JSON. Items that are not valid tape lines are counted in `meta.skippedLines`.
 * Each line's phase is recomputed from its timestamp with the market session classifier. The phase stored on
 * the line is used only when the classifier returns UNKNOWN (timestamp outside calendar coverage).
 */
export function summarizeTape(
  lines: Iterable<TapeLine | string>,
  universe: Universe,
  options: SummarizeOptions = {},
): TapeSummary {
  const entries = new Map<string, UniverseEntry>();
  for (const entry of universe.entries) if (!entries.has(entry.mint)) entries.set(entry.mint, entry);

  const tokens = new Map<string, TokenAcc>();
  const passes = new Map<number, PassAcc>();
  const phasesSeen = new Set<string>();
  let lineCount = 0;
  let skippedLines = 0;
  let firstMs = Number.POSITIVE_INFINITY;
  let lastMs = Number.NEGATIVE_INFINITY;

  for (const raw of lines) {
    const line = parseTapeLine(raw);
    if (line === null) {
      skippedLines += 1;
      continue;
    }
    lineCount += 1;
    const tsMs = Date.parse(line.ts);
    const phase = phaseOf(line, tsMs);
    phasesSeen.add(phase);
    if (tsMs < firstMs) firstMs = tsMs;
    if (tsMs > lastMs) lastMs = tsMs;

    let token = tokens.get(line.mint);
    if (token === undefined) {
      token = { mint: line.mint, latestMs: tsMs, latest: line, latestPhase: phase, flags: new Set(), phases: new Map() };
      tokens.set(line.mint, token);
    } else if (tsMs >= token.latestMs) {
      token.latestMs = tsMs;
      token.latest = line;
      token.latestPhase = phase;
    }
    if (isMarkSuspect(line)) token.flags.add("MARK_SUSPECT");

    let byPhase = token.phases.get(phase);
    if (byPhase === undefined) {
      byPhase = new Map();
      token.phases.set(phase, byPhase);
    }

    const bucket = Math.floor(tsMs / PASS_BUCKET_MS);
    let pass = passes.get(bucket);
    if (pass === undefined) {
      pass = { earliestMs: tsMs, phase, mints: new Set(), sell25k: newSizeAcc() };
      passes.set(bucket, pass);
    } else if (tsMs < pass.earliestMs) {
      pass.earliestMs = tsMs;
      pass.phase = phase;
    }
    pass.mints.add(line.mint);

    for (const size of SELL_SIZES_USD) {
      const quote = line.quotes.find((q) => q.side === "sell" && q.usd === size);
      if (quote === undefined) continue;
      let acc = byPhase.get(size);
      if (acc === undefined) {
        acc = newSizeAcc();
        byPhase.set(size, acc);
      }
      addSample(acc, line, quote, tsMs);
      if (isQuoteSuspect(quote)) token.flags.add("QUOTE_SUSPECT");
      if (size === HEADLINE_SIZE_USD) addSample(pass.sell25k, line, quote, tsMs);
    }
  }

  const phases = [...phasesSeen].sort(comparePhases);

  const tokenOut: Record<string, TokenSummary> = {};
  for (const mint of [...tokens.keys()].sort()) {
    const acc = tokens.get(mint) as TokenAcc;
    const phaseOut: Record<string, Record<string, SizeStats>> = {};
    for (const phase of [...acc.phases.keys()].sort(comparePhases)) {
      const sizes: Record<string, SizeStats> = {};
      const byPhase = acc.phases.get(phase) as Map<number, SizeAcc>;
      for (const size of SELL_SIZES_USD) {
        const sizeAcc = byPhase.get(size);
        if (sizeAcc !== undefined) sizes[String(size)] = toSizeStats(sizeAcc);
      }
      phaseOut[phase] = sizes;
    }
    const latest = acc.latest;
    const ref = latest.reference;
    tokenOut[mint] = {
      mint,
      tokenSymbol: latest.tokenSymbol,
      underlyingSymbol: latest.underlyingSymbol,
      coinId: latest.coinId,
      issuer: issuerOf(entries.get(mint)),
      latest: {
        ts: new Date(acc.latestMs).toISOString(),
        phase: acc.latestPhase,
        cg: {
          priceUsd: round6OrNull(latest.cg.priceUsd),
          reserveUsd: round6OrNull(latest.cg.reserveUsd),
          volume24hUsd: round6OrNull(latest.cg.volume24hUsd),
        },
        reference:
          ref === null ? null : { price: round6(ref.price), type: ref.type, sourceTimestamp: ref.sourceTimestamp },
      },
      flags: [...acc.flags].sort(),
      phases: phaseOut,
    };
  }

  const headline: Record<string, PhaseHeadline> = {};
  for (const phase of phases) {
    let count = 0;
    let withRfq = 0;
    let withNoOk = 0;
    const costs: number[] = [];
    for (const acc of tokens.values()) {
      const sizeAcc = acc.phases.get(phase)?.get(HEADLINE_SIZE_USD);
      if (sizeAcc === undefined || sizeAcc.samples === 0) continue;
      count += 1;
      if (sizeAcc.rfq > 0) withRfq += 1;
      if (sizeAcc.ok === 0) withNoOk += 1;
      for (const cost of sizeAcc.costs) costs.push(cost);
    }
    headline[phase] = {
      tokens: count,
      shareWithRfq: count === 0 ? null : round6(withRfq / count),
      shareWithNoOkQuote: count === 0 ? null : round6(withNoOk / count),
      medianExitCost: round6OrNull(quantile(sortedAscending(costs), 0.5)),
    };
  }

  const timeline: TimelineEntry[] = [...passes.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, pass]) => ({
      ts: new Date(pass.earliestMs).toISOString(),
      phase: pass.phase,
      tokens: pass.mints.size,
      sell25k: {
        samples: pass.sell25k.samples,
        ok: pass.sell25k.ok,
        rfq: pass.sell25k.rfq,
        noRoute: pass.sell25k.noRoute,
        medianExitCost: round6OrNull(quantile(sortedAscending(pass.sell25k.costs), 0.5)),
      },
    }));

  const firstTs = lineCount === 0 ? null : new Date(firstMs).toISOString();
  const lastTs = lineCount === 0 ? null : new Date(lastMs).toISOString();
  const sourceFiles = [...new Set((options.sourceFiles ?? []).map(baseName))].sort();

  return {
    meta: {
      generatedAt: options.generatedAt ?? lastTs ?? "",
      firstTs,
      lastTs,
      passes: timeline.length,
      lines: lineCount,
      skippedLines,
      sourceFiles,
    },
    phases,
    headline,
    tokens: tokenOut,
    timeline,
  };
}
