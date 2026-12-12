import { describe, expect, it } from "vitest";
import finnhubNvda from "../../providers/__fixtures__/finnhub-nvda.json";
import jupSell from "../../providers/__fixtures__/jup-sell-xstock-5k.json";
import type { FetchLike } from "../../providers/types.ts";
import { loadSampleText, sampleUniverse } from "../../tape/__tests__/sampleLines.ts";
import { summarizeTape } from "../../tape/summary.ts";
import { exitHandler, healthHandler, marketSessionHandler, summaryHandler, universeHandler } from "../api.ts";
import { createRuntime, parseSummary, type Runtime } from "../runtime.ts";

// Fake values that only exist in these tests.
const ENV = { CG_API_KEY: "fake-cg-credential-for-tests", JUPITER_API_KEY: "fake-jup-credential-for-tests", FINNHUB_API_KEY: "fake-fh-credential-for-tests" };

const universe = sampleUniverse();
const AAPLX = "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp";
const summary = summarizeTape(loadSampleText(), universe);
const NOW = new Date("2026-12-14T15:00:00.000Z");

function fakeFetch(): { fetch: FetchLike; jupiterCalls(): number } {
  let jupiter = 0;
  const fetch: FetchLike = async (url) => {
    let body: string;
    let status = 200;
    if (url.includes("coingecko.com")) {
      const mint = new URL(url).pathname.split("/").pop() as string;
      body = JSON.stringify({ data: { attributes: { token_prices: { [mint]: "100" } } } });
    } else if (url.includes("finnhub.io")) {
      body = finnhubNvda.body;
    } else {
      jupiter += 1;
      body = jupSell.body;
      status = jupSell.meta.status;
    }
    return { status, text: async () => body };
  };
  return { fetch, jupiterCalls: () => jupiter };
}

type RuntimeSetup = { env?: Record<string, string>; withSummary?: boolean; withUniverse?: boolean; universeText?: string };

function makeRuntime(setup: RuntimeSetup = {}): { runtime: Runtime; fake: ReturnType<typeof fakeFetch> } {
  const fake = fakeFetch();
  const runtime = createRuntime({
    env: setup.env ?? ENV,
    rootDir: "root",
    now: () => NOW,
    fetchImpl: fake.fetch,
    readText: async (file) => {
      if (file.endsWith("universe.json")) {
        return setup.withUniverse === false ? null : (setup.universeText ?? JSON.stringify(universe));
      }
      if (file.endsWith("tape-summary.json")) return setup.withSummary === false ? null : JSON.stringify(summary);
      return null;
    },
  });
  return { runtime, fake };
}

function get(path: string): Request {
  return new Request(`http://localhost${path}`);
}

describe("GET /api/health", () => {
  it("reports env status, universe size and summary presence", async () => {
    const res = await healthHandler(makeRuntime().runtime);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      env: { CG_API_KEY: "set", JUPITER_API_KEY: "set", FINNHUB_API_KEY: "set" },
      universe: { tokens: universe.entries.length },
      summary: { present: true, lastTs: summary.meta.lastTs },
    });
  });

  it("answers 200 with ok false when a key, the universe or the summary is missing", async () => {
    const { runtime } = makeRuntime({ env: { CG_API_KEY: "x", JUPITER_API_KEY: " " }, withSummary: false, withUniverse: false });
    const res = await healthHandler(runtime);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      ok: false,
      env: { CG_API_KEY: "set", JUPITER_API_KEY: "missing", FINNHUB_API_KEY: "missing" },
      universe: { tokens: 0 },
      summary: { present: false, lastTs: null },
    });
  });

  it("never returns a key value", async () => {
    const text = await (await healthHandler(makeRuntime().runtime)).text();
    for (const value of Object.values(ENV)) expect(text).not.toContain(value);
  });
});

describe("GET /api/market-session", () => {
  it("returns the session for the current time", async () => {
    const res = marketSessionHandler(makeRuntime().runtime);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ phase: "REGULAR", nyDate: "2026-12-14", referencePolicy: "LIVE_TRADFI" });
  });
});

describe("GET /api/universe", () => {
  it("lists the tokens", async () => {
    const res = await universeHandler(makeRuntime().runtime);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { tokens: { mint: string; issuer: string | null; decimals: number; coinId: string }[] };
    expect(body.tokens).toHaveLength(universe.entries.length);
    expect(body.tokens[0]).toEqual({
      mint: AAPLX,
      tokenSymbol: "AAPLX",
      underlyingSymbol: "AAPL",
      coinId: "apple-xstock",
      decimals: 8,
      issuer: null,
    });
    expect(body.tokens.find((t) => t.issuer === "Ondo")).toBeDefined();
  });

  it("answers 503 when the universe file is missing", async () => {
    const res = await universeHandler(makeRuntime({ withUniverse: false }).runtime);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: "UNIVERSE_UNAVAILABLE" });
  });

  it("answers 503 when the universe file is not valid", async () => {
    const res = await universeHandler(makeRuntime({ universeText: "{}" }).runtime);
    expect(res.status).toBe(503);
  });
});

