import { describe, expect, it } from "vitest";
import markets from "../../providers/__fixtures__/cg-rwas-markets-stock.json";
import { mapRwaMarkets } from "../../providers/coingecko/mappers";
import { dedupeByMint, parseTopN, parseUniverse, rankStocksByMarketCap, type UniverseEntry } from "../registry";

function entry(mint: string, coinId = "c"): UniverseEntry {
  return {
    rwaId: "nvidia",
    underlyingSymbol: "NVDA",
    underlyingName: "Nvidia",
    coinId,
    tokenName: "N",
    tokenSymbol: "N",
    mint,
    decimals: 6,
    verification: { chain: ["/rwas/markets", "/rwas/nvidia/tickers", `/coins/${coinId}`], verifiedAt: "2026-12-11T00:00:00.000Z" },
  };
}

describe("rankStocksByMarketCap", () => {
  it("ranks the recorded list by market cap descending", () => {
    const ranked = rankStocksByMarketCap(mapRwaMarkets(markets.body).reverse());
    expect(ranked.map((s) => s.rwaId)).toEqual(["nvidia", "circle-internet-group", "spacex", "hims-hers-health"]);
  });

  it("puts null market caps last and keeps input order for ties", () => {
    const base = { symbol: "S", name: "N", assetType: "stock" };
    const ranked = rankStocksByMarketCap([
      { ...base, rwaId: "a", tokenizedMarketCapUsd: null },
      { ...base, rwaId: "b", tokenizedMarketCapUsd: 5 },
      { ...base, rwaId: "c", tokenizedMarketCapUsd: null },
      { ...base, rwaId: "d", tokenizedMarketCapUsd: 5 },
      { ...base, rwaId: "e", tokenizedMarketCapUsd: 9 },
    ]);
    expect(ranked.map((s) => s.rwaId)).toEqual(["e", "b", "d", "a", "c"]);
  });
});

describe("dedupeByMint", () => {
  it("keeps the first entry per mint", () => {
    const result = dedupeByMint([entry("M1", "first"), entry("M2"), entry("M1", "second")]);
    expect(result.map((e) => e.coinId)).toEqual(["first", "c"]);
  });
});

describe("parseTopN", () => {
  it("defaults to 40", () => {
    expect(parseTopN([])).toBe(40);
    expect(parseTopN(["--top"])).toBe(40);
    expect(parseTopN(["--top", "abc"])).toBe(40);
    expect(parseTopN(["--top", "0"])).toBe(40);
  });

  it("reads a value", () => {
    expect(parseTopN(["--top", "5"])).toBe(5);
  });
});

describe("parseUniverse", () => {
  it("round-trips a universe", () => {
    const universe = { generatedAt: "2026-12-11T00:00:00.000Z", source: "coingecko", entries: [entry("M1")] };
    expect(parseUniverse(JSON.stringify(universe))?.entries[0]?.mint).toBe("M1");
  });

  it("rejects invalid text", () => {
    expect(parseUniverse("nope")).toBeNull();
    expect(parseUniverse("{}")).toBeNull();
    expect(parseUniverse(JSON.stringify({ generatedAt: "x", source: "coingecko", entries: [{ mint: 1 }] }))).toBeNull();
  });
});
