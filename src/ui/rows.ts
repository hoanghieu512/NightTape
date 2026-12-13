import type { SizeStats, TokenSummary } from "../tape/summary.ts";
import { formatShareTick } from "./format.ts";
import { exitCostNote } from "./exitView.ts";
import { HEADLINE_SIZE_KEY, NIGHT_PHASES, TABLE_PHASES, TOP_ROW_COUNT, type TablePhase } from "./phases.ts";
import { STORY_COST_LIMIT, STORY_MIN_RFQ_SHARE, exitCostView, isUsableExitCost } from "./story.ts";

export type SessionCellView = {
  /** Percent text, "no usable quote", "NO_ROUTE", or "-". */
  costLabel: string;
  /** True when ok is 0 and noRoute is greater than 0. */
  noRoute: boolean;
  /** True when the median is beyond `STORY_COST_LIMIT`. `costLabel` is then "no usable quote". */
  unusable: boolean;
  /** Real median for a tooltip when `unusable`, otherwise null. */
  costTitle: string | null;
  /** Visually hidden text after `costLabel` with the real median, such as " (median 61.70%)", when `unusable`, otherwise null. */
  costHiddenText: string | null;
  /** `RFQ rfq/ok` when there is at least one OK quote. */
  rfqLabel: string | null;
  rfqCount: number;
  /** Number of OK quotes in the cell, the denominator of the RFQ label. */
  okCount: number;
};

export type TokenTableRow = {
  mint: string;
  tokenSymbol: string;
  underlyingSymbol: string;
  issuer: string;
  flags: string[];
  cells: Record<TablePhase, SessionCellView>;
};

function countOf(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function medianOf(stats: Partial<SizeStats> | undefined): number | null {
  const value = stats?.medianExitCost;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

const EMPTY_COST = { unusable: false, costTitle: null, costHiddenText: null } as const;

/** One phase cell for the $25,000 sell. */
export function sessionCellView(stats: Partial<SizeStats> | undefined): SessionCellView {
  if (stats === undefined) {
    return { costLabel: "-", noRoute: false, ...EMPTY_COST, rfqLabel: null, rfqCount: 0, okCount: 0 };
  }
  const ok = countOf(stats.ok);
  const rfq = countOf(stats.rfq);
  const noRoute = countOf(stats.noRoute);
  if (ok === 0 && noRoute > 0) {
    return { costLabel: "NO_ROUTE", noRoute: true, ...EMPTY_COST, rfqLabel: null, rfqCount: 0, okCount: 0 };
  }
  if (ok <= 0) {
    return { costLabel: "-", noRoute: false, ...EMPTY_COST, rfqLabel: null, rfqCount: 0, okCount: 0 };
  }
  const cost = exitCostView(medianOf(stats));
  return {
    costLabel: cost.text,
    noRoute: false,
    unusable: cost.unusable,
    costTitle: cost.title,
    costHiddenText: cost.hiddenText,
    rfqLabel: `RFQ ${rfq}/${ok}`,
    rfqCount: rfq,
    okCount: ok,
  };
}

/** RFQ colour only when at least `STORY_MIN_RFQ_SHARE` of the OK quotes are RFQ, as in the story panels. */
export function shareChipKind(rfqCount: number, okCount: number): "rfq" | "muted" {
  return okCount > 0 && rfqCount / okCount >= STORY_MIN_RFQ_SHARE ? "rfq" : "muted";
}

function phaseMedian(token: TokenSummary, phase: string): number | null {
  return medianOf(token.phases[phase]?.[HEADLINE_SIZE_KEY]);
}

/**
 * Worst night median minus the REGULAR median, for the $25,000 sell.
 * Null when REGULAR or every night phase lacks a median, or when the REGULAR median is beyond
 * `STORY_COST_LIMIT` (no usable regular-hours quote to compare with). Night medians beyond the
 * limit still count. Zero is a real gap.
 */
export function nightExitGap(token: TokenSummary): number | null {
  const regular = phaseMedian(token, "REGULAR");
  if (regular === null || !isUsableExitCost(regular)) return null;
  let worst: number | null = null;
  for (const phase of NIGHT_PHASES) {
    const cost = phaseMedian(token, phase);
    if (cost === null) continue;
    if (worst === null || cost > worst) worst = cost;
  }
  if (worst === null) return null;
  return worst - regular;
}

/** Largest night gap first. Tokens with no comparable median sort last, then by symbol. */
export function sortTokensByNightGap(tokens: readonly TokenSummary[]): TokenSummary[] {
  return [...tokens].sort((a, b) => {
    const gapA = nightExitGap(a);
    const gapB = nightExitGap(b);
    if (gapA === null && gapB === null) return a.tokenSymbol.localeCompare(b.tokenSymbol) || a.mint.localeCompare(b.mint);
    if (gapA === null) return 1;
    if (gapB === null) return -1;
    if (gapA !== gapB) return gapB - gapA;
    return a.tokenSymbol.localeCompare(b.tokenSymbol) || a.mint.localeCompare(b.mint);
  });
}

export function toTokenTableRows(tokens: readonly TokenSummary[]): TokenTableRow[] {
  return sortTokensByNightGap(tokens).map((token) => {
    const cells = {} as Record<TablePhase, SessionCellView>;
    for (const phase of TABLE_PHASES) {
      cells[phase] = sessionCellView(token.phases[phase]?.[HEADLINE_SIZE_KEY]);
    }
    const issuer = token.issuer === null || token.issuer === "" ? "-" : token.issuer;
    return {
      mint: token.mint,
      tokenSymbol: token.tokenSymbol,
      underlyingSymbol: token.underlyingSymbol,
      issuer,
      flags: [...token.flags],
      cells,
    };
  });
}

/** First `limit` rows until the reader asks for the rest. */
export function visibleTokenRows<T>(rows: readonly T[], expanded: boolean, limit = TOP_ROW_COUNT): readonly T[] {
  if (expanded || rows.length <= limit) return rows;
  return rows.slice(0, limit);
}

/** Explains the sign of an exit cost under the session table, where the mark can be any of the fallbacks. */
export const EXIT_COST_NOTE = exitCostNote(null);

/** True when at least one row has an issuer. The issuer column is hidden otherwise. */
export function hasIssuerColumn(rows: readonly Pick<TokenTableRow, "issuer">[]): boolean {
  return rows.some((row) => row.issuer !== "-" && row.issuer !== "");
}

/** Sentence added to the token table caption. Built from the shared exit cost limit. */
export const NO_USABLE_QUOTE_NOTE = `Exit costs beyond ${formatShareTick(STORY_COST_LIMIT)} either way are shown as no usable quote; hover a cell for the recorded median.`;

/** With `filtered` set, the count reads "3 of 90 tokens match". */
export function tokenTableCaption(shown: number, total: number, filtered = false): string {
  const count = filtered
    ? `${shown} of ${total} tokens match`
    : shown === total
      ? `${total} tokens`
      : `${shown} of ${total} tokens`;
  return `${count}, largest gap between regular hours and the worst night median exit cost first. Tokens with no comparable median are last. ${EXIT_COST_NOTE} ${NO_USABLE_QUOTE_NOTE}`;
}
