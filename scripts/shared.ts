import type { FetchLike } from "../src/providers/types.ts";

const REQUEST_TIMEOUT_MS = 20_000;

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Real network fetch with a timeout, shaped as the `FetchLike` the providers expect. */
export const realFetch: FetchLike = (url, init) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

/** Returns a function that resolves only when at least `minGapMs` passed since its previous resolution. */
export function createPacer(minGapMs: number): () => Promise<void> {
  let last = 0;
  return async () => {
    const wait = last + minGapMs - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
  };
}
