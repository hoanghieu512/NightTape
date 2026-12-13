import { describe, expect, it } from "vitest";
import { filterOptionsKeepSelected, filterTokens, isFiltering, matchesToken } from "../tokenFilter.ts";

const OPTIONS = [
  { mint: "m1", tokenSymbol: "AAPLx", underlyingSymbol: "AAPL" },
  { mint: "m2", tokenSymbol: "NVDAon", underlyingSymbol: "NVDA" },
  { mint: "m3", tokenSymbol: "TSLAx", underlyingSymbol: "TSLA" },
];

describe("matchesToken", () => {
  it("matches everything for an empty or blank query", () => {
    expect(matchesToken(OPTIONS[0]!, "")).toBe(true);
    expect(matchesToken(OPTIONS[0]!, "   ")).toBe(true);
    expect(isFiltering("  ")).toBe(false);
    expect(isFiltering("a")).toBe(true);
  });

  it("ignores case on the token symbol", () => {
    expect(matchesToken(OPTIONS[1]!, "nvdaon")).toBe(true);
    expect(matchesToken(OPTIONS[1]!, "NVD")).toBe(true);
  });

  it("matches the underlying symbol", () => {
    expect(matchesToken({ tokenSymbol: "XYZ1", underlyingSymbol: "MSFT" }, "msf")).toBe(true);
  });

  it("does not match unrelated text", () => {
    expect(matchesToken(OPTIONS[0]!, "zzz")).toBe(false);
  });
});

describe("filterTokens", () => {
  it("keeps order and drops non matches", () => {
    expect(filterTokens(OPTIONS, "x").map((option) => option.mint)).toEqual(["m1", "m3"]);
    expect(filterTokens(OPTIONS, "")).toHaveLength(3);
    expect(filterTokens(OPTIONS, "nothing")).toEqual([]);
  });
});

describe("filterOptionsKeepSelected", () => {
  it("narrows the list to matches", () => {
    const result = filterOptionsKeepSelected(OPTIONS, "tsla", "m3");
    expect(result.options.map((option) => option.mint)).toEqual(["m3"]);
    expect(result.matchCount).toBe(1);
  });

  it("keeps the selection listed when it is filtered out", () => {
    const result = filterOptionsKeepSelected(OPTIONS, "nvda", "m1");
    expect(result.options.map((option) => option.mint)).toEqual(["m1", "m2"]);
    expect(result.matchCount).toBe(1);
  });

  it("reports zero matches but keeps only the selection", () => {
    const result = filterOptionsKeepSelected(OPTIONS, "zzz", "m2");
    expect(result.options.map((option) => option.mint)).toEqual(["m2"]);
    expect(result.matchCount).toBe(0);
  });
});
