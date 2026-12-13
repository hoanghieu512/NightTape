import type { PhaseHeadline } from "../tape/summary.ts";
import { formatShare } from "./format.ts";
import { comparisonPhase } from "./hero.ts";
import { phaseName } from "./phases.ts";
import { phaseLabel } from "./story.ts";
import type { TimelineChartModel } from "./timeline.ts";

export type BandRun = { phase: string; x: number; width: number };

export type TapeCallout = {
  phase: string;
  /** Big mono number, such as "71%". */
  value: string;
  /** One line under the number. */
  label: string;
};

export type CalloutPlacement = {
  /** Left edge in percent of the chart width. Already includes the inset inside the band. */
  leftPercent: number;
  /** Most width the callout may use before it would leave its band, in percent of the chart width. */
  maxWidthPercent: number;
  /** Which edge `offsetPercent` is measured from, in percent of the chart height. */
  edge: "top" | "bottom";
  offsetPercent: number;
  /** Size of the big figure relative to its CSS size, 1 unless the line leaves little room. */
  valueScale: number;
};

type ShareInput = Partial<Pick<PhaseHeadline, "shareWithRfq">>;

/** Smallest left inset of a callout inside its band, in chart units (at least this many CSS pixels). */
export const CALLOUT_MIN_INSET = 16;
/** Left inset as a share of the band width. The larger of this and `CALLOUT_MIN_INSET` applies. */
export const CALLOUT_INSET_SHARE = 0.08;

/** Room kept between the line and a callout, in percent of the chart height. */
const CALLOUT_GAP = 2;
/** Top of the chart kept free for the band label, in percent of the chart height. */
const CALLOUT_TOP_CLEAR = 15;
/** Points just outside the span still count, so a point on the edge never touches the figure. */
const CALLOUT_EDGE_MARGIN = 6;
/** Narrowest span a callout needs, in CSS pixels at the 1000px minimum canvas. Below it the callout is not pinned. */
export const CALLOUT_MIN_SPAN_PX = 160;
/** How far a run edge may sit from the plot edge and still count as touching it, in chart units. */
const EDGE_TOLERANCE = 0.5;
/** Sizes tried for the big figure, largest first. */
const CALLOUT_VALUE_SCALES = [1, 0.75, 0.5] as const;
/**
 * Narrowest the chart canvas is ever rendered, in CSS pixels. Keep in sync with `min-width` on `.tape-canvas`
 * in globals.css. One chart unit is then at least `CALLOUT_MIN_CANVAS_PX / model.width` CSS pixels, so a size in
 * CSS pixels is at most `px * model.width / CALLOUT_MIN_CANVAS_PX` chart units.
 */
export const CALLOUT_MIN_CANVAS_PX = 1000;
/** Worst-case CSS heights in pixels: the figure line (56px at full size, see `.callout-value`), the gap and one label line. */
const CALLOUT_VALUE_LINE_PX = 56;
const CALLOUT_ROW_GAP_PX = 4;
const CALLOUT_LABEL_LINE_PX = 20;
/** Average label character width at 14px, a little generous. */
const CALLOUT_LABEL_CHAR_PX = 8.1;

/** Band label sizes in CSS pixels. The smaller one is the readable minimum. */
export const BAND_LABEL_PX = 13;
export const BAND_LABEL_MIN_PX = 12;
/** Space kept between a band label and the left edge of its run, largest first. */
const BAND_LABEL_INSETS = [16, 8, 4] as const;
const BAND_LABEL_GAP = 8;
const BAND_LABEL_CHAR_EM = 0.62;

export type BandLabel = {
  phase: string;
  text: string;
  /** Left edge of the text in chart units. */
  x: number;
  /** Font size in CSS pixels, `BAND_LABEL_PX` or `BAND_LABEL_MIN_PX`. */
  fontSize: number;
  /** Estimated text width in CSS pixels. */
  width: number;
};

/** Consecutive bands of the same phase merged into one run. A gap starts a new run. */
export function bandRuns(model: Pick<TimelineChartModel, "bands">): BandRun[] {
  const runs: BandRun[] = [];
  for (const band of model.bands) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.phase === band.phase && Math.abs(last.x + last.width - band.x) < 1e-6) {
      last.width = band.x + band.width - last.x;
    } else {
      runs.push({ phase: band.phase, x: band.x, width: band.width });
    }
  }
  return runs;
}

/**
 * Stretches the first run to the left edge and the last run to the right edge, so the strip is full-bleed.
 * A run is only stretched when it touches that edge of the plot (within 0.5 units). A gap rectangle between
 * the run and the edge keeps the run where it is.
 */
