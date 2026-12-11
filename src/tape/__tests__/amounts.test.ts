import { describe, expect, it } from "vitest";
import { buyAmountBaseUnits, exitHaircut, impliedPriceFromBuy, pickSizingMark, sellAmountBaseUnits } from "../amounts";

describe("sellAmountBaseUnits", () => {
  it("returns null for a missing, zero, negative or non-finite price", () => {
    expect(sellAmountBaseUnits(1000, null, 6)).toBeNull();
    expect(sellAmountBaseUnits(1000, 0, 6)).toBeNull();
    expect(sellAmountBaseUnits(1000, -5, 6)).toBeNull();
    expect(sellAmountBaseUnits(1000, Number.NaN, 6)).toBeNull();
    expect(sellAmountBaseUnits(1000, Number.POSITIVE_INFINITY, 6)).toBeNull();
  });

  it("returns null for invalid decimals", () => {
    expect(sellAmountBaseUnits(1000, 10, -1)).toBeNull();
    expect(sellAmountBaseUnits(1000, 10, 19)).toBeNull();
    expect(sellAmountBaseUnits(1000, 10, 1.5)).toBeNull();
  });

  it("computes exact amounts with 6 decimals", () => {
    expect(sellAmountBaseUnits(1000, 8, 6)).toBe("125000000");
    expect(sellAmountBaseUnits(1000, 100, 6)).toBe("10000000");
  });

  it("matches the real 5k xStock quote request with 8 decimals", () => {
    expect(sellAmountBaseUnits(5000, 125.7, 8)).toBe("3977724741");
  });

  it("rounds down with 9 decimals", () => {
    expect(sellAmountBaseUnits(10, 3, 9)).toBe("3333333333");
  });

  it("rounds down with 0 decimals", () => {
    expect(sellAmountBaseUnits(10, 3, 0)).toBe("3");
  });

  it("returns null when the amount rounds down to zero", () => {
    expect(sellAmountBaseUnits(1000, 1e9, 0)).toBeNull();
  });

  it("returns an integer string for large amounts", () => {
    const result = sellAmountBaseUnits(25000, 0.0001, 18);
    expect(result).toMatch(/^\d+$/);
  });
});

describe("buyAmountBaseUnits", () => {
  it("converts USD to USDC base units", () => {
    expect(buyAmountBaseUnits(5000)).toBe("5000000000");
    expect(buyAmountBaseUnits(0.5)).toBe("500000");
  });

  it("returns null for invalid amounts", () => {
    expect(buyAmountBaseUnits(0)).toBeNull();
    expect(buyAmountBaseUnits(-1)).toBeNull();
    expect(buyAmountBaseUnits(Number.NaN)).toBeNull();
  });
});

describe("impliedPriceFromBuy", () => {
  it("computes the price from the quote numbers (3977724741 base units, 8 decimals, 5000 USD)", () => {
    const price = impliedPriceFromBuy(5000, "3977724741", 8);
    expect(price).not.toBeNull();
    expect(price as number).toBeCloseTo(125.7, 1);
  });

  it("returns null for a zero amount", () => {
    expect(impliedPriceFromBuy(5000, "0", 8)).toBeNull();
  });

  it("returns null for a missing amount", () => {
    expect(impliedPriceFromBuy(5000, null, 8)).toBeNull();
  });

  it("returns null for a non-numeric or non-finite input", () => {
    expect(impliedPriceFromBuy(5000, "abc", 8)).toBeNull();
    expect(impliedPriceFromBuy(5000, "1.5", 8)).toBeNull();
    expect(impliedPriceFromBuy(Number.NaN, "3977724741", 8)).toBeNull();
    expect(impliedPriceFromBuy(Number.POSITIVE_INFINITY, "3977724741", 8)).toBeNull();
    expect(impliedPriceFromBuy(5000, "3977724741", -1)).toBeNull();
  });
});

describe("pickSizingMark", () => {
  it("prefers CoinGecko", () => {
    expect(pickSizingMark({ cgPriceUsd: 10, buyImpliedPriceUsd: 11, referencePriceUsd: 12 })).toEqual({
      priceUsd: 10,
      source: "coingecko",
    });
  });

  it("falls back to the buy-implied price", () => {
    expect(pickSizingMark({ cgPriceUsd: null, buyImpliedPriceUsd: 11, referencePriceUsd: 12 })).toEqual({
      priceUsd: 11,
      source: "jupiter_buy_implied",
    });
    expect(pickSizingMark({ cgPriceUsd: 0, buyImpliedPriceUsd: 11, referencePriceUsd: 12 }).source).toBe("jupiter_buy_implied");
  });

  it("falls back to the reference", () => {
    expect(pickSizingMark({ cgPriceUsd: null, buyImpliedPriceUsd: Number.NaN, referencePriceUsd: 12 })).toEqual({
      priceUsd: 12,
      source: "reference",
    });
  });

  it("returns no mark when nothing is usable", () => {
    expect(pickSizingMark({ cgPriceUsd: null, buyImpliedPriceUsd: null, referencePriceUsd: null })).toEqual({
      priceUsd: null,
      source: null,
    });
    expect(pickSizingMark({ cgPriceUsd: -1, buyImpliedPriceUsd: 0, referencePriceUsd: Number.POSITIVE_INFINITY })).toEqual({
      priceUsd: null,
      source: null,
    });
  });
});

describe("exitHaircut", () => {
  it("computes a normal haircut", () => {
    // 50 tokens at a mark of 100 are worth 5000; 4975 received is a 0.5 percent haircut.
    expect(exitHaircut("4975000000", "50000000", 6, 100)).toBeCloseTo(0.005, 10);
  });

  it("is negative when the quote beats the mark", () => {
    expect(exitHaircut("5050000000", "50000000", 6, 100)).toBeCloseTo(-0.01, 10);
  });

  it("computes the haircut of the real 5k xStock quote against the on-chain price", () => {
    const value = exitHaircut("5026939041", "3977724741", 8, 126.90211544034707);
    expect(value).not.toBeNull();
    expect(value as number).toBeGreaterThan(0.003);
    expect(value as number).toBeLessThan(0.006);
  });

  it("returns null for a null mark", () => {
    expect(exitHaircut("4975000000", "50000000", 6, null)).toBeNull();
  });

  it("returns null for a zero or negative mark", () => {
    expect(exitHaircut("4975000000", "50000000", 6, 0)).toBeNull();
    expect(exitHaircut("4975000000", "50000000", 6, -3)).toBeNull();
  });

  it("returns null for other missing inputs", () => {
    expect(exitHaircut(null, "50000000", 6, 100)).toBeNull();
    expect(exitHaircut("4975000000", null, 6, 100)).toBeNull();
    expect(exitHaircut("4975000000", "50000000", null, 100)).toBeNull();
    expect(exitHaircut("abc", "50000000", 6, 100)).toBeNull();
    expect(exitHaircut("4975000000", "0", 6, 100)).toBeNull();
  });
});
