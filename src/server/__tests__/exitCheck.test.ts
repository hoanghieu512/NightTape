import { describe, expect, it } from "vitest";
import cgPrices from "../../providers/__fixtures__/cg-onchain-simple-price-nvda3.json";
import finnhubNvda from "../../providers/__fixtures__/finnhub-nvda.json";
import jupSell from "../../providers/__fixtures__/jup-sell-xstock-5k.json";
import jupNoRoute from "../../providers/__fixtures__/jup-sell-xstock-tiny-dust.json";
import type { FetchLike } from "../../providers/types.ts";
import { USDC_MINT, sellAmountBaseUnits } from "../../tape/amounts.ts";
import type { Universe, UniverseEntry } from "../../tape/registry.ts";
import { createCachingFetch } from "../cachingFetch.ts";
import {
  EXIT_RESULT_TTL_MS,
  UnknownMintError,
  checkExit,
  createExitCheckState,
  createRateGuard,
  type ExitCheckDeps,
  type ExitCheckOk,
} from "../exitCheck.ts";

const NVDA_MINT = "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh";
const OTHER_MINT = "NVDAVuiB7hwd3m5Wa1JuHNovPaPG6BH1QNztbKFxNjv";
const NOT_IN_UNIVERSE = "So11111111111111111111111111111111111111112";

// Fake values that only exist in these tests.
const KEYS = { coingecko: "fake-cg-credential-for-tests", jupiter: "fake-jup-credential-for-tests", finnhub: "fake-fh-credential-for-tests" };

function entry(mint: string, tokenSymbol: string, decimals: number): UniverseEntry {
  return {
    rwaId: "nvidia",
    underlyingSymbol: "NVDA",
    underlyingName: "NVIDIA",
    coinId: "nvidia-test",
    tokenName: tokenSymbol,
    tokenSymbol,
    mint,
    decimals,
    verification: { chain: [], verifiedAt: "2026-12-11T00:00:00.000Z" },
  };
}

const universe: Universe = {
  generatedAt: "2026-12-11T00:00:00.000Z",
  source: "coingecko",
  entries: [entry(NVDA_MINT, "NVDAX", 8), entry(OTHER_MINT, "NVDAO", 8)],
};

type Call = { url: string; headers: Record<string, string> };
type Reply = { status: number; body: string };

const EMPTY_CG: Reply = { status: 200, body: JSON.stringify({ data: { attributes: { token_prices: {} } } }) };

type FakeOptions = {
  cg?: Reply;
  finnhub?: Reply;
  jupiter?: (url: URL) => Reply;
};

function fakeFetch(options: FakeOptions = {}): { fetch: FetchLike; calls: Call[]; count(host: string): number } {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, headers: init?.headers ?? {} });
    if (url.includes("coingecko.com")) return reply(options.cg ?? { status: cgPrices.meta.status, body: cgPrices.body });
    if (url.includes("finnhub.io")) return reply(options.finnhub ?? { status: finnhubNvda.meta.status, body: finnhubNvda.body });
    if (url.includes("api.jup.ag")) {
      const handler = options.jupiter ?? ((): Reply => ({ status: jupSell.meta.status, body: jupSell.body }));
      return reply(handler(new URL(url)));
    }
    throw new Error("unexpected host");
  };
  return { fetch, calls, count: (host) => calls.filter((c) => c.url.includes(host)).length };
}

function reply(r: Reply): { status: number; text(): Promise<string> } {
  return { status: r.status, text: async () => r.body };
}

function makeDeps(fetchImpl: FetchLike, clock: { ms: number }, extra: Partial<ExitCheckDeps> = {}): ExitCheckDeps {
  return {
    universe,
    keys: KEYS,
    fetchImpl,
    state: createExitCheckState(),
    now: () => new Date(clock.ms),
    ...extra,
  };
}

function expectOk(result: Awaited<ReturnType<typeof checkExit>>): ExitCheckOk {
  expect(result.status).toBe("OK");
  if (result.status !== "OK") throw new Error("expected OK");
  return result;
}

const START = Date.parse("2026-12-14T15:00:00.000Z");

