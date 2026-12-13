import type { PhaseHeadline, SizeStats } from "../tape/summary.ts";
import { formatPercent, formatShare } from "./format.ts";
import { HEADLINE_SIZE_KEY, NIGHT_PHASES, TABLE_PHASES, type TablePhase } from "./phases.ts";

/**
 * Every phase median must sit inside this band. Larger values are broken quotes, not a story.
 * The token table shows a median beyond it as "no usable quote".
 */
export const STORY_COST_LIMIT = 0.1;

/** REGULAR must have an RFQ quote on at least this share of its samples. */
export const STORY_MIN_RFQ_SHARE = 0.5;

/** Smallest visible bar height in CSS pixels, so a near-zero cost still shows a bar. */
export const STORY_BAR_MIN_PX = 4;

type StatsInput = Partial<Pick<SizeStats, "samples" | "rfq" | "medianExitCost">>;

/** The fields of a token summary the story rule reads. A full `TokenSummary` fits. */
export type StoryTokenInput = {
  mint: string;
  tokenSymbol: string;
  underlyingSymbol: string;
  flags: readonly string[];
  phases: Record<string, Record<string, StatsInput | undefined> | undefined>;
};

export type StoryPhaseStats = {
  phase: TablePhase;
  medianExitCost: number;
  rfq: number;
  samples: number;
};

export type StoryToken = {
  mint: string;
  tokenSymbol: string;
  underlyingSymbol: string;
  /** Largest night median exit cost minus the REGULAR median. */
  score: number;
  /** Night phase with the largest median exit cost. */
  worstNightPhase: (typeof NIGHT_PHASES)[number];
  /** The four phases in `TABLE_PHASES` order. */
  phases: StoryPhaseStats[];
};

export type PanelTone = "rfq" | "no-route" | "none";

export type StoryPanel = {
  phase: string;
  /** Plain phase name for the panel title, such as "Regular hours". */
  label: string;
  /** Mono figure: an exit cost on the token path, an RFQ share on the fallback path. */
  value: string;
  /** Bar height as a share of the panel track, 0 to 100. CSS keeps at least `STORY_BAR_MIN_PX`. */
  barPercent: number;
  /** Coloured part of the detail line, such as "RFQ 13/14". */
  detailStrong: string;
  /** Plain part after it, such as " passes". */
  detailRest: string;
  tone: PanelTone;
};

