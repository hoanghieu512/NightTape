export type RouteChipKind = "rfq" | "aggregator" | "no-route" | "muted";

/**
 * Maps a quote to the label shown on a route chip.
 * RFQ is only `status === "OK"` and `swapType === "rfq"`.
 * Any other OK quote is AGGREGATOR. NO_ROUTE stays NO_ROUTE.
 * Every remaining status is shown as its own text.
 */
export function routeLabel(quote: { status: string; swapType: string | null }): string {
  if (quote.status === "OK" && quote.swapType === "rfq") return "RFQ";
  if (quote.status === "OK") return "AGGREGATOR";
  if (quote.status === "NO_ROUTE") return "NO_ROUTE";
  return quote.status;
}

/** Chip shape for an exact route label. Other status text uses the muted chip. */
export function routeChipKind(label: string): RouteChipKind {
  if (label === "RFQ") return "rfq";
  if (label === "AGGREGATOR") return "aggregator";
  if (label === "NO_ROUTE") return "no-route";
  return "muted";
}