describe("checkExit", () => {
  it("returns three sell quotes with quality and telemetry on the OK path", async () => {
    const fake = fakeFetch();
    const result = expectOk(await checkExit(NVDA_MINT, makeDeps(fake.fetch, { ms: START })));

    expect(result.fetchedAt).toBe("2026-12-14T15:00:00.000Z");
    expect(result.session.phase).toBe("REGULAR");
    expect(result.token).toMatchObject({ mint: NVDA_MINT, tokenSymbol: "NVDAX", underlyingSymbol: "NVDA", decimals: 8, issuer: null });
    expect(result.cg.priceUsd).toBeCloseTo(126.9021, 3);
    expect(result.reference?.price).toBe(148.44);
    expect(result.sizing.source).toBe("coingecko");

    expect(result.quotes.map((q) => `${q.side}${q.usd}`)).toEqual(["sell1000", "sell5000", "sell25000"]);
    for (const quote of result.quotes) {
      expect(quote.status).toBe("OK");
      expect(quote.swapType).toBe("rfq");
      expect(quote.quality).toBeDefined();
    }
    const mark = result.sizing.priceUsd as number;
    for (const quote of result.quotes) {
      expect(quote.amountIn).toBe(sellAmountBaseUnits(quote.usd, mark, 8));
    }
    const fiveK = result.quotes[1];
    expect(Number.isFinite(fiveK?.haircutVsMark)).toBe(true);

    // The sell quotes go from the token to USDC.
    const jupiterCalls = fake.calls.filter((c) => c.url.includes("api.jup.ag"));
    expect(jupiterCalls).toHaveLength(3);
    for (const call of jupiterCalls) {
      const url = new URL(call.url);
      expect(url.searchParams.get("inputMint")).toBe(NVDA_MINT);
      expect(url.searchParams.get("outputMint")).toBe(USDC_MINT);
    }

    expect(result.telemetry.map((t) => t.provider)).toEqual(["coingecko", "finnhub", "jupiter", "jupiter", "jupiter"]);
    for (const t of result.telemetry) {
      expect(t.status).toBe(200);
      expect(t.cached).toBe(false);
      expect(t.path.startsWith("/")).toBe(true);
      expect(t.path).not.toContain("?");
      expect(t.ms).toBeGreaterThanOrEqual(0);
    }
    expect(result.telemetry[2]?.path).toBe("/swap/v2/order");
  });

  it("reports a no-route result without an exit cost", async () => {
    const fake = fakeFetch({ jupiter: () => ({ status: jupNoRoute.meta.status, body: jupNoRoute.body }) });
    const result = expectOk(await checkExit(NVDA_MINT, makeDeps(fake.fetch, { ms: START })));
    expect(result.quotes).toHaveLength(3);
    for (const quote of result.quotes) {
      expect(quote.status).toBe("NO_ROUTE");
      expect(quote.error).toBe("Failed to get quotes");
      expect(quote.quality.exitCost).toBeNull();
    }
    expect(result.telemetry.filter((t) => t.provider === "jupiter").map((t) => t.status)).toEqual([400, 400, 400]);
  });

  it("throws a typed error for a mint outside the universe and calls nothing", async () => {
    const fake = fakeFetch();
    const run = checkExit(NOT_IN_UNIVERSE, makeDeps(fake.fetch, { ms: START }));
    await expect(run).rejects.toBeInstanceOf(UnknownMintError);
    await expect(run).rejects.toMatchObject({ code: "UNKNOWN_MINT" });
    expect(fake.calls).toHaveLength(0);
  });

  it("sizes the sells from one buy when CoinGecko has no price", async () => {
    const buyOut = "3940000000";
    const fake = fakeFetch({
      cg: EMPTY_CG,
      jupiter: (url) =>
        url.searchParams.get("inputMint") === USDC_MINT
          ? { status: 200, body: JSON.stringify({ outAmount: buyOut, swapType: "rfq", router: "jupiterz", routePlan: [] }) }
          : { status: jupSell.meta.status, body: jupSell.body },
    });
    const result = expectOk(await checkExit(NVDA_MINT, makeDeps(fake.fetch, { ms: START })));

    expect(result.cg.priceUsd).toBeNull();
    expect(result.quotes.map((q) => `${q.side}${q.usd}`)).toEqual(["buy5000", "sell1000", "sell5000", "sell25000"]);
    expect(fake.count("api.jup.ag")).toBe(4);
    const impliedPrice = 5000 / (Number(buyOut) / 1e8);
    expect(result.sizing.source).toBe("jupiter_buy_implied");
    expect(result.sizing.priceUsd).toBeCloseTo(impliedPrice, 9);
    expect(result.quotes[3]?.amountIn).toBe(sellAmountBaseUnits(25000, result.sizing.priceUsd, 8));
  });

  it("skips the sells when there is no mark at all", async () => {
    const fake = fakeFetch({
      cg: EMPTY_CG,
      finnhub: { status: 200, body: "{}" },
      jupiter: () => ({ status: jupNoRoute.meta.status, body: jupNoRoute.body }),
    });
    const result = expectOk(await checkExit(NVDA_MINT, makeDeps(fake.fetch, { ms: START })));
    expect(result.sizing).toEqual({ priceUsd: null, source: null });
    expect(result.reference).toBeNull();
    expect(result.referenceReason).toBe("unavailable");
    expect(result.quotes.filter((q) => q.side === "sell").map((q) => q.status)).toEqual(["SKIPPED", "SKIPPED", "SKIPPED"]);
    expect(fake.count("api.jup.ag")).toBe(1);
  });

  it("returns RATE_LIMITED_LOCAL without calling Jupiter when the budget is used up", async () => {
    const fake = fakeFetch();
    const clock = { ms: START };
    const deps = makeDeps(fake.fetch, clock);
    expect(deps.state.guard.tryAcquire(40, START)).toEqual({ ok: true });

    const result = await checkExit(NVDA_MINT, deps);
    expect(result.status).toBe("RATE_LIMITED_LOCAL");
    if (result.status !== "RATE_LIMITED_LOCAL") return;
    expect(result.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(result.retryAfterSeconds).toBeLessThanOrEqual(60);
    expect(fake.count("api.jup.ag")).toBe(0);

    // A limited result is not cached: once the window has passed the check runs.
    clock.ms += 61_000;
    expectOk(await checkExit(NVDA_MINT, deps));
    expect(fake.count("api.jup.ag")).toBe(3);
  });

  it("counts the rolling budget across mints", async () => {
    const fake = fakeFetch();
    const deps = makeDeps(fake.fetch, { ms: START }, { state: createExitCheckState(createRateGuard(5, 60_000)) });
    expectOk(await checkExit(NVDA_MINT, deps));
    const second = await checkExit(OTHER_MINT, deps);
    expect(second.status).toBe("RATE_LIMITED_LOCAL");
    expect(fake.count("api.jup.ag")).toBe(3);
  });

  it("serves a finished check from the cache for 30 seconds", async () => {
    const fake = fakeFetch();
    const clock = { ms: START };
    const deps = makeDeps(fake.fetch, clock);
    const first = expectOk(await checkExit(NVDA_MINT, deps));
    expect(first.fromCache).toBe(false);
    const callsAfterFirst = fake.calls.length;

    clock.ms += EXIT_RESULT_TTL_MS - 1;
    const second = expectOk(await checkExit(NVDA_MINT, deps));
    expect(second.fromCache).toBe(true);
    expect(second.fetchedAt).toBe(first.fetchedAt);
    expect(fake.calls).toHaveLength(callsAfterFirst);

    clock.ms += 1;
    const third = expectOk(await checkExit(NVDA_MINT, deps));
    expect(third.fromCache).toBe(false);
    expect(fake.calls.length).toBe(callsAfterFirst * 2);
  });

  it("shares one running check between concurrent requests for the same mint", async () => {
    const fake = fakeFetch();
    const deps = makeDeps(fake.fetch, { ms: START });
    const [a, b] = await Promise.all([checkExit(NVDA_MINT, deps), checkExit(NVDA_MINT, deps)]);
    expect(a).toBe(b);
    expect(fake.count("api.jup.ag")).toBe(3);
  });

  it("labels telemetry as cached when the caching fetch answers", async () => {
    const fake = fakeFetch();
    const clock = { ms: START };
    const caching = createCachingFetch(fake.fetch, {
      ttlMsFor: (url) => (url.includes("coingecko.com") ? 120_000 : 0),
      now: () => clock.ms,
    });
    const deps = makeDeps(caching.fetch, clock, { cachedAt: caching.cachedAt });
    const first = expectOk(await checkExit(NVDA_MINT, deps));
    expect(first.telemetry[0]).toMatchObject({ provider: "coingecko", cached: false });

    clock.ms += EXIT_RESULT_TTL_MS + 1;
    const second = expectOk(await checkExit(NVDA_MINT, deps));
    expect(second.telemetry[0]).toMatchObject({ provider: "coingecko", cached: true, status: 200 });
    expect(fake.count("coingecko.com")).toBe(1);
    expect(second.telemetry.filter((t) => t.provider === "jupiter").every((t) => !t.cached)).toBe(true);
  });

  it("records a thrown request as a telemetry entry with no status", async () => {
    const calls: string[] = [];
    const failing: FetchLike = async (url) => {
      calls.push(url);
      if (url.includes("finnhub.io")) throw new Error("socket closed");
      return fakeFetch().fetch(url);
    };
    const result = expectOk(await checkExit(NVDA_MINT, makeDeps(failing, { ms: START })));
    const finnhub = result.telemetry.find((t) => t.provider === "finnhub");
    expect(finnhub).toMatchObject({ status: null, cached: false });
    expect(result.reference).toBeNull();
    expect(result.quotes.map((q) => q.status)).toEqual(["OK", "OK", "OK"]);
  });

  it("never puts a key, a header or a query string in the result", async () => {
    const fake = fakeFetch();
    const limited = createExitCheckState();
    limited.guard.tryAcquire(40, START);
    const results = [
      await checkExit(NVDA_MINT, makeDeps(fake.fetch, { ms: START })),
      await checkExit(OTHER_MINT, makeDeps(fake.fetch, { ms: START }, { state: limited })),
    ];
    // The keys really were sent, in headers.
    const sent = fake.calls.flatMap((c) => Object.values(c.headers));
    expect(sent).toEqual(expect.arrayContaining([KEYS.coingecko, KEYS.jupiter, KEYS.finnhub]));
    for (const result of results) {
      const text = JSON.stringify(result);
      for (const key of Object.values(KEYS)) expect(text).not.toContain(key);
      expect(text).not.toContain("x-api-key");
      expect(text).not.toContain("https://");
      expect(text).not.toContain("include_total_reserve_in_usd");
    }
  });
});

describe("createRateGuard", () => {
  it("allows requests up to the limit inside the window", () => {
    const guard = createRateGuard(3, 1000);
    expect(guard.tryAcquire(2, 0)).toEqual({ ok: true });
    expect(guard.tryAcquire(1, 10)).toEqual({ ok: true });
    expect(guard.tryAcquire(1, 20)).toEqual({ ok: false, retryAfterSeconds: 1 });
  });

  it("reserves nothing when it refuses", () => {
    const guard = createRateGuard(3, 1000);
    expect(guard.tryAcquire(2, 0)).toEqual({ ok: true });
    expect(guard.tryAcquire(2, 100)).toEqual({ ok: false, retryAfterSeconds: 1 });
    expect(guard.tryAcquire(1, 200)).toEqual({ ok: true });
  });

  it("frees requests as they leave the rolling window", () => {
    const guard = createRateGuard(2, 1000);
    expect(guard.tryAcquire(1, 0)).toEqual({ ok: true });
    expect(guard.tryAcquire(1, 600)).toEqual({ ok: true });
    expect(guard.tryAcquire(1, 700)).toEqual({ ok: false, retryAfterSeconds: 1 });
    expect(guard.tryAcquire(1, 1001)).toEqual({ ok: true });
    expect(guard.tryAcquire(1, 1002)).toEqual({ ok: false, retryAfterSeconds: 1 });
  });

  it("rounds the wait up to whole seconds", () => {
    const guard = createRateGuard(1, 60_000);
    expect(guard.tryAcquire(1, 0)).toEqual({ ok: true });
    expect(guard.tryAcquire(1, 1_500)).toEqual({ ok: false, retryAfterSeconds: 59 });
  });

  it("refuses a request larger than the limit", () => {
    const guard = createRateGuard(2, 60_000);
    expect(guard.tryAcquire(3, 0)).toEqual({ ok: false, retryAfterSeconds: 60 });
  });

  it("defaults to 40 requests per 60 seconds", () => {
    const guard = createRateGuard();
    expect(guard.tryAcquire(40, 0)).toEqual({ ok: true });
    expect(guard.tryAcquire(1, 59_999)).toMatchObject({ ok: false });
    expect(guard.tryAcquire(1, 60_001)).toEqual({ ok: true });
  });
});
