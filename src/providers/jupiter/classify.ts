export type JupiterOk = {
  status: "OK";
  router: string | null;
  swapType: string | null;
  routeLabels: string[];
  outAmount: string;
  inUsd: number | null;
  outUsd: number | null;
  priceImpactFraction: number | null;
  requestId: string | null;
};

export type JupiterClassification =
  | JupiterOk
  | { status: "NO_ROUTE"; httpStatus: number; error: string | null }
  | { status: "INVALID_MINT"; httpStatus: number; error: string | null }
  | { status: "RATE_LIMITED"; httpStatus: number; error: string | null }
  | { status: "HTTP_ERROR"; httpStatus: number; error: string };

/** Produced by the caller when fetch throws; there is no HTTP status. */
export type JupiterNetworkError = { status: "NETWORK_ERROR"; error: string };

export type JupiterQuoteResult = JupiterClassification | JupiterNetworkError;

const ERROR_TEXT_LIMIT = 200;

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function numberOrNull(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

/** Collects the unique `routePlan[].swapInfo.label` values in order. */
function routeLabelsOf(routePlan: unknown): string[] {
  if (!Array.isArray(routePlan)) return [];
  const labels: string[] = [];
  for (const step of routePlan as unknown[]) {
    if (typeof step !== "object" || step === null) continue;
    const swapInfo = (step as { swapInfo?: unknown }).swapInfo;
    if (typeof swapInfo !== "object" || swapInfo === null) continue;
    const label = (swapInfo as { label?: unknown }).label;
    if (typeof label === "string" && label !== "" && !labels.includes(label)) labels.push(label);
  }
  return labels;
}

/** Classifies a Jupiter `/swap/v2/order` response from its HTTP status and body text. */
export function classifyJupiterResponse(status: number, bodyText: string): JupiterClassification {
  if (status === 429) return { status: "RATE_LIMITED", httpStatus: status, error: null };

  const parsed = parseJson(bodyText);
  const obj = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  const errorText = typeof obj.error === "string" ? obj.error : null;
  const lowered = (errorText ?? "").toLowerCase();

  if (status === 200) {
    if (parsed === undefined) {
      return { status: "HTTP_ERROR", httpStatus: status, error: "response body is not valid JSON" };
    }
    const outAmount = obj.outAmount;
    if (typeof outAmount !== "string" || !/^\d+$/.test(outAmount)) {
      return { status: "NO_ROUTE", httpStatus: status, error: errorText };
    }
    const pct = numberOrNull(obj.priceImpactPct);
    const percent = numberOrNull(obj.priceImpact);
    return {
      status: "OK",
      router: stringOrNull(obj.router),
      swapType: stringOrNull(obj.swapType),
      routeLabels: routeLabelsOf(obj.routePlan),
      outAmount,
      inUsd: numberOrNull(obj.inUsdValue),
      outUsd: numberOrNull(obj.outUsdValue),
      priceImpactFraction: pct !== null ? pct : percent !== null ? percent / 100 : null,
      requestId: stringOrNull(obj.requestId),
    };
  }

  if (lowered.includes("not a valid token mint")) {
    return { status: "INVALID_MINT", httpStatus: status, error: errorText };
  }
  if (status === 400 && lowered.includes("failed to get quotes")) {
    return { status: "NO_ROUTE", httpStatus: status, error: errorText };
  }
  const shown = errorText ?? bodyText;
  return { status: "HTTP_ERROR", httpStatus: status, error: shown.slice(0, ERROR_TEXT_LIMIT) };
}
