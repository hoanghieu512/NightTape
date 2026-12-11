import type { RwaMarket } from "../providers/coingecko/mappers.ts";

export const DEFAULT_TOP_N = 40;

export type UniverseEntry = {
  rwaId: string;
  underlyingSymbol: string;
  underlyingName: string;
  coinId: string;
  tokenName: string;
  tokenSymbol: string;
  mint: string;
  decimals: number;
  verification: { chain: string[]; verifiedAt: string };
};

export type Universe = {
  generatedAt: string;
  source: "coingecko";
  entries: UniverseEntry[];
};

/** Ranks stocks by tokenized market cap, largest first, nulls last. Ties keep input order. */
export function rankStocksByMarketCap(stocks: readonly RwaMarket[]): RwaMarket[] {
  return stocks
    .map((stock, index) => ({ stock, index }))
    .sort((a, b) => {
      const ca = a.stock.tokenizedMarketCapUsd;
      const cb = b.stock.tokenizedMarketCapUsd;
      if (ca === null && cb === null) return a.index - b.index;
      if (ca === null) return 1;
      if (cb === null) return -1;
      return cb - ca || a.index - b.index;
    })
    .map((x) => x.stock);
}

/** Keeps the first entry for each mint. */
export function dedupeByMint(entries: readonly UniverseEntry[]): UniverseEntry[] {
  const seen = new Set<string>();
  const result: UniverseEntry[] = [];
  for (const entry of entries) {
    if (seen.has(entry.mint)) continue;
    seen.add(entry.mint);
    result.push(entry);
  }
  return result;
}

/** Reads `--top N` from an argument list; falls back to the default for a missing or invalid value. */
export function parseTopN(argv: readonly string[]): number {
  const index = argv.indexOf("--top");
  if (index === -1) return DEFAULT_TOP_N;
  const raw = argv[index + 1];
  if (raw === undefined || !/^\d+$/.test(raw)) return DEFAULT_TOP_N;
  const n = Number(raw);
  return n >= 1 ? n : DEFAULT_TOP_N;
}

/** Parses universe.json text; returns null when it is not a valid universe. */
export function parseUniverse(text: string): Universe | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const obj = parsed as { generatedAt?: unknown; source?: unknown; entries?: unknown };
  if (typeof obj.generatedAt !== "string" || obj.source !== "coingecko" || !Array.isArray(obj.entries)) return null;
  const entries: UniverseEntry[] = [];
  for (const raw of obj.entries as unknown[]) {
    if (typeof raw !== "object" || raw === null) return null;
    const e = raw as Record<string, unknown>;
    if (
      typeof e.rwaId !== "string" ||
      typeof e.underlyingSymbol !== "string" ||
      typeof e.underlyingName !== "string" ||
      typeof e.coinId !== "string" ||
      typeof e.tokenName !== "string" ||
      typeof e.tokenSymbol !== "string" ||
      typeof e.mint !== "string" ||
      typeof e.decimals !== "number" ||
      !Number.isInteger(e.decimals)
    ) {
      return null;
    }
    entries.push(e as unknown as UniverseEntry);
  }
  return { generatedAt: obj.generatedAt, source: "coingecko", entries };
}
