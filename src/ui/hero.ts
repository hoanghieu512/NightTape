import { formatPercent } from "./format.ts";
import { isNightPhase } from "./phases.ts";

export type HeroShare = {
  shareWithRfq: number | null;
};

/**
 * The phase placed beside REGULAR.
 * During REGULAR the comparison is OVERNIGHT_CLOSED, so the night switch stays on the page.
 */
export function comparisonPhase(currentPhase: string): string {
  return currentPhase === "REGULAR" ? "OVERNIGHT_CLOSED" : currentPhase;
}

function finiteShare(stats: HeroShare | undefined): number | null {
  const value = stats?.shareWithRfq;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function phaseClause(phase: string): string {
  if (isNightPhase(phase)) return `At night in ${phase}`;
  return `In ${phase}`;
}

/**
 * One sentence for the $25,000 hero. Compares the other phase with regular hours.
 * Lower RFQ share uses "down from". The numbers match `formatPercent`.
 */
export function heroSentence(
  regular: HeroShare | undefined,
  other: HeroShare | undefined,
  otherPhase: string,
): string {
  const dayShare = finiteShare(regular);
  const nightShare = finiteShare(other);
  if (dayShare === null && nightShare === null) {
    return `No $25,000 sell sample is recorded for REGULAR or ${otherPhase}.`;
  }
  if (dayShare === null) {
    return `${phaseClause(otherPhase)}, ${formatPercent(nightShare)} of tokens get a market-maker quote. Regular hours have no recorded $25,000 sample.`;
  }
  if (nightShare === null) {
    return `In regular hours, ${formatPercent(dayShare)} of tokens get a market-maker quote. ${otherPhase} has no recorded $25,000 sample.`;
  }
  const nightText = formatPercent(nightShare);
  const dayText = formatPercent(dayShare);
  const lead = `${phaseClause(otherPhase)}, ${nightText} of tokens get a market-maker quote`;
  if (nightText === dayText) return `${lead}, the same as in regular hours.`;
  if (nightShare < dayShare) return `${lead}, down from ${dayText} in regular hours.`;
  return `${lead}, up from ${dayText} in regular hours.`;
}
