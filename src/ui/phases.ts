/** Phases shown as columns on the exit-cost table, in session order. */
export const TABLE_PHASES = ["REGULAR", "AFTER_HOURS", "OVERNIGHT_CLOSED", "WEEKEND"] as const;

export type TablePhase = (typeof TABLE_PHASES)[number];

/** Phases after the regular close. The worst median among these is the night side of the gap. */
export const NIGHT_PHASES = ["AFTER_HOURS", "OVERNIGHT_CLOSED", "WEEKEND"] as const;

/** Sell size used for the hero, the table, and the timeline. Key in `phases[phase]`. */
export const HEADLINE_SIZE_KEY = "25000";

/** Rows shown before the "Show all" control. */
export const TOP_ROW_COUNT = 15;

export function isNightPhase(phase: string): boolean {
  return phase === "AFTER_HOURS" || phase === "OVERNIGHT_CLOSED" || phase === "WEEKEND";
}
