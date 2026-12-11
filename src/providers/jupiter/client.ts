import type { FetchLike } from "../types.ts";
import { classifyJupiterResponse, type JupiterQuoteResult } from "./classify.ts";

export const JUPITER_ORDER_URL = "https://api.jup.ag/swap/v2/order";

export type JupiterOrderRequest = {
  apiKey: string;
  fetchImpl: FetchLike;
  inputMint: string;
  outputMint: string;
  /** Integer base units as a decimal string. */
  amount: string;
  baseUrl?: string;
};

/** Requests one quote (no taker, so no transaction is built) and classifies the response. */
export async function fetchJupiterOrder(req: JupiterOrderRequest): Promise<JupiterQuoteResult> {
  if (!/^\d+$/.test(req.amount)) return { status: "NETWORK_ERROR", error: "invalid amount" };
  const params = new URLSearchParams({ inputMint: req.inputMint, outputMint: req.outputMint, amount: req.amount });
  const url = `${req.baseUrl ?? JUPITER_ORDER_URL}?${params.toString()}`;
  try {
    const res = await req.fetchImpl(url, { method: "GET", headers: { "x-api-key": req.apiKey } });
    const text = await res.text();
    return classifyJupiterResponse(res.status, text);
  } catch (error) {
    const message = error instanceof Error ? error.message : "fetch failed";
    return { status: "NETWORK_ERROR", error: message.slice(0, 200) };
  }
}