type HeadlineInput = Partial<Pick<PhaseHeadline, "tokens" | "shareWithRfq">>;

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function countOf(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

/** True when a median exit cost sits inside [-STORY_COST_LIMIT, STORY_COST_LIMIT]. */
export function isUsableExitCost(cost: number): boolean {
  return cost >= -STORY_COST_LIMIT && cost <= STORY_COST_LIMIT;
}

/** Text shown in place of an exit cost beyond the limit. */
export const NO_USABLE_QUOTE = "no usable quote";

export type ExitCostView = {
  /** The percent, "no usable quote", or "-" when there is no median. */
  text: string;
  /** True when the median is beyond the limit and `text` is `NO_USABLE_QUOTE`. */
  unusable: boolean;
  /** Real value for a tooltip, such as "Median exit cost 99.69%". Null unless `unusable`. */
  title: string | null;
  /** Text for a visually hidden span placed after `text`, such as " (median 99.69%)". Null unless `unusable`. */
  hiddenText: string | null;
};

/** How a per-phase median exit cost is shown in the token table. */
export function exitCostView(cost: number | null): ExitCostView {
  if (typeof cost !== "number" || !Number.isFinite(cost)) {
    return { text: "-", unusable: false, title: null, hiddenText: null };
  }
  if (isUsableExitCost(cost)) {
    return { text: formatPercent(cost), unusable: false, title: null, hiddenText: null };
  }
  const real = formatPercent(cost);
  return {
    text: NO_USABLE_QUOTE,
    unusable: true,
    title: `Median exit cost ${real}`,
    hiddenText: ` (median ${real})`,
  };
}

function readPhase(token: StoryTokenInput, phase: TablePhase): StoryPhaseStats | null {
  const stats = token.phases[phase]?.[HEADLINE_SIZE_KEY];
  if (stats === undefined) return null;
  const cost = finiteOrNull(stats.medianExitCost);
  if (cost === null) return null;
  if (!isUsableExitCost(cost)) return null;
  return { phase, medianExitCost: cost, rfq: countOf(stats.rfq), samples: countOf(stats.samples) };
}

function evaluate(token: StoryTokenInput): StoryToken | null {
  if (token.flags.length > 0) return null;
  const phases: StoryPhaseStats[] = [];
  for (const phase of TABLE_PHASES) {
    const stats = readPhase(token, phase);
    if (stats === null) return null;
    phases.push(stats);
  }
  const regular = phases.find((item) => item.phase === "REGULAR");
  if (regular === undefined) return null;
  if (regular.samples <= 0 || regular.rfq / regular.samples < STORY_MIN_RFQ_SHARE) return null;

  let worst: StoryPhaseStats | null = null;
  for (const phase of NIGHT_PHASES) {
    const stats = phases.find((item) => item.phase === phase);
    if (stats === undefined) return null;
    if (worst === null || stats.medianExitCost > worst.medianExitCost) worst = stats;
  }
  if (worst === null) return null;
  const worstNightPhase = worst.phase as (typeof NIGHT_PHASES)[number];
  return {
    mint: token.mint,
    tokenSymbol: token.tokenSymbol,
    underlyingSymbol: token.underlyingSymbol,
    score: worst.medianExitCost - regular.medianExitCost,
    worstNightPhase,
    phases,
  };
}

function symbolOrder(a: StoryToken, b: StoryToken): number {
  if (a.tokenSymbol !== b.tokenSymbol) return a.tokenSymbol < b.tokenSymbol ? -1 : 1;
  if (a.mint !== b.mint) return a.mint < b.mint ? -1 : 1;
  return 0;
}

/**
 * Picks the story token for the $25,000 sell, deterministically and without naming a symbol.
 * A token qualifies when it has no flags, all four phases carry a median exit cost inside
 * [-0.10, 0.10], and REGULAR has samples with an RFQ share of at least 0.5.
 * The highest score wins (worst night median minus the REGULAR median). Ties go to the
 * lower `tokenSymbol`. Returns null when no token qualifies.
 */
export function pickStoryToken(tokens: readonly StoryTokenInput[]): StoryToken | null {
  let best: StoryToken | null = null;
  for (const token of tokens) {
    const candidate = evaluate(token);
    if (candidate === null) continue;
    if (
      best === null ||
      candidate.score > best.score ||
      (candidate.score === best.score && symbolOrder(candidate, best) < 0)
    ) {
      best = candidate;
    }
  }
  return best;
}

/** Plain title for a panel or a strip band. Unknown codes are returned as they are. */
export function phaseLabel(phase: string): string {
  switch (phase) {
    case "REGULAR":
      return "Regular hours";
    case "AFTER_HOURS":
      return "After hours";
    case "OVERNIGHT_CLOSED":
      return "Overnight";
    case "WEEKEND":
      return "Weekend";
    case "PRE_MARKET":
      return "Pre-market";
    case "MARKET_HOLIDAY":
      return "Market holiday";
    default:
      return phase;
  }
}

/** Bar height as a percent of the track. Proportional to `scaleMax`, clamped to 0 to 100. */
export function storyBarPercent(value: number | null, scaleMax: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  if (!Number.isFinite(scaleMax) || scaleMax <= 0) return 0;
  return Math.min(100, Math.max(0, (value / scaleMax) * 100));
}

/** Teal when at least half of the samples have an RFQ quote, coral otherwise. */
export function rfqTone(rfq: number, total: number): PanelTone {
  if (!Number.isFinite(rfq) || !Number.isFinite(total) || total <= 0) return "no-route";
  return rfq / total >= STORY_MIN_RFQ_SHARE ? "rfq" : "no-route";
}

/** The four panels for the story token: exit cost, a proportional bar and RFQ passes. */
export function tokenPanels(token: StoryToken): StoryPanel[] {
  const scaleMax = Math.max(...token.phases.map((item) => item.medianExitCost), 0);
  return token.phases.map((item) => ({
    phase: item.phase,
    label: phaseLabel(item.phase),
    value: formatPercent(item.medianExitCost),
    barPercent: storyBarPercent(item.medianExitCost, scaleMax),
    detailStrong: `RFQ ${item.rfq}/${item.samples}`,
    detailRest: " passes",
    tone: rfqTone(item.rfq, item.samples),
  }));
}

/** Fallback panels: the 90-token RFQ share per phase, in the same four-panel layout. */
export function fallbackPanels(headline: Record<string, HeadlineInput | undefined>): StoryPanel[] {
  return TABLE_PHASES.map((phase) => {
    const stats = headline[phase];
    const share = finiteOrNull(stats?.shareWithRfq);
    const tokens = countOf(stats?.tokens);
    if (share === null) {
      return {
        phase,
        label: phaseLabel(phase),
        value: "-",
        barPercent: 0,
        detailStrong: "No sample",
        detailRest: "",
        tone: "none" as const,
      };
    }
    return {
      phase,
      label: phaseLabel(phase),
      value: formatShare(share),
      barPercent: storyBarPercent(share, 1),
      detailStrong: `RFQ ${Math.round(share * tokens)}/${tokens}`,
      detailRest: " tokens",
      tone: rfqTone(share, 1),
    };
  });
}
