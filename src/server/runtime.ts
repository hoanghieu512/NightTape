import { readFile } from "node:fs/promises";
import path from "node:path";
import { checkRequiredEnv } from "../lib/env/index.ts";
import { COINGECKO_BASE_URL } from "../providers/coingecko/client.ts";
import type { FetchLike } from "../providers/types.ts";
import { parseUniverse, type Universe } from "../tape/registry.ts";
import type { TapeSummary } from "../tape/summary.ts";
import { createCachingFetch } from "./cachingFetch.ts";
import { createExitCheckState, type ExitCheckDeps } from "./exitCheck.ts";

export const SUMMARY_RELATIVE_PATH = path.join("data", "summary", "tape-summary.json");
export const UNIVERSE_RELATIVE_PATH = path.join("src", "registry", "universe.json");

/** CoinGecko prices move slowly enough for a short cache; Finnhub quotes get a longer one. Jupiter quotes are never cached. */
const COINGECKO_TTL_MS = 30_000;
const FINNHUB_TTL_MS = 60_000;
const UPSTREAM_TIMEOUT_MS = 15_000;

export type Runtime = {
  now(): Date;
  /** "set" or "missing" per required variable name. Values are never exposed. */
  envStatus(): Record<string, "set" | "missing">;
  /** Null when the universe file is missing or invalid. */
  getUniverse(): Promise<Universe | null>;
  /** Null when the summary file is missing or invalid. */
  getSummary(): Promise<TapeSummary | null>;
  /** Null when the universe or one of the API keys is missing. */
  getExitDeps(): Promise<ExitCheckDeps | null>;
};

export type RuntimeOptions = {
  env?: Record<string, string | undefined>;
  rootDir?: string;
  /** Returns the file text, or null when the file cannot be read. */
  readText?: (file: string) => Promise<string | null>;
  fetchImpl?: FetchLike;
  now?: () => Date;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parses the summary file text; null when it does not have the summary shape. */
export function parseSummary(text: string): TapeSummary | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !isRecord(parsed.meta) || !isRecord(parsed.tokens)) return null;
  if (!Array.isArray(parsed.timeline) || !Array.isArray(parsed.phases) || !isRecord(parsed.headline)) return null;
  return parsed as unknown as TapeSummary;
}

async function readTextFile(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch {
    return null;
  }
}

/** Real fetch with a timeout, so a stuck upstream cannot hold a route open. */
const timeoutFetch: FetchLike = (url, init) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });

/**
 * Builds the providers from the environment and loads the universe and the summary file on first use.
 * Only a successful load is kept, so a summary written after the server started is picked up on a later request.
 */
export function createRuntime(options: RuntimeOptions = {}): Runtime {
  const env = options.env ?? process.env;
  const rootDir = options.rootDir ?? process.cwd();
  const readText = options.readText ?? readTextFile;
  const now = options.now ?? ((): Date => new Date());

  let universe: Universe | null = null;
  let summary: TapeSummary | null = null;
  let exitDeps: ExitCheckDeps | null = null;
  const state = createExitCheckState();

  const caching = createCachingFetch(options.fetchImpl ?? timeoutFetch, {
    ttlMsFor: (url) => {
      if (url.startsWith(COINGECKO_BASE_URL)) return COINGECKO_TTL_MS;
      if (url.includes("finnhub.io")) return FINNHUB_TTL_MS;
      return 0;
    },
  });

  const runtime: Runtime = {
    now,
    envStatus() {
      const { report } = checkRequiredEnv(env);
      const result: Record<string, "set" | "missing"> = {};
      for (const item of report) result[item.name] = item.status;
      return result;
    },
    async getUniverse() {
      if (universe !== null) return universe;
      const text = await readText(path.join(rootDir, UNIVERSE_RELATIVE_PATH));
      universe = text === null ? null : parseUniverse(text);
      return universe;
    },
    async getSummary() {
      if (summary !== null) return summary;
      const text = await readText(path.join(rootDir, SUMMARY_RELATIVE_PATH));
      summary = text === null ? null : parseSummary(text);
      return summary;
    },
    async getExitDeps() {
      if (exitDeps !== null) return exitDeps;
      const loaded = await runtime.getUniverse();
      if (loaded === null) return null;
      const coingecko = env.CG_API_KEY?.trim() ?? "";
      const jupiter = env.JUPITER_API_KEY?.trim() ?? "";
      const finnhub = env.FINNHUB_API_KEY?.trim() ?? "";
      if (coingecko === "" || jupiter === "" || finnhub === "") return null;
      exitDeps = {
        universe: loaded,
        keys: { coingecko, jupiter, finnhub },
        fetchImpl: caching.fetch,
        cachedAt: caching.cachedAt,
        state,
        now,
      };
      return exitDeps;
    },
  };
  return runtime;
}

let shared: Runtime | undefined;

/** The process-wide runtime used by the API routes. */
export function getRuntime(): Runtime {
  if (shared === undefined) shared = createRuntime();
  return shared;
}
