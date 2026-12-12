import { getMarketSession } from "../core/session/marketSession.ts";
import { checkExit, UnknownMintError } from "./exitCheck.ts";
import type { Runtime } from "./runtime.ts";

/** Solana addresses are base58 text of 32 to 44 characters. */
export const BASE58_MINT_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
}

function summaryMissing(): Response {
  return json(
    {
      error: "SUMMARY_UNAVAILABLE",
      message: "The tape summary file is missing or invalid. Run scripts/summarize-tape.ts to create it.",
    },
    503,
  );
}

function universeMissing(): Response {
  return json(
    {
      error: "UNIVERSE_UNAVAILABLE",
      message: "The universe file is missing or invalid. Run scripts/build-registry.ts to create it.",
    },
    503,
  );
}

/** GET /api/health */
export async function healthHandler(runtime: Runtime): Promise<Response> {
  const env = runtime.envStatus();
  const universe = await runtime.getUniverse();
  const summary = await runtime.getSummary();
  const allSet = Object.values(env).every((status) => status === "set");
  return json({
    ok: allSet && universe !== null,
    env,
    universe: { tokens: universe === null ? 0 : universe.entries.length },
    summary: { present: summary !== null, lastTs: summary === null ? null : (summary.meta.lastTs ?? null) },
  });
}

/** GET /api/market-session */
export function marketSessionHandler(runtime: Runtime): Response {
  return json(getMarketSession(runtime.now()));
}

/** GET /api/universe */
export async function universeHandler(runtime: Runtime): Promise<Response> {
  const universe = await runtime.getUniverse();
  if (universe === null) return universeMissing();
  const tokens = universe.entries.map((entry) => {
    const issuer = (entry as { issuer?: unknown }).issuer;
    return {
      mint: entry.mint,
      tokenSymbol: entry.tokenSymbol,
      underlyingSymbol: entry.underlyingSymbol,
      coinId: entry.coinId,
      decimals: entry.decimals,
      issuer: typeof issuer === "string" && issuer !== "" ? issuer : null,
    };
  });
  return json({ generatedAt: universe.generatedAt, tokens });
}

/** GET /api/tape/summary, optionally with ?mint= for one token block. */
export async function summaryHandler(request: Request, runtime: Runtime): Promise<Response> {
  const summary = await runtime.getSummary();
  if (summary === null) return summaryMissing();
  const mint = new URL(request.url).searchParams.get("mint");
  if (mint === null) return json(summary);
  const block = Object.hasOwn(summary.tokens, mint) ? summary.tokens[mint] : undefined;
  if (block === undefined) {
    return json({ error: "UNKNOWN_MINT", message: "No summary for this mint." }, 404);
  }
  return json(block);
}

/** GET /api/exit?mint=<mint> */
export async function exitHandler(request: Request, runtime: Runtime): Promise<Response> {
  const mint = new URL(request.url).searchParams.get("mint");
  if (mint === null || !BASE58_MINT_PATTERN.test(mint)) {
    return json({ error: "INVALID_MINT", message: "mint must be a base58 address of 32 to 44 characters." }, 400);
  }

  const universe = await runtime.getUniverse();
  if (universe === null) return universeMissing();
  if (!universe.entries.some((entry) => entry.mint === mint)) {
    return json({ error: "UNKNOWN_MINT", message: "This mint is not in the universe." }, 404);
  }

  const deps = await runtime.getExitDeps();
  if (deps === null) {
    const missing = Object.entries(runtime.envStatus())
      .filter(([, status]) => status === "missing")
      .map(([name]) => name);
    return json({ error: "NOT_CONFIGURED", message: "Missing environment variables.", missing }, 503);
  }

  try {
    const result = await checkExit(mint, deps);
    if (result.status === "RATE_LIMITED_LOCAL") {
      return json(
        { error: "RATE_LIMITED_LOCAL", retryAfterSeconds: result.retryAfterSeconds, telemetry: result.telemetry },
        429,
        { "retry-after": String(result.retryAfterSeconds) },
      );
    }
    return json(result);
  } catch (error) {
    if (error instanceof UnknownMintError) {
      return json({ error: "UNKNOWN_MINT", message: "This mint is not in the universe." }, 404);
    }
    return json({ error: "EXIT_CHECK_FAILED", message: "The exit check failed." }, 500);
  }
}
