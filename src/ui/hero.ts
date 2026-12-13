import { formatShare } from "./format.ts";
import { NIGHT_PHASES, phaseName } from "./phases.ts";

export type HeroShare = {
  shareWithRfq: number | null;
};

/** Night phases in tie order: when two share the lowest RFQ share, the first one in this list wins. */
const TIE_ORDER: readonly NightPhase[] = ["WEEKEND", "OVERNIGHT_CLOSED", "AFTER_HOURS"];

type NightPhase = (typeof NIGHT_PHASES)[number];

/**
 * The phase placed beside REGULAR. A data rule, not a clock rule: among AFTER_HOURS, OVERNIGHT_CLOSED and WEEKEND
 * with a finite `shareWithRfq` in the headline, the one with the lowest share. Ties go to WEEKEND, then
 * OVERNIGHT_CLOSED, then AFTER_HOURS. Null when none of them has a share.
 */
export function comparisonPhase(
  headline: Record<string, { shareWithRfq?: number | null } | undefined>,
): NightPhase | null {
  let best: NightPhase | null = null;
  let bestShare = Number.POSITIVE_INFINITY;
  for (const phase of TIE_ORDER) {
    const share = finiteValue(headline[phase]?.shareWithRfq);
    if (share === null) continue;
    if (share < bestShare) {
      best = phase;
      bestShare = share;
    }
  }
  return best;
}

function finiteValue(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function finiteShare(stats: HeroShare | undefined): number | null {
  return finiteValue(stats?.shareWithRfq);
}

function phaseClause(phase: string): string {
  const name = phaseName(phase);
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * One sentence for the $25,000 hero. Compares the other phase with regular hours.
 * Lower RFQ share uses "down from". The numbers match `formatShare`.
 * Phase codes never appear in the sentence. A null `otherPhase` means there is no comparison period.
 */
export function heroSentence(
  regular: HeroShare | undefined,
  other: HeroShare | undefined,
  otherPhase: string | null,
): string {
  const dayShare = finiteShare(regular);
  const nightShare = otherPhase === null ? null : finiteShare(other);
  if (dayShare === null && nightShare === null) {
    return "No $25,000 sell sample is recorded for regular hours or the comparison period.";
  }
  if (otherPhase === null || nightShare === null) {
    return `In regular hours, ${formatShare(dayShare)} of tokens get a market-maker quote. The comparison period has no recorded $25,000 sample.`;
  }
  if (dayShare === null) {
    return `${phaseClause(otherPhase)}, ${formatShare(nightShare)} of tokens get a market-maker quote. Regular hours have no recorded $25,000 sample.`;
  }
  const nightText = formatShare(nightShare);
  const dayText = formatShare(dayShare);
  const lead = `${phaseClause(otherPhase)}, ${nightText} of tokens get a market-maker quote`;
  if (nightText === dayText) return `${lead}, the same as in regular hours.`;
  if (nightShare < dayShare) return `${lead}, down from ${dayText} in regular hours.`;
  return `${lead}, up from ${dayText} in regular hours.`;
}
