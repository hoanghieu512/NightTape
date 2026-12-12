import { describe, expect, it } from "vitest";
import { defaultMint, sortUniverseOptions, type UniverseOption } from "../universeOptions.ts";

function option(mint: string, tokenSymbol: string, underlyingSymbol = "X"): UniverseOption {
  return { mint, tokenSymbol, underlyingSymbol };
}

describe("defaultMint", () => {
  it("prefers AAPLX, then the first token, then an empty string", () => {
    expect(defaultMint([option("msft", "MSFTX"), option("aapl", "AAPLx", "AAPL")])).toBe("aapl");
    expect(defaultMint([option("msft", "MSFTX"), option("aapl", "AAPLX", "AAPL")])).toBe("aapl");
    expect(defaultMint([option("msft", "MSFTX", "MSFT")])).toBe("msft");
    expect(defaultMint([])).toBe("");
  });
});

describe("sortUniverseOptions", () => {
  it("sorts by symbol and then by mint", () => {
    expect(
      sortUniverseOptions([option("2", "BBB"), option("b", "AAA"), option("a", "AAA")]).map((item) => item.mint),
    ).toEqual(["a", "b", "2"]);
  });
});
