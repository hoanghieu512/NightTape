import { describe, expect, it } from "vitest";
import {
  EXIT_NETWORK_MESSAGE,
  EXIT_SELL_SIZES,
  EXIT_UNREADABLE_MESSAGE,
  benchmarkLine,
  exitCaption,
  exitCostNote,
  interpretExitHttp,
} from "../exitView.ts";

const fetchedAt = "2026-12-12T15:14:00.000Z";

function quote(partial: Record<string, unknown>): Record<string, unknown> {
  return {
    side: "sell",
    usd: 1000,
    status: "OK",
    swapType: "rfq",
    outUsd: 990.5,
    quality: { flags: [], exitCost: 0.01 },
    ...partial,
  };
}

describe("EXIT constants", () => {
  it("checks the three sell sizes and keeps the plain failure lines", () => {
    expect(EXIT_SELL_SIZES).toEqual([1000, 5000, 25000]);
    expect(EXIT_NETWORK_MESSAGE).toBe("The exit check could not be reached.");
    expect(EXIT_UNREADABLE_MESSAGE).toBe("The exit check returned an unreadable response.");
  });
});

describe("interpretExitHttp", () => {
  it("keeps sell quotes at 1000, 5000, and 25000 and drops buys", () => {
    const view = interpretExitHttp(200, {
      status: "OK",
      fromCache: false,
      fetchedAt,
      quotes: [
        quote({ side: "buy", usd: 5000, outUsd: 1 }),
        quote({ usd: 1000, outUsd: 990.5, swapType: "rfq", quality: { flags: [], exitCost: 0.01 } }),
        quote({
          usd: 5000,
          status: "NO_ROUTE",
          swapType: null,
          outUsd: null,
          quality: { flags: ["MARK_SUSPECT"], exitCost: null },
        }),
        quote({
          usd: 25000,
          status: "OK",
          swapType: "amm",
          outUsd: 20000,
          quality: { flags: ["QUOTE_SUSPECT"], exitCost: null },
        }),
      ],
    });
    expect(view.ok).toBe(true);
    if (!view.ok) return;
    expect(view.fromCache).toBe(false);
    expect(view.quotes.map((row) => row.usd)).toEqual([1000, 5000, 25000]);
    expect(view.quotes[0]).toMatchObject({ outUsd: 990.5, exitCost: 0.01, route: "RFQ", flags: [] });
    expect(view.quotes[1]).toMatchObject({ outUsd: null, exitCost: null, route: "NO_ROUTE", flags: ["MARK_SUSPECT"] });
    expect(view.quotes[2]).toMatchObject({ outUsd: 20000, exitCost: null, route: "AGGREGATOR", flags: ["QUOTE_SUSPECT"] });
  });

  it("fills a missing size with dashes", () => {
    const view = interpretExitHttp(200, {
      status: "OK",
      fromCache: true,
      fetchedAt,
      quotes: [quote({ usd: 1000 })],
    });
    expect(view.ok).toBe(true);
    if (!view.ok) return;
    expect(view.fromCache).toBe(true);
    expect(view.quotes[1]).toEqual({ usd: 5000, outUsd: null, exitCost: null, route: "-", flags: [] });
  });

  it("rejects a 200 body that is not an OK exit check", () => {
    expect(interpretExitHttp(200, { status: "NOPE" })).toEqual({
      ok: false,
      message: "The exit check returned an unexpected response.",
    });
    expect(interpretExitHttp(200, null).ok).toBe(false);
  });

  it("formats the local rate limit with retryAfterSeconds", () => {
    expect(interpretExitHttp(429, { error: "RATE_LIMITED_LOCAL", retryAfterSeconds: 8 })).toEqual({
      ok: false,
      message: "Rate limit reached, try again in 8 s",
    });
    expect(interpretExitHttp(429, { retryAfterSeconds: 8.2 })).toEqual({
      ok: false,
      message: "Rate limit reached, try again in 9 s",
    });
    expect(interpretExitHttp(429, {})).toEqual({
      ok: false,
      message: "Rate limit reached, try again later.",
    });
    expect(interpretExitHttp(429, { retryAfterSeconds: -1 })).toEqual({
      ok: false,
      message: "Rate limit reached, try again later.",
    });
  });

  it("uses plain messages for configuration, mint, and other failures", () => {
    expect(interpretExitHttp(503, { error: "NOT_CONFIGURED", message: "Missing environment variables." })).toEqual({
      ok: false,
      message: "Exit check is not configured.",
    });
    expect(interpretExitHttp(503, { error: "UNIVERSE_UNAVAILABLE", message: "The universe file is missing." })).toEqual({
      ok: false,
      message: "The universe file is missing.",
    });
    expect(interpretExitHttp(400, { error: "INVALID_MINT", message: "mint must be a base58 address." })).toEqual({
      ok: false,
      message: "mint must be a base58 address.",
    });
    expect(interpretExitHttp(400, {})).toEqual({ ok: false, message: "The mint is not valid." });
    expect(interpretExitHttp(404, { error: "UNKNOWN_MINT", message: "This mint is not in the universe." })).toEqual({
      ok: false,
      message: "This mint is not in the universe.",
    });
    expect(interpretExitHttp(404, {})).toEqual({ ok: false, message: "This mint is not in the universe." });
    expect(interpretExitHttp(500, { error: "EXIT_CHECK_FAILED", message: "The exit check failed." })).toEqual({
      ok: false,
      message: "The exit check failed.",
    });
    expect(interpretExitHttp(502, null)).toEqual({ ok: false, message: "The exit check is unavailable." });
  });
});