export function fullBleedRuns(
  runs: readonly BandRun[],
  chartWidth: number,
  plot: Pick<TimelineChartModel["plot"], "x" | "width">,
): BandRun[] {
  const copy = runs.map((run) => ({ ...run }));
  const first = copy[0];
  const last = copy[copy.length - 1];
  if (first === undefined || last === undefined) return copy;
  if (Math.abs(first.x - plot.x) <= EDGE_TOLERANCE) {
    first.width += first.x;
    first.x = 0;
  }
  if (Math.abs(last.x + last.width - (plot.x + plot.width)) <= EDGE_TOLERANCE) {
    last.width = chartWidth - last.x;
  }
  return copy;
}

/**
 * Phase of the band that touches the left plot edge and of the band that touches the right plot edge.
 * Null on a side where a gap (or nothing) sits between the plot edge and the nearest band, so no bleed is drawn there.
 */
export function edgeBandPhases(
  runs: readonly BandRun[],
  plot: Pick<TimelineChartModel["plot"], "x" | "width">,
): { left: string | null; right: string | null } {
  const first = runs[0];
  const last = runs[runs.length - 1];
  return {
    left: first !== undefined && Math.abs(first.x - plot.x) <= EDGE_TOLERANCE ? first.phase : null,
    right:
      last !== undefined && Math.abs(last.x + last.width - (plot.x + plot.width)) <= EDGE_TOLERANCE
        ? last.phase
        : null,
  };
}

function labelWidth(text: string, fontSize: number): number {
  return Math.ceil(text.length * fontSize * BAND_LABEL_CHAR_EM);
}

/**
 * One label for every phase in the strip, on its widest stretch.
 * Runs of the same phase with only a gap between them count as one stretch, so a gap does not drop a label.
 * The label sits on the widest run of that stretch. It uses `BAND_LABEL_PX` when it fits inside its run and
 * `BAND_LABEL_MIN_PX` otherwise. Labels are then spread so that no two overlap.
 * Run positions are chart units; the chart is at least as many CSS pixels wide, so the fit is conservative.
 */
export function bandLabels(
  runs: readonly BandRun[],
  chartWidth: number,
  plotX: number,
  textOf: (phase: string) => string = phaseLabel,
): BandLabel[] {
  type Stretch = { phase: string; start: number; end: number; widest: BandRun };
  const stretches: Stretch[] = [];
  for (const run of runs) {
    const last = stretches[stretches.length - 1];
    if (last !== undefined && last.phase === run.phase) {
      last.end = run.x + run.width;
      if (run.width > last.widest.width) last.widest = run;
    } else {
      stretches.push({ phase: run.phase, start: run.x, end: run.x + run.width, widest: run });
    }
  }
  const best = new Map<string, Stretch>();
  for (const stretch of stretches) {
    const current = best.get(stretch.phase);
    if (current === undefined || stretch.end - stretch.start > current.end - current.start) {
      best.set(stretch.phase, stretch);
    }
  }

  const labels = [...best.values()]
    .sort((a, b) => a.widest.x - b.widest.x)
    .map((stretch): BandLabel => {
      const text = textOf(stretch.phase);
      const from = Math.max(stretch.widest.x, plotX);
      const room = stretch.widest.x + stretch.widest.width - from;
      for (const fontSize of [BAND_LABEL_PX, BAND_LABEL_MIN_PX]) {
        const width = labelWidth(text, fontSize);
        for (const inset of BAND_LABEL_INSETS) {
          if (inset + width + inset <= room) return { phase: stretch.phase, text, x: from + inset, fontSize, width };
        }
      }
      const width = labelWidth(text, BAND_LABEL_MIN_PX);
      const inset = BAND_LABEL_INSETS[BAND_LABEL_INSETS.length - 1] ?? 4;
      return { phase: stretch.phase, text, x: from + inset, fontSize: BAND_LABEL_MIN_PX, width };
    });

  // Push right past the previous label, then pull left from the right edge, so none overlap or leave the chart.
  let previousRight = Number.NEGATIVE_INFINITY;
  for (const label of labels) {
    label.x = Math.max(label.x, previousRight + BAND_LABEL_GAP);
    previousRight = label.x + label.width;
  }
  let nextLeft = chartWidth - BAND_LABEL_GAP;
  for (let index = labels.length - 1; index >= 0; index--) {
    const label = labels[index];
    if (label === undefined) continue;
    label.x = Math.max(0, Math.min(label.x, nextLeft - label.width));
    nextLeft = label.x - BAND_LABEL_GAP;
  }
  return labels;
}

/** The two pinned call-outs: REGULAR and the comparison phase, from the headline RFQ shares. */
export function tapeCallouts(headline: Record<string, ShareInput | undefined>): TapeCallout[] {
  const callouts: TapeCallout[] = [];
  const regular = headline.REGULAR?.shareWithRfq;
  if (typeof regular === "number" && Number.isFinite(regular)) {
    callouts.push({
      phase: "REGULAR",
      value: formatShare(regular),
      label: `with an RFQ quote in ${phaseName("REGULAR")}`,
    });
  }
  const otherPhase = comparisonPhase(headline);
  const share = otherPhase === null ? undefined : headline[otherPhase]?.shareWithRfq;
  if (otherPhase !== null && typeof share === "number" && Number.isFinite(share)) {
    callouts.push({
      phase: otherPhase,
      value: formatShare(share),
      label: `with an RFQ quote ${phaseName(otherPhase)}`,
    });
  }
  return callouts;
}

