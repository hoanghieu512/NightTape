import { describe, expect, it } from "vitest";
import invalidMint from "../../__fixtures__/jup-sell-invalid-mint.json";
import sell from "../../__fixtures__/jup-sell-xstock-5k.json";
import tinyDust from "../../__fixtures__/jup-sell-xstock-tiny-dust.json";
import type { FetchLike } from "../../types";
import { classifyJupiterResponse } from "../classify";
import { fetchJupiterOrder } from "../client";

describe("classifyJupiterResponse", () => {
  it("classifies a real sell quote as OK", () => {
    const result = classifyJupiterResponse(sell.meta.status, sell.body);
    expect(result.status).toBe("OK");
    if (result.status !== "OK") return;
    expect(result.router).toBe("jupiterz");
    expect(result.swapType).toBe("rfq");
    expect(result.routeLabels).toEqual(["JupiterZ"]);
    expect(result.outAmount).toBe("5026939041");
    expect(result.inUsd).toBeCloseTo(5026.0673, 3);
    expect(result.outUsd).toBeCloseTo(5025.7486, 3);
    expect(result.priceImpactFraction).toBeCloseTo(-0.0000634079, 9);
    expect(result.requestId).toBe("01a26586-943f-750a-979b-d5914479c08a");
  });

  it("falls back to priceImpact divided by 100 when priceImpactPct is absent", () => {
    const body = JSON.stringify({ outAmount: "10", priceImpact: -0.5, routePlan: [] });
    const result = classifyJupiterResponse(200, body);
    expect(result.status === "OK" && result.priceImpactFraction).toBeCloseTo(-0.005, 12);
  });

  it("dedupes route labels", () => {
    const body = JSON.stringify({
      outAmount: "10",
      routePlan: [{ swapInfo: { label: "A" } }, { swapInfo: { label: "B" } }, { swapInfo: { label: "A" } }],
    });
    const result = classifyJupiterResponse(200, body);
    expect(result.status === "OK" && result.routeLabels).toEqual(["A", "B"]);
  });

  it("classifies the real 400 as NO_ROUTE", () => {
    expect(classifyJupiterResponse(tinyDust.meta.status, tinyDust.body).status).toBe("NO_ROUTE");
  });

  it("classifies a 200 without outAmount as NO_ROUTE", () => {
    expect(classifyJupiterResponse(200, "{}").status).toBe("NO_ROUTE");
  });

  it("classifies the real invalid mint 400 as INVALID_MINT", () => {
    expect(classifyJupiterResponse(invalidMint.meta.status, invalidMint.body).status).toBe("INVALID_MINT");
  });

  it("classifies HTTP 429 as RATE_LIMITED", () => {
    expect(classifyJupiterResponse(429, "").status).toBe("RATE_LIMITED");
  });

  it("classifies other failures as HTTP_ERROR and cuts the text to 200 characters", () => {
    const long = "x".repeat(500);
    const result = classifyJupiterResponse(500, JSON.stringify({ error: long }));
    expect(result.status).toBe("HTTP_ERROR");
    if (result.status !== "HTTP_ERROR") return;
    expect(result.httpStatus).toBe(500);
    expect(result.error.length).toBe(200);
  });

  it("treats an unrelated 400 as HTTP_ERROR", () => {
    expect(classifyJupiterResponse(400, "{\"error\":\"other\"}").status).toBe("HTTP_ERROR");
  });
});

describe("fetchJupiterOrder", () => {
  it("sends the key in a header, builds the URL without taker and classifies", async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    const fetchImpl: FetchLike = async (url, init) => {
      calls.push({ url, headers: init?.headers ?? {} });
      return { status: 200, text: async () => sell.body };
    };
    const result = await fetchJupiterOrder({
      apiKey: "placeholder-value",
      fetchImpl,
      inputMint: "InMint",
      outputMint: "OutMint",
      amount: "123",
    });
    expect(result.status).toBe("OK");
    expect(calls[0]?.url).toBe("https://api.jup.ag/swap/v2/order?inputMint=InMint&outputMint=OutMint&amount=123");
    expect(calls[0]?.headers["x-api-key"]).toBe("placeholder-value");
  });

  it("returns NETWORK_ERROR when fetch throws", async () => {
    const fetchImpl: FetchLike = async () => {
      throw new Error("offline");
    };
    const result = await fetchJupiterOrder({ apiKey: "k", fetchImpl, inputMint: "A", outputMint: "B", amount: "1" });
    expect(result).toEqual({ status: "NETWORK_ERROR", error: "offline" });
  });

  it("rejects a non-integer amount without calling fetch", async () => {
    let called = false;
    const fetchImpl: FetchLike = async () => {
      called = true;
      return { status: 200, text: async () => "" };
    };
    const result = await fetchJupiterOrder({ apiKey: "k", fetchImpl, inputMint: "A", outputMint: "B", amount: "1.5" });
    expect(result.status).toBe("NETWORK_ERROR");
    expect(called).toBe(false);
  });
});
