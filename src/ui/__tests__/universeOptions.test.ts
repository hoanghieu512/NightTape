import { describe, expect, it } from "vitest";
import { defaultMint, initialMint, sortUniverseOptions, type UniverseOption } from "../universeOptions.ts";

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

describe("initialMint", () => {
  const options = [option("aapl", "AAPLX", "AAPL"), option("avgo", "AVGOX", "AVGO")];

  it("prefers the story token when it is in the list", () => {
    expect(initialMint(options, "avgo")).toBe("avgo");
  });

  it("falls back to defaultMint when the story token is missing or not listed", () => {
    expect(initialMint(options, null)).toBe("aapl");
    expect(initialMint(options, "unknown")).toBe("aapl");
    expect(initialMint([], "avgo")).toBe("");
  });
});

describe("sortUniverseOptions", () => {
  it("sorts by symbol and then by mint", () => {
    expect(
      sortUniverseOptions([option("2", "BBB"), option("b", "AAA"), option("a", "AAA")]).map((item) => item.mint),
    ).toEqual(["a", "b", "2"]);
  });
});
