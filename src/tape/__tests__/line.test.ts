import { describe, expect, it } from "vitest";
import type { PriceSnapshot } from "../../core/models";
import sell from "../../providers/__fixtures__/jup-sell-xstock-5k.json";
import tinyDust from "../../providers/__fixtures__/jup-sell-xstock-tiny-dust.json";
import { classifyJupiterResponse } from "../../providers/jupiter/classify";
import { buildTapeLine } from "../line";

const NOW = new Date("2026-12-11T14:35:00.000Z");

const token = {
  mint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh",
  tokenSymbol: "NVDAX",
  coinId: "nvidia-xstock",
  underlyingSymbol: "NVDA",
  decimals: 8,
};

const reference: PriceSnapshot = {
  priceUsd: 127,
  priceType: "LIVE_TRADFI",
  source: "Finnhub",
  sourceTimestamp: "2026-12-11T14:34:58.000Z",
  fetchedAt: "2026-12-11T14:35:00.000Z",
  dataMode: "LIVE",
};

describe("buildTapeLine", () => {
  const line = buildTapeLine({
    now: NOW,
    token,
    cg: { priceUsd: 126.90211544, reserveUsd: 3831487.5, volume24hUsd: 8638047.8 },
    reference,
    quotes: [
      {
        side: "sell",
        usd: 5000,
        amountBaseUnits: "3977724741",
        result: classifyJupiterResponse(sell.meta.status, sell.body),
        ms: 399,
      },
      {
        side: "sell",
        usd: 1000,
        amountBaseUnits: "1",
        result: classifyJupiterResponse(tinyDust.meta.status, tinyDust.body),
        ms: 307,
      },
      { side: "buy", usd: 5000, amountBaseUnits: "5000000000", result: null, skipReason: "no_mark_price", ms: null },
    ],
    ms: { cg: 1112, reference: 200 },
  });

  it("records the session phase for the fixed time", () => {
    expect(line.ts).toBe("2026-12-11T14:35:00.000Z");
    expect(line.session).toEqual({ phase: "REGULAR", referencePolicy: "LIVE_TRADFI" });
  });

  it("carries token identity, cg data and the reference", () => {
    expect(line.mint).toBe(token.mint);
    expect(line.tokenSymbol).toBe("NVDAX");
    expect(line.coinId).toBe("nvidia-xstock");
    expect(line.underlyingSymbol).toBe("NVDA");
    expect(line.cg).toEqual({ priceUsd: 126.90211544, reserveUsd: 3831487.5, volume24hUsd: 8638047.8 });
    expect(line.reference).toEqual({ price: 127, type: "LIVE_TRADFI", sourceTimestamp: "2026-12-11T14:34:58.000Z" });
    expect(line.referenceReason).toBeNull();
    expect(line.ms).toEqual({ cg: 1112, reference: 200 });
  });

  it("fills an OK sell quote with both haircuts", () => {
    const q = line.quotes[0];
    expect(q?.status).toBe("OK");
    expect(q?.router).toBe("jupiterz");
    expect(q?.outAmount).toBe("5026939041");
    expect(q?.haircutVsCg).toBeGreaterThan(0.003);
    expect(q?.haircutVsCg).toBeLessThan(0.006);
    // Reference 127 gives a larger haircut than the on-chain mark of 126.90.
    expect((q?.haircutVsRef ?? 0) > (q?.haircutVsCg ?? 1)).toBe(true);
    expect(q?.error).toBeNull();
  });

  it("records failures and skips as data", () => {
    expect(line.quotes[1]?.status).toBe("NO_ROUTE");
    expect(line.quotes[1]?.error).toBe("Failed to get quotes");
    expect(line.quotes[1]?.haircutVsCg).toBeNull();
    expect(line.quotes[2]?.status).toBe("SKIPPED");
    expect(line.quotes[2]?.error).toBe("no_mark_price");
  });

  it("records the sizing mark and the haircut against it", () => {
    expect(line.sizing).toEqual({ priceUsd: 126.90211544, source: "coingecko" });
    // The mark is the CoinGecko price here, so both haircuts agree.
    expect(line.quotes[0]?.haircutVsMark).toBeCloseTo(line.quotes[0]?.haircutVsCg ?? Number.NaN, 12);
    expect(line.quotes[2]?.haircutVsMark).toBeNull();
  });

  it("sizes from the buy-implied price when CoinGecko has no price", () => {
    const sellResult = classifyJupiterResponse(sell.meta.status, sell.body);
    if (sellResult.status !== "OK") throw new Error("fixture must classify as OK");
    // Stand-in buy result: 5000 USD in, 3977724741 token base units out (8 decimals), about 125.70 per token.
    const buyResult = { ...sellResult, outAmount: "3977724741" };
    const noCg = buildTapeLine({
      now: NOW,
      token,
      cg: null,
      reference,
      quotes: [
        { side: "buy", usd: 5000, amountBaseUnits: "5000000000", result: buyResult, ms: 300 },
        { side: "sell", usd: 5000, amountBaseUnits: "3977724741", result: sellResult, ms: 399 },
      ],
      ms: { cg: null, reference: 200 },
    });
    expect(noCg.sizing.source).toBe("jupiter_buy_implied");
    expect(noCg.sizing.priceUsd).toBeCloseTo(125.7, 1);
    const q = noCg.quotes[1];
    expect(q?.haircutVsCg).toBeNull();
    expect(q?.haircutVsRef).not.toBeNull();
    expect(q?.haircutVsMark).not.toBeNull();
  });

  it("falls back to the reference, then to no mark", () => {
    const refOnly = buildTapeLine({ now: NOW, token, cg: null, reference, quotes: [], ms: { cg: null, reference: 1 } });
    expect(refOnly.sizing).toEqual({ priceUsd: 127, source: "reference" });
    const none = buildTapeLine({ now: NOW, token, cg: null, reference: null, quotes: [], ms: { cg: null, reference: null } });
    expect(none.sizing).toEqual({ priceUsd: null, source: null });
  });

  it("holds no key-like field or header", () => {
    const text = JSON.stringify(line);
    expect(text).not.toMatch(/api[-_ ]?key|secret|authorization|x-api|header|password/i);
    expect(text).not.toContain("\u2014");
  });

  it("gives a reason when the reference is missing", () => {
    const missing = buildTapeLine({ now: NOW, token, cg: null, reference: null, quotes: [], ms: { cg: null, reference: null } });
    expect(missing.reference).toBeNull();
    expect(missing.referenceReason).toBe("not_fetched");
    expect(missing.cg).toEqual({ priceUsd: null, reserveUsd: null, volume24hUsd: null });

    const unavailable = buildTapeLine({
      now: NOW,
      token,
      cg: null,
      reference: { ...reference, priceUsd: null, priceType: "UNAVAILABLE" },
      quotes: [],
      ms: { cg: null, reference: null },
    });
    expect(unavailable.reference).toBeNull();
    expect(unavailable.referenceReason).toBe("unavailable");
  });
});
