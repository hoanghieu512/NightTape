import { describe, expect, it } from "vitest";
import {
  EXIT_NETWORK_MESSAGE,
  EXIT_SELL_SIZES,
  EXIT_UNREADABLE_MESSAGE,
  exitCaption,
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
  it("names fromCache and fetchedAt in ET", () => {
    expect(exitCaption(false, fetchedAt)).toBe("fromCache: false. fetchedAt: 12 Dec 2026, 10:14 ET.");
    expect(exitCaption(true, "")).toBe("fromCache: true. fetchedAt: -.");
  });
});
