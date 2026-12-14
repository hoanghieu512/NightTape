import type { PhaseHeadline } from "../tape/summary.ts";
import { formatEtStamp, formatPercent, formatShare } from "./format.ts";
import { comparisonPhase } from "./hero.ts";
import { phaseName } from "./phases.ts";
import type { StoryToken } from "./story.ts";

/** A run of copy. Parts marked `num` are shown as mono accent numbers. */
export type CopyPart = { text: string; num?: boolean };

type ShareInput = Partial<Pick<PhaseHeadline, "tokens" | "shareWithRfq" | "shareWithNoOkQuote">>;

export const RFQ_DEFINITION = "RFQ means a market maker quoted the sale directly.";

/** The non-breaking space keeps "$25,000." on the line with the word before it. */
export const RULE_CAPTION_TOKEN = `Picked by rule: the unflagged token with the largest rise in exit cost from regular hours to the night, at\u00a0$25,000. ${RFQ_DEFINITION}`;

export const NO_SUMMARY_HEADLINE = "Recorded quotes are not loaded yet.";

export function partsToText(parts: readonly CopyPart[]): string {
  return parts.map((part) => part.text).join("");
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function finiteShare(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Headline for the story token, for example
 * "Selling $25k of AVGOX cost 0.09% in regular hours. On the weekend it cost 3.35%."
 */
export function storyHeadlineParts(token: StoryToken): CopyPart[] {
  const regular = token.phases.find((item) => item.phase === "REGULAR");
  const worst = token.phases.find((item) => item.phase === token.worstNightPhase);
  return [
    { text: `Selling $25k of ${token.tokenSymbol} cost ` },
    { text: formatPercent(regular?.medianExitCost ?? null), num: true },
    { text: ` in ${phaseName("REGULAR")}. ${capitalise(phaseName(token.worstNightPhase))} it cost ` },
    { text: formatPercent(worst?.medianExitCost ?? null), num: true },
    { text: "." },
  ];
}

/**
 * Headline when no token meets the rule: the 90-token RFQ shares, regular hours against the comparison phase.
 * A side without a share is left out, so no figure is ever replaced by a dash.
 */
export function fallbackHeadlineParts(headline: Record<string, ShareInput | undefined>): CopyPart[] {
  const other = comparisonPhase(headline);
  const dayShare = finiteShare(headline.REGULAR?.shareWithRfq);
  const nightShare = other === null ? null : finiteShare(headline[other]?.shareWithRfq);
  if (dayShare === null && (other === null || nightShare === null)) {
    return [{ text: "No $25k sell sample is recorded yet." }];
  }
  if (dayShare === null && other !== null) {
    return [
      { text: "For a $25k sell, " },
      { text: formatShare(nightShare), num: true },
      { text: ` of tokens get a market-maker quote ${phaseName(other)}.` },
    ];
  }
  if (other === null || nightShare === null) {
    return [
      { text: "For a $25k sell, " },
      { text: formatShare(dayShare), num: true },
      { text: ` of tokens get a market-maker quote in ${phaseName("REGULAR")}.` },
    ];
  }
  return [
    { text: "For a $25k sell, " },
    { text: formatShare(dayShare), num: true },
    { text: ` of tokens get a market-maker quote in ${phaseName("REGULAR")}. ${capitalise(phaseName(other))}, ` },
    { text: formatShare(nightShare), num: true },
    { text: " do." },
  ];
}

/** Number of tokens with no OK sell quote in a phase: `round(shareWithNoOkQuote x tokens)`. */
export function noQuoteCount(stats: ShareInput | undefined): number | null {
  const share = finiteShare(stats?.shareWithNoOkQuote);
  const tokens = finiteShare(stats?.tokens);
  if (share === null || tokens === null) return null;
  return Math.round(share * tokens);
}

/**
 * "Not just one token. Across all N, a market-maker quote drops from X of tokens in regular hours
 * to Y on the weekend, and Z get no sell quote."
 * The verb follows the formatted whole percents, so 70% against 70% reads "stays at". With no comparison phase the
 * sentence gives the regular-hours share only. Used on the token path; the fallback headline already shows the shares.
 */
export function tokenSentenceParts(
  headline: Record<string, ShareInput | undefined>,
  tokenCount: number,
): CopyPart[] {
  const otherPhase = comparisonPhase(headline);
  const dayShare = finiteShare(headline.REGULAR?.shareWithRfq);
  const nightShare = otherPhase === null ? null : finiteShare(headline[otherPhase]?.shareWithRfq);
  const lead = `Not just one token. Across all ${tokenCount}, `;
  if (dayShare === null) {
    return [
      {
        text: `${lead}the recorded $25,000 sample is incomplete for regular hours or the comparison period.`,
      },
    ];
  }
  const dayText = formatShare(dayShare);
  if (otherPhase === null || nightShare === null) {
    return [
      { text: `${lead}a market-maker quote reaches ` },
      { text: dayText, num: true },
      { text: ` of tokens in ${phaseName("REGULAR")}.` },
    ];
  }
  const nightText = formatShare(nightShare);
  const parts: CopyPart[] =
    nightText === dayText
      ? [
          { text: `${lead}a market-maker quote stays at ` },
          { text: dayText, num: true },
          { text: ` of tokens in ${phaseName("REGULAR")} and ${phaseName(otherPhase)}` },
        ]
      : [
          { text: `${lead}a market-maker quote ${nightShare < dayShare ? "drops" : "rises"} from ` },
          { text: dayText, num: true },
          { text: ` of tokens in ${phaseName("REGULAR")} to ` },
          { text: nightText, num: true },
          { text: ` ${phaseName(otherPhase)}` },
        ];
  const count = noQuoteCount(headline[otherPhase]);
  if (count === null) {
    parts.push({ text: "." });
  } else if (count === 0) {
    parts.push({ text: ", and all of them still get a sell quote." });
  } else {
    parts.push({ text: ", and " });
    parts.push({ text: String(count), num: true });
    parts.push({ text: count === 1 ? " gets no sell quote." : " get no sell quote." });
  }
  return parts;
}

/** The one-line rule caption under the panels. */
export function ruleCaption(kind: "token" | "fallback", tokenCount: number): string {
  if (kind === "token") return RULE_CAPTION_TOKEN;
  return `No single token met the picking rule, so the panels show all ${tokenCount} tokens: the share with an RFQ sell quote at $25,000 in each session. ${RFQ_DEFINITION}`;
}

/** Where the numbers come from and when they were recorded. */
export function sourceLine(firstTs: string | null, lastTs: string | null, passes: number): string {
  const count = passes === 1 ? "1 pass" : `${passes} passes`;
  return `Real Jupiter sell quotes for tokenized US stocks on Solana vs the CoinGecko price, recorded every 30 min from ${formatEtStamp(firstTs)} to ${formatEtStamp(lastTs)} (${count}).`;
}

/** Section heading above the tape strip. */
export const TAPE_HEADING = "Market makers quote through weekday nights, then leave for the weekend.";

/**
 * The one-line caption under the tape heading, for example
 * "Share of 90 tokens with an RFQ sell quote for $25,000, on each of 41 recorded passes."
 */
export function tapeCaption(tokenCount: number, passes: number): string {
  const tokens = tokenCount === 1 ? "1 token" : `${tokenCount} tokens`;
  const each = passes === 1 ? "on the 1 recorded pass" : `on each of ${passes} recorded passes`;
  return `Share of ${tokens} with an RFQ sell quote for $25,000, ${each}.`;
}
