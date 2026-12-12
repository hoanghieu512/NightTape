import { describe, expect, it } from "vitest";
import type { TapeLine, TapeQuoteLine } from "../line.ts";
import { MARK_SUSPECT_RELATIVE_GAP, QUOTE_SUSPECT_HAIRCUT, assessQuote } from "../quality.ts";
import { findLine, loadSampleLines } from "./sampleLines.ts";

const lines = loadSampleLines();

function sell(line: TapeLine, usd: number): TapeQuoteLine {
  const quote = line.quotes.find((q) => q.side === "sell" && q.usd === usd);
  if (quote === undefined) throw new Error("sell quote not found");
  return quote;
}

describe("assessQuote on recorded lines", () => {
  it("flags SNDKON as MARK_SUSPECT and gives no exit cost", () => {
    const line = findLine(lines, "SNDKON", "REGULAR");
    const quote = sell(line, 25000);
    expect(quote.status).toBe("OK");
    const quality = assessQuote(line, quote);
    expect(quality.flags).toContain("MARK_SUSPECT");
    expect(quality.exitCost).toBeNull();
  });

  it("flags SNDK as QUOTE_SUSPECT when the quote pays far above the mark", () => {
    const line = findLine(lines, "SNDK", "REGULAR");
    const quality = assessQuote(line, sell(line, 1000));
    expect(quality.flags).toEqual(["QUOTE_SUSPECT"]);
    expect(quality.exitCost).toBeNull();
  });

  it("gives a finite exit cost for an AAPLX REGULAR sell", () => {
    const line = findLine(lines, "AAPLX", "REGULAR", "2026-12-11T14:58");
    const quote = sell(line, 25000);
    const quality = assessQuote(line, quote);
    expect(quality.flags).toEqual([]);
    expect(Number.isFinite(quality.exitCost)).toBe(true);
    expect(quality.exitCost).toBe(quote.haircutVsMark);
  });

  it("gives null for a NO_ROUTE quote", () => {
    const line = findLine(lines, "COIN", "REGULAR");
    const quote = sell(line, 25000);
    expect(quote.status).toBe("NO_ROUTE");
    expect(assessQuote(line, quote)).toEqual({ flags: [], exitCost: null });
  });

  it("gives null for a quote that failed with an HTTP error", () => {
    const line = findLine(lines, "NFLXX", "OVERNIGHT_CLOSED", "2026-12-12T01:28");
    const quote = sell(line, 25000);
    expect(quote.status).toBe("HTTP_ERROR");
    expect(assessQuote(line, quote).exitCost).toBeNull();
  });

  it("never falls back to another haircut field when haircutVsMark is missing", () => {
    const line = findLine(lines, "AAPLX", "REGULAR", "2026-12-11T14:50");
    const quote = sell(line, 25000);
    expect(quote.status).toBe("OK");
    expect(typeof quote.haircutVsCg).toBe("number");
    expect(quote.haircutVsMark).toBeUndefined();
    expect(assessQuote(line, quote).exitCost).toBeNull();
  });

  it("gives no exit cost for a buy quote", () => {
    const line = findLine(lines, "AAPLX", "REGULAR", "2026-12-11T14:58");
    const buy = line.quotes.find((q) => q.side === "buy");
    if (buy === undefined) throw new Error("buy quote not found");
    expect(assessQuote(line, buy).exitCost).toBeNull();
  });
});

describe("thresholds", () => {
  const base = findLine(lines, "AAPLX", "REGULAR", "2026-12-11T14:58");
  const quote = sell(base, 5000);

  it("exports the documented values", () => {
    expect(MARK_SUSPECT_RELATIVE_GAP).toBe(0.2);
    expect(QUOTE_SUSPECT_HAIRCUT).toBe(-0.02);
  });

  it("treats a CoinGecko to reference gap of exactly 20% as fine and more as suspect", () => {
    const at = { ...base, cg: { ...base.cg, priceUsd: 120 }, reference: { price: 100, type: "LIVE_TRADFI", sourceTimestamp: null } };
    const over = { ...at, cg: { ...at.cg, priceUsd: 121 } };
    const under = { ...at, cg: { ...at.cg, priceUsd: 79 } };
    expect(assessQuote(at, quote).flags).toEqual([]);
    expect(assessQuote(over, quote).flags).toEqual(["MARK_SUSPECT"]);
    expect(assessQuote(under, quote).flags).toEqual(["MARK_SUSPECT"]);
  });

  it("does not flag the mark when a price is missing", () => {
    expect(assessQuote({ ...base, reference: null }, quote).flags).toEqual([]);
    expect(assessQuote({ ...base, cg: { ...base.cg, priceUsd: null } }, quote).flags).toEqual([]);
  });

  it("flags a sell only when it pays more than 2% above the mark", () => {
    expect(assessQuote(base, { ...quote, haircutVsMark: -0.02 }).flags).toEqual([]);
    expect(assessQuote(base, { ...quote, haircutVsMark: -0.0201 }).flags).toEqual(["QUOTE_SUSPECT"]);
  });
});