describe("GET /api/tape/summary", () => {
  it("returns the whole summary", async () => {
    const res = await summaryHandler(get("/api/tape/summary"), makeRuntime().runtime);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(JSON.parse(JSON.stringify(summary)));
  });

  it("returns one token block for ?mint=", async () => {
    const res = await summaryHandler(get(`/api/tape/summary?mint=${AAPLX}`), makeRuntime().runtime);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(JSON.parse(JSON.stringify(summary.tokens[AAPLX])));
  });

  it("answers 404 for a mint that is not in the summary", async () => {
    const res = await summaryHandler(get("/api/tape/summary?mint=unknown"), makeRuntime().runtime);
    expect(res.status).toBe(404);
    const inherited = await summaryHandler(get("/api/tape/summary?mint=constructor"), makeRuntime().runtime);
    expect(inherited.status).toBe(404);
  });

  it("answers 503 with a clear message when the summary file is missing", async () => {
    const res = await summaryHandler(get("/api/tape/summary"), makeRuntime({ withSummary: false }).runtime);
    expect(res.status).toBe(503);
    const body = (await res.json()) as { error: string; message: string };
    expect(body.error).toBe("SUMMARY_UNAVAILABLE");
    expect(body.message).toContain("summarize-tape");
    const one = await summaryHandler(get(`/api/tape/summary?mint=${AAPLX}`), makeRuntime({ withSummary: false }).runtime);
    expect(one.status).toBe(503);
  });

  it("parseSummary rejects text that is not a summary", () => {
    expect(parseSummary("not json")).toBeNull();
    expect(parseSummary("{}")).toBeNull();
    expect(parseSummary(JSON.stringify(summary))).not.toBeNull();
  });
});

describe("GET /api/exit", () => {
  it("answers 200 with the exit check for a known mint", async () => {
    const { runtime, fake } = makeRuntime();
    const res = await exitHandler(get(`/api/exit?mint=${AAPLX}`), runtime);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { status: string; quotes: unknown[]; telemetry: unknown[] };
    expect(body.status).toBe("OK");
    expect(body.quotes).toHaveLength(3);
    expect(body.telemetry).toHaveLength(5);
    expect(fake.jupiterCalls()).toBe(3);
    const text = JSON.stringify(body);
    for (const value of Object.values(ENV)) expect(text).not.toContain(value);
  });

  it("answers 400 for a missing or malformed mint", async () => {
    const { runtime, fake } = makeRuntime();
    const bad = [
      "/api/exit",
      "/api/exit?mint=",
      "/api/exit?mint=short",
      `/api/exit?mint=${"1".repeat(31)}`,
      `/api/exit?mint=${"1".repeat(45)}`,
      `/api/exit?mint=${"1".repeat(31)}0`,
      `/api/exit?mint=${"1".repeat(31)}O`,
      `/api/exit?mint=${"1".repeat(31)}l`,
      `/api/exit?mint=${AAPLX}%20`,
    ];
    for (const path of bad) {
      const res = await exitHandler(get(path), runtime);
      expect(res.status, path).toBe(400);
      expect(await res.json()).toMatchObject({ error: "INVALID_MINT" });
    }
    expect(fake.jupiterCalls()).toBe(0);
  });

  it("answers 404 for a valid mint that is not in the universe", async () => {
    const { runtime, fake } = makeRuntime();
    const res = await exitHandler(get(`/api/exit?mint=${"1".repeat(32)}`), runtime);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: "UNKNOWN_MINT" });
    expect(fake.jupiterCalls()).toBe(0);
  });

  it("answers 503 when the universe is missing", async () => {
    const res = await exitHandler(get(`/api/exit?mint=${AAPLX}`), makeRuntime({ withUniverse: false }).runtime);
    expect(res.status).toBe(503);
  });

  it("answers 503 and names the missing variables when a key is missing", async () => {
    const { runtime, fake } = makeRuntime({ env: { CG_API_KEY: ENV.CG_API_KEY } });
    const res = await exitHandler(get(`/api/exit?mint=${AAPLX}`), runtime);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: "NOT_CONFIGURED", missing: ["JUPITER_API_KEY", "FINNHUB_API_KEY"] });
    expect(fake.jupiterCalls()).toBe(0);
  });

  it("answers 429 with retryAfterSeconds once the local Jupiter budget is used up", async () => {
    // 15 tokens with valid base58 mints; the fake CoinGecko answers a price for each, so a check costs 3 requests.
    const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const entries = Array.from({ length: 15 }, (_, i) => ({
      ...sampleUniverse().entries[0],
      mint: `${"1".repeat(32)}${(letters[i] as string).repeat(4)}`,
    }));
    const { runtime, fake } = makeRuntime({ universeText: JSON.stringify({ ...universe, entries }) });

    let limited: Response | undefined;
    let served = 0;
    for (const entry of entries) {
      const res = await exitHandler(get(`/api/exit?mint=${entry.mint}`), runtime);
      if (res.status === 429) {
        limited = res;
        break;
      }
      expect(res.status).toBe(200);
      served += 1;
    }
    expect(served).toBe(13);
    expect(limited?.status).toBe(429);
    const body = (await limited?.json()) as { error: string; retryAfterSeconds: number };
    expect(body.error).toBe("RATE_LIMITED_LOCAL");
    expect(body.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(body.retryAfterSeconds).toBeLessThanOrEqual(60);
    expect(limited?.headers.get("retry-after")).toBe(String(body.retryAfterSeconds));
    expect(fake.jupiterCalls()).toBe(39);
  });
});
