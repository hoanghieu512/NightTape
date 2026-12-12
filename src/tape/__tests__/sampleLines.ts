import { readFileSync } from "node:fs";
import type { TapeLine } from "../line.ts";
import type { Universe, UniverseEntry } from "../registry.ts";

/** Raw JSON lines of the recorded sample (real tape lines, a subset of the first recording passes). */
export function loadSampleText(): string[] {
  const text = readFileSync(new URL("../__fixtures__/tape-sample.jsonl", import.meta.url), "utf8");
  return text.split("\n").filter((line) => line.trim() !== "");
}

export function loadSampleLines(): TapeLine[] {
  return loadSampleText().map((line) => JSON.parse(line) as TapeLine);
}

/** Finds one line of the sample by token symbol, phase and, when given, a time prefix such as "2026-12-11T14:58". */
export function findLine(lines: readonly TapeLine[], symbol: string, phase: string, tsPrefix?: string): TapeLine {
  const found = lines.find(
    (line) =>
      line.tokenSymbol === symbol &&
      line.session.phase === phase &&
      (tsPrefix === undefined || line.ts.startsWith(tsPrefix)),
  );
  if (found === undefined) throw new Error(`sample line not found: ${symbol} ${phase}`);
  return found;
}

function entry(mint: string, tokenSymbol: string, underlyingSymbol: string, coinId: string, decimals: number): UniverseEntry {
  return {
    rwaId: underlyingSymbol.toLowerCase(),
    underlyingSymbol,
    underlyingName: underlyingSymbol,
    coinId,
    tokenName: tokenSymbol,
    tokenSymbol,
    mint,
    decimals,
    verification: { chain: [], verifiedAt: "2026-12-11T00:00:00.000Z" },
  };
}

/** Small inline universe covering the tokens of the sample. */
export function sampleUniverse(): Universe {
  const nvdaon = entry("gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo", "NVDAON", "NVDA", "nvidia-ondo-tokenized-stock", 9);
  (nvdaon as UniverseEntry & { issuer?: string }).issuer = "Ondo";
  return {
    generatedAt: "2026-12-11T00:00:00.000Z",
    source: "coingecko",
    entries: [
      entry("XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp", "AAPLX", "AAPL", "apple-xstock", 8),
      entry("XsEH7wWfJJu2ZT3UCFeVfALnVA6CP5ur7Ee11KmzVpL", "NFLXX", "NFLX", "netflix-xstock", 8),
      nvdaon,
    ],
  };
}
