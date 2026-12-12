import type { ReactNode } from "react";

export type ChipKind = "rfq" | "aggregator" | "no-route" | "flag" | "muted";

/** Status chip: the label is the signal, the shape and colour repeat it. */
export function StatusChip({ kind, children }: { kind: ChipKind; children: ReactNode }) {
  return <span className={`chip chip-${kind}`}>{children}</span>;
}