/**
 * Y positions (chart units) of the RFQ line, and of every chart point, under the horizontal span `from` to `to`.
 * Points a few units outside the span count too. Where a segment enters or leaves the span, the line's height at
 * that edge counts, so a segment that starts in the neighbouring run is not missed.
 */
function lineYsUnder(model: TimelineChartModel, from: number, to: number): number[] {
  const ys: number[] = [];
  for (const point of model.points) {
    if (point.x >= from - CALLOUT_EDGE_MARGIN && point.x <= to + CALLOUT_EDGE_MARGIN) ys.push(point.y);
  }
  for (const segment of model.segments) {
    const lo = Math.min(segment.x1, segment.x2);
    const hi = Math.max(segment.x1, segment.x2);
    if (hi < from || lo > to) continue;
    const yAt = (x: number): number => {
      if (segment.x2 === segment.x1) return segment.y1;
      return segment.y1 + ((x - segment.x1) / (segment.x2 - segment.x1)) * (segment.y2 - segment.y1);
    };
    ys.push(yAt(Math.max(lo, from)), yAt(Math.min(hi, to)));
  }
  return ys;
}

/**
 * Where to pin a callout for `phase`: inside its widest band, clear of the RFQ line.
 * The callout starts `max(16, 8% of the band width)` chart units in from the band's left edge.
 * Clearance is taken from the line and every point under the callout's whole horizontal span, so the figure and
 * its label do not touch the line. Below the line when there is room, above it otherwise. When neither side has
 * room for the full size the figure is scaled down. `label` lets the height allow for a wrapped label.
 * Null when the phase has no band, when the span is narrower than `CALLOUT_MIN_SPAN_PX` CSS pixels at the minimum
 * canvas width, or when even the smallest size does not fit above or below the line. The caller then shows the
 * callout in the static row.
 */
export function calloutPlacement(model: TimelineChartModel, phase: string, label = ""): CalloutPlacement | null {
  const runs = fullBleedRuns(bandRuns(model), model.width, model.plot).filter((run) => run.phase === phase);
  let run: BandRun | undefined;
  for (const candidate of runs) if (run === undefined || candidate.width > run.width) run = candidate;
  if (run === undefined) return null;
  const end = run.x + run.width;
  const inset = Math.max(CALLOUT_MIN_INSET, CALLOUT_INSET_SHARE * run.width);
  const left = Math.min(Math.max(run.x, model.plot.x) + inset, end);
  const span = Math.max(0, end - left);
  const pxToUnits = model.width / CALLOUT_MIN_CANVAS_PX;
  const spanPx = span / pxToUnits;
  if (spanPx < CALLOUT_MIN_SPAN_PX) return null;
  const base = {
    leftPercent: (left / model.width) * 100,
    maxWidthPercent: (span / model.width) * 100,
  };

  const ys = lineYsUnder(model, left, end).map((y) => (y / model.height) * 100);
  if (ys.length === 0) return { ...base, edge: "top", offsetPercent: CALLOUT_TOP_CLEAR, valueScale: 1 };
  const lowest = Math.max(...ys);
  const highest = Math.min(...ys);
  const plotBottom = ((model.plot.y + model.plot.height) / model.height) * 100;

  const labelLines = Math.max(1, Math.ceil((label.length * CALLOUT_LABEL_CHAR_PX) / Math.max(spanPx, 1)));
  const heightAt = (scale: number): number =>
    (((CALLOUT_VALUE_LINE_PX * scale + CALLOUT_ROW_GAP_PX + CALLOUT_LABEL_LINE_PX * labelLines) * pxToUnits) /
      model.height) *
    100;

  const belowTop = Math.max(lowest + CALLOUT_GAP, CALLOUT_TOP_CLEAR);
  const aboveBottom = highest - CALLOUT_GAP;
  const roomBelow = plotBottom - belowTop;
  const roomAbove = aboveBottom - CALLOUT_TOP_CLEAR;
  const below = (valueScale: number): CalloutPlacement => ({ ...base, edge: "top", offsetPercent: belowTop, valueScale });
  const above = (valueScale: number): CalloutPlacement => ({
    ...base,
    edge: "bottom",
    offsetPercent: 100 - aboveBottom,
    valueScale,
  });
  for (const scale of CALLOUT_VALUE_SCALES) {
    if (heightAt(scale) <= roomBelow) return below(scale);
    if (heightAt(scale) <= roomAbove) return above(scale);
  }
  return null;
}
