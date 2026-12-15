import { describe, expect, it } from "vitest";
import {
  filterOptionsKeepSelected,
  filterTokens,
  isFiltering,
  matchesToken,
  selectionAfterFilter,
} from "../tokenFilter.ts";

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

describe("selectionAfterFilter", () => {
  const LIVE = [
    { mint: "m1", tokenSymbol: "PLTRX", underlyingSymbol: "PLTR" },
    { mint: "m2", tokenSymbol: "AVGOX", underlyingSymbol: "AVGO" },
    { mint: "m3", tokenSymbol: "AVGOon", underlyingSymbol: "AVGO" },
    { mint: "m4", tokenSymbol: "TSLAx", underlyingSymbol: "TSLA" },
  ];

  it("keeps the current mint for an empty query", () => {
    expect(selectionAfterFilter(LIVE, "", "m1")).toBe("m1");
  });

  it("keeps the current mint for a whitespace query", () => {
    expect(selectionAfterFilter(LIVE, "   ", "m1")).toBe("m1");
  });

  it("keeps the current mint when it matches, even if it is not the first match", () => {
    expect(selectionAfterFilter(LIVE, "avgo", "m3")).toBe("m3");
  });

  it("switches to the only match when the current mint does not match", () => {
    expect(selectionAfterFilter(LIVE, "tsla", "m1")).toBe("m4");
  });

  it("switches to the first match in the original order when several match", () => {
    expect(selectionAfterFilter(LIVE, "avgo", "m1")).toBe("m2");
    expect(selectionAfterFilter(LIVE, "avgo", "m4")).toBe("m2");
  });

  it("matches by the underlying symbol", () => {
    const options = [
      { mint: "a", tokenSymbol: "PLTRX", underlyingSymbol: "PLTR" },
      { mint: "b", tokenSymbol: "XYZ1", underlyingSymbol: "AVGO" },
    ];
    expect(selectionAfterFilter(options, "avgo", "a")).toBe("b");
    expect(selectionAfterFilter(LIVE, "avgo", "m1")).toBe("m2");
  });

  it("ignores the case of the query", () => {
    expect(selectionAfterFilter(LIVE, "avgox", "m1")).toBe("m2");
    expect(selectionAfterFilter(LIVE, "AVGOX", "m1")).toBe("m2");
  });

  it("leaves the selection unchanged when nothing matches", () => {
    expect(selectionAfterFilter(LIVE, "zzz", "m1")).toBe("m1");
  });

  it("returns the current mint for an empty options list", () => {
    expect(selectionAfterFilter([], "avgo", "m1")).toBe("m1");
    expect(selectionAfterFilter([], "", "")).toBe("");
  });
});