describe("exitCaption", () => {
  it("uses plain words for a live and a cached quote", () => {
    expect(exitCaption(false, fetchedAt)).toBe("Live quote fetched 12 Dec 2026, 10:14 ET.");
    expect(exitCaption(true, fetchedAt)).toBe("Cached quote from 12 Dec 2026, 10:14 ET (reused for up to 30 s).");
  });

  it("says the time is unknown when fetchedAt is empty", () => {
    expect(exitCaption(false, "")).toBe("Live quote, time unknown.");
    expect(exitCaption(true, "")).toBe("Cached quote, time unknown.");
  });

  it("never prints the raw JSON keys", () => {
    expect(exitCaption(true, fetchedAt)).not.toMatch(/fromCache|fetchedAt/);
  });
});

describe("exitCostNote", () => {
  it("names the mark that was actually used", () => {
    expect(exitCostNote("coingecko")).toBe(
      "Exit cost is the gap between the quote and the CoinGecko price; a negative value means the quote paid above it.",
    );
    expect(exitCostNote("jupiter_buy_implied")).toBe(
      "Exit cost is the gap between the quote and the price implied by a $5,000 buy quote; a negative value means the quote paid above it.",
    );
    expect(exitCostNote("reference")).toBe(
      "Exit cost is the gap between the quote and the reference price; a negative value means the quote paid above it.",
    );
  });

  it("uses the general wording when the source is unknown", () => {
    expect(exitCostNote(null)).toBe(
      "Exit cost is the gap between the quote and the mark (the CoinGecko price, or a fallback when CoinGecko has none); a negative value means the quote paid above it.",
    );
  });

  it("chooses the note from the body's sizing.source", () => {
    const view = interpretExitHttp(200, {
      status: "OK",
      fromCache: false,
      fetchedAt,
      quotes: [],
      sizing: { priceUsd: 12.5, source: "jupiter_buy_implied" },
    });
    expect(view.ok).toBe(true);
    if (!view.ok) return;
    expect(exitCostNote(view.benchmark.markSource)).toContain("the price implied by a $5,000 buy quote");
    expect(exitCostNote(view.benchmark.markSource)).not.toContain("CoinGecko");
  });

  it("keeps raw source codes and em dashes out of the copy", () => {
    for (const source of ["coingecko", "jupiter_buy_implied", "reference", null] as const) {
      const note = exitCostNote(source);
      expect(note).not.toMatch(/jupiter_buy_implied|[A-Z]+_[A-Z]+/);
      expect(note.includes("\u2014")).toBe(false);
    }
  });
});

