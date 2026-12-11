import { describe, expect, it } from "vitest";
import xstock from "../../__fixtures__/cg-coin-nvidia-xstock.json";
import prices from "../../__fixtures__/cg-onchain-simple-price-nvda3.json";
import markets from "../../__fixtures__/cg-rwas-markets-stock.json";
import type { FetchLike } from "../../types";
import { fetchCoinSolanaListing, fetchOnchainSimplePrices, fetchRwaMarkets } from "../client";

const PLACEHOLDER_KEY = "placeholder-value";

function recorder(status: number, body: string): { fetchImpl: FetchLike; calls: { url: string; headers: Record<string, string> }[] } {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({ url, headers: init?.headers ?? {} });
    return { status, text: async () => body };
  };
  return { fetchImpl, calls };
}

describe("coingecko client", () => {
  it("sends the key in the header and never in the URL", async () => {
    const { fetchImpl, calls } = recorder(200, markets.body);
    const result = await fetchRwaMarkets({ apiKey: PLACEHOLDER_KEY, fetchImpl });
    expect(result.ok).toBe(true);
    expect(calls[0]?.url).toBe("https://pro-api.coingecko.com/api/v3/rwas/markets?asset_type=stock&per_page=250");
    expect(calls[0]?.headers["x-cg-pro-api-key"]).toBe(PLACEHOLDER_KEY);
    expect(calls[0]?.url).not.toContain(PLACEHOLDER_KEY);
  });

  it("maps a coin response", async () => {
    const { fetchImpl, calls } = recorder(200, xstock.body);
    const result = await fetchCoinSolanaListing({ apiKey: PLACEHOLDER_KEY, fetchImpl }, "nvidia-xstock");
    expect(result.ok && result.data?.decimals).toBe(8);
    expect(calls[0]?.url).toContain("/coins/nvidia-xstock?");
  });

  it("reports failures without URL or key", async () => {
    const { fetchImpl } = recorder(429, "slow down");
    const result = await fetchRwaMarkets({ apiKey: PLACEHOLDER_KEY, fetchImpl });
    expect(result).toEqual({ ok: false, reason: "rate_limited", httpStatus: 429, message: "/rwas/markets: HTTP 429" });
  });

  it("reports a thrown fetch as a network error", async () => {
    const fetchImpl: FetchLike = async () => {
      throw new Error("boom");
    };
    const result = await fetchRwaMarkets({ apiKey: PLACEHOLDER_KEY, fetchImpl });
    expect(result.ok).toBe(false);
  });

  it("requests prices in batches of at most 30 mints", async () => {
    const { fetchImpl, calls } = recorder(200, prices.body);
    const mints = Array.from({ length: 61 }, (_, i) => `Mint${i}`);
    let waits = 0;
    const outcome = await fetchOnchainSimplePrices({ apiKey: PLACEHOLDER_KEY, fetchImpl }, mints, async () => {
      waits += 1;
    });
    expect(calls.length).toBe(3);
    expect(waits).toBe(2);
    const first = calls[0]?.url ?? "";
    expect(first).toContain("/onchain/simple/networks/solana/token_price/Mint0,Mint1,");
    expect(first).toContain("include_total_reserve_in_usd=true&include_24hr_vol=true&include_market_cap=true");
    const listed = (first.split("token_price/")[1] ?? "").split("?")[0]?.split(",") ?? [];
    expect(listed.length).toBe(30);
    expect(outcome.errors).toEqual([]);
    expect(Object.keys(outcome.prices).length).toBe(3);
  });

  it("keeps going when one batch fails", async () => {
    let n = 0;
    const fetchImpl: FetchLike = async () => {
      n += 1;
      return n === 1 ? { status: 500, text: async () => "x" } : { status: 200, text: async () => prices.body };
    };
    const mints = Array.from({ length: 31 }, (_, i) => `Mint${i}`);
    const outcome = await fetchOnchainSimplePrices({ apiKey: PLACEHOLDER_KEY, fetchImpl }, mints);
    expect(outcome.errors.length).toBe(1);
    expect(Object.keys(outcome.prices).length).toBe(3);
  });
});
