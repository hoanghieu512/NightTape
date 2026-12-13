import { formatEtAxis, formatShareTick } from "./format.ts";
import { phaseLabel } from "./story.ts";

/** Shown in the chart readout while no pass is active. */
export const READOUT_HINT = "Hover or use arrow keys to read a pass.";

export type ReadoutPass = {
  ts: string;
  phase: string;
  /** RFQ share as a fraction, or null when the pass has no data. */
  share: number | null;
};

/**
 * Index of the pass whose x is closest to the pointer.
 * `fraction` is the pointer position across the chart box (0 at the left edge, 1 at the right edge) and
 * `chartWidth` is the width of the chart coordinate space, so no DOM hit test is needed.
 * Ties go to the earlier pass. Null when there are no passes or the fraction is not a number.
 */
export function nearestPassIndex(xs: readonly number[], fraction: number, chartWidth: number): number | null {
  if (xs.length === 0 || !Number.isFinite(fraction) || !Number.isFinite(chartWidth)) return null;
  const target = Math.min(1, Math.max(0, fraction)) * chartWidth;
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  xs.forEach((x, index) => {
    const distance = Math.abs(x - target);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

const STEP_KEYS = ["ArrowLeft", "ArrowRight", "Home", "End"] as const;

/** True for the keys that move the active pass. */
export function isStepKey(key: string): boolean {
  return (STEP_KEYS as readonly string[]).includes(key);
}

/**
 * Next active index for a key press, clamped to the list. Left and right move one pass, Home and End jump.
 * With no active pass, Right and Home start at the first pass, Left and End at the last.
 * Other keys, and an empty list, leave the index as it is.
 */
export function stepPassIndex(current: number | null, count: number, key: string): number | null {
  if (count <= 0) return null;
  const last = count - 1;
  switch (key) {
    case "Home":
      return 0;
    case "End":
      return last;
    case "ArrowRight":
      return current === null ? 0 : Math.min(last, current + 1);
    case "ArrowLeft":
      return current === null ? last : Math.max(0, current - 1);
    default:
      return current === null ? null : Math.min(last, Math.max(0, current));
  }
}

/** One line for the live readout, for example `11 Dec 21:20 ET, After hours, RFQ 62%`. */
export function readoutText(pass: ReadoutPass | null): string {
  if (pass === null) return READOUT_HINT;
  const share = pass.share === null ? "no data" : formatShareTick(pass.share);
  return `${formatEtAxis(pass.ts)} ET, ${phaseLabel(pass.phase)}, RFQ ${share}`;
}