describe("benchmark", () => {
  const base = { status: "OK", fromCache: false, fetchedAt, quotes: [] };

  function benchmarkOf(extra: Record<string, unknown>) {
    const view = interpretExitHttp(200, { ...base, ...extra });
    if (!view.ok) throw new Error("expected ok");
    return view.benchmark;
  }

  it("reads the session, CoinGecko price and reference from a full body", () => {
    const benchmark = benchmarkOf({
      session: { phase: "WEEKEND" },
      cg: { priceUsd: 338.12 },
      reference: { price: 338.65, type: "LAST_OFFICIAL_CLOSE", sourceTimestamp: null },
    });
    expect(benchmark).toEqual({
      phase: "WEEKEND",
      cgPriceUsd: 338.12,
      referencePrice: 338.65,
      referenceType: "LAST_OFFICIAL_CLOSE",
      markSource: null,
    });
    expect(benchmarkLine(benchmark)).toBe(
      "Session: Weekend. CoinGecko price $338.12. Reference $338.65 (last official close).",
    );
  });

  it("words a live reference and omits the parenthesis for an unknown type", () => {
    const live = benchmarkOf({
      session: { phase: "REGULAR" },
      cg: { priceUsd: 10 },
      reference: { price: 10.5, type: "LIVE_TRADFI" },
    });
    expect(benchmarkLine(live)).toBe("Session: Regular hours. CoinGecko price $10.00. Reference $10.50 (live).");
    const other = benchmarkOf({ reference: { price: 10.5, type: "SOMETHING_ELSE" } });
    expect(benchmarkLine(other)).toBe("Reference $10.50.");
  });

  it("leaves out the parts that are missing", () => {
    const benchmark = benchmarkOf({ session: { phase: "AFTER_HOURS" }, cg: { priceUsd: 5 }, reference: null });
    expect(benchmark).toEqual({
      phase: "AFTER_HOURS",
      cgPriceUsd: 5,
      referencePrice: null,
      referenceType: null,
      markSource: null,
    });
    expect(benchmarkLine(benchmark)).toBe("Session: After hours. CoinGecko price $5.00.");
  });

  it("turns malformed values into null and an empty line", () => {
    const benchmark = benchmarkOf({
      session: "WEEKEND",
      cg: { priceUsd: "338" },
      reference: { price: Number.NaN, type: 7 },
    });
    expect(benchmark).toEqual({
      phase: null,
      cgPriceUsd: null,
      referencePrice: null,
      referenceType: null,
      markSource: null,
    });
    expect(benchmarkLine(benchmark)).toBe("");
    expect(benchmarkOf({ cg: [], reference: { price: null } })).toEqual({
      phase: null,
      cgPriceUsd: null,
      referencePrice: null,
      referenceType: null,
      markSource: null,
    });
  });

  it("reads the mark source from sizing.source and ignores unknown values", () => {
    for (const source of ["coingecko", "jupiter_buy_implied", "reference"] as const) {
      expect(benchmarkOf({ sizing: { priceUsd: 10, source } }).markSource).toBe(source);
    }
    expect(benchmarkOf({ sizing: { priceUsd: 10, source: "other" } }).markSource).toBeNull();
    expect(benchmarkOf({ sizing: { priceUsd: null, source: null } }).markSource).toBeNull();
    expect(benchmarkOf({ sizing: "coingecko" }).markSource).toBeNull();
    expect(benchmarkOf({}).markSource).toBeNull();
  });

  it("never shows a raw phase code", () => {
    for (const phase of ["REGULAR", "AFTER_HOURS", "OVERNIGHT_CLOSED", "WEEKEND"]) {
      const line = benchmarkLine(benchmarkOf({ session: { phase } }));
      expect(line).not.toContain(phase);
      expect(line).not.toContain("_");
    }
  });
});
