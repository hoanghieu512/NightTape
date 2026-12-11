import { describe, expect, it } from "vitest";
import backpack from "../../__fixtures__/cg-coin-nvidia-backpack-securities.json";
import bstocks from "../../__fixtures__/cg-coin-nvidia-bstocks.json";
import ondo from "../../__fixtures__/cg-coin-nvidia-ondo-tokenized-stock.json";
import xstock from "../../__fixtures__/cg-coin-nvidia-xstock.json";
import prices from "../../__fixtures__/cg-onchain-simple-price-nvda3.json";
import markets from "../../__fixtures__/cg-rwas-markets-stock.json";
import tickers from "../../__fixtures__/cg-rwas-nvidia-tickers.json";
import {
  batchMints,
  mapCoinSolanaListing,
  mapOnchainSimplePrices,
  mapRwaMarkets,
  mapRwaTickerCoinIds,
} from "../mappers";

const XSTOCK_MINT = "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh";
const BACKPACK_MINT = "NVDAVuiB7hwd3m5Wa1JuHNovPaPG6BH1QNztbKFxNjv";
const ONDO_MINT = "gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo";

describe("mapRwaMarkets", () => {
  it("maps the recorded stock list", () => {
    const result = mapRwaMarkets(markets.body);
    expect(result.length).toBe(4);
    expect(result[0]).toEqual({
      rwaId: "nvidia",
      symbol: "NVDA",
      name: "Nvidia",
      assetType: "stock",
      tokenizedMarketCapUsd: 424752836,
    });
    expect(result.map((r) => r.rwaId)).toEqual(["nvidia", "circle-internet-group", "spacex", "hims-hers-health"]);
    expect(result[3]?.name).toBe("Hims & Hers Health");
  });

  it("keeps stocks only and nulls a missing market cap", () => {
    const body = JSON.stringify([
      { id: "a", symbol: "aa", name: "A", asset_type: "stock" },
      { id: "b", symbol: "bb", name: "B", asset_type: "commodity", tokenized_market_data: { market_cap: 5 } },
      { id: "c", symbol: "cc", name: "C", asset_type: "stock", tokenized_market_data: { market_cap: "x" } },
    ]);
    expect(mapRwaMarkets(body)).toEqual([
      { rwaId: "a", symbol: "AA", name: "A", assetType: "stock", tokenizedMarketCapUsd: null },
      { rwaId: "c", symbol: "CC", name: "C", assetType: "stock", tokenizedMarketCapUsd: null },
    ]);
  });

  it("returns an empty list for invalid bodies", () => {
    expect(mapRwaMarkets("not json")).toEqual([]);
    expect(mapRwaMarkets("{}")).toEqual([]);
  });
});

describe("mapRwaTickerCoinIds", () => {
  it("returns unique coin ids in first-seen order", () => {
    expect(mapRwaTickerCoinIds(tickers.body)).toEqual([
      "nvidia-bstocks",
      "nvidia-coinbase-tokenized-stock",
      "nvidia-xstock",
    ]);
  });

  it("returns an empty list for invalid bodies", () => {
    expect(mapRwaTickerCoinIds("nope")).toEqual([]);
    expect(mapRwaTickerCoinIds("{\"tickers\":5}")).toEqual([]);
  });
});

describe("mapCoinSolanaListing", () => {
  it("maps a Solana listing with 8 decimals", () => {
    expect(mapCoinSolanaListing(xstock.body)).toEqual({
      coinId: "nvidia-xstock",
      tokenName: "NVIDIA xStock",
      tokenSymbol: "NVDAX",
      mint: XSTOCK_MINT,
      decimals: 8,
    });
  });

  it("maps a Solana listing with 6 decimals", () => {
    expect(mapCoinSolanaListing(backpack.body)).toEqual({
      coinId: "nvidia-backpack-securities",
      tokenName: "Nvidia (Backpack Securities)",
      tokenSymbol: "NVDA",
      mint: BACKPACK_MINT,
      decimals: 6,
    });
  });

  it("maps a Solana listing with 9 decimals", () => {
    const listing = mapCoinSolanaListing(ondo.body);
    expect(listing?.mint).toBe(ONDO_MINT);
    expect(listing?.decimals).toBe(9);
    expect(listing?.tokenSymbol).toBe("NVDAON");
  });

  it("returns null when the coin has no Solana entry", () => {
    expect(mapCoinSolanaListing(bstocks.body)).toBeNull();
  });

  it("returns null for invalid bodies", () => {
    expect(mapCoinSolanaListing("nope")).toBeNull();
  });
});

describe("mapOnchainSimplePrices", () => {
  it("maps price, reserve, volume and market cap per mint", () => {
    const result = mapOnchainSimplePrices(prices.body);
    expect(Object.keys(result).sort()).toEqual([BACKPACK_MINT, XSTOCK_MINT, ONDO_MINT].sort());
    const x = result[XSTOCK_MINT];
    expect(x?.priceUsd).toBeCloseTo(126.9021154, 6);
    expect(x?.reserveUsd).toBeCloseTo(3831487.5035937, 4);
    expect(x?.volume24hUsd).toBeCloseTo(8638047.84127013, 6);
    expect(x?.marketCapUsd).toBeCloseTo(126196035.29928999, 4);
    expect(result[ONDO_MINT]?.reserveUsd).toBeCloseTo(1628.8987217, 6);
    expect(result[ONDO_MINT]?.volume24hUsd).toBeCloseTo(10.5118262329, 8);
  });

  it("turns bad strings, empty strings, null and a zero reserve into null", () => {
    const body = JSON.stringify({
      data: {
        attributes: {
          token_prices: { A: "abc", B: "", C: null, D: "1.5" },
          total_reserve_in_usd: { A: "0", B: "12", C: "Infinity", D: "0.0" },
          h24_volume_usd: { A: "0", B: null, C: "7", D: "NaN" },
          market_cap_usd: { D: "9" },
        },
      },
    });
    const result = mapOnchainSimplePrices(body);
    expect(result.A).toEqual({ priceUsd: null, reserveUsd: null, volume24hUsd: 0, marketCapUsd: null });
    expect(result.B).toEqual({ priceUsd: null, reserveUsd: 12, volume24hUsd: null, marketCapUsd: null });
    expect(result.C).toEqual({ priceUsd: null, reserveUsd: null, volume24hUsd: 7, marketCapUsd: null });
    expect(result.D).toEqual({ priceUsd: 1.5, reserveUsd: null, volume24hUsd: null, marketCapUsd: 9 });
  });

  it("returns an empty map for invalid bodies", () => {
    expect(mapOnchainSimplePrices("nope")).toEqual({});
    expect(mapOnchainSimplePrices("{}")).toEqual({});
  });
});

describe("batchMints", () => {
  it("groups at most 30 mints and drops duplicates", () => {
    const mints = Array.from({ length: 65 }, (_, i) => `M${i}`);
    const groups = batchMints([...mints, "M0"], 30);
    expect(groups.map((g) => g.length)).toEqual([30, 30, 5]);
    expect(groups[0]?.[0]).toBe("M0");
  });

  it("returns no groups for no mints", () => {
    expect(batchMints([])).toEqual([]);
  });
});
