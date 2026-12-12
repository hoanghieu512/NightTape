/** Phases shown as columns on the exit-cost table, in session order. */
export const TABLE_PHASES = ["REGULAR", "AFTER_HOURS", "OVERNIGHT_CLOSED", "WEEKEND"] as const;

export type TablePhase = (typeof TABLE_PHASES)[number];

/** Phases after the regular close. The worst median among these is the night side of the gap. */
export const NIGHT_PHASES = ["AFTER_HOURS", "OVERNIGHT_CLOSED", "WEEKEND"] as const;

/** Sell size used for the hero, the table, and the timeline. Key in `phases[phase]`. */
export const HEADLINE_SIZE_KEY = "25000";

/** Rows shown before the "Show all" control. */
export const TOP_ROW_COUNT = 15;

/** Plain wording for a phase inside a sentence. Unknown codes are returned as they are. */
export function phaseName(phase: string): string {
  switch (phase) {
    case "REGULAR":
      return "regular hours";
    case "AFTER_HOURS":
      return "after hours";
    case "OVERNIGHT_CLOSED":
      return "overnight";
    case "WEEKEND":
      return "on the weekend";
    case "PRE_MARKET":
      return "pre-market";
    case "MARKET_HOLIDAY":
      return "on a market holiday";
    default:
      return phase;
  }
}

export function isNightPhase(phase: string): boolean {
  return phase === "AFTER_HOURS" || phase === "OVERNIGHT_CLOSED" || phase === "WEEKEND";
}
