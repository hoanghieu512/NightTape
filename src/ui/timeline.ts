import { formatEtAxis, formatShareTick } from "./format.ts";
import { TABLE_PHASES } from "./phases.ts";
import { phaseLabel } from "./story.ts";

/** The recorder runs every 30 minutes. A longer space is a missing pass, not a smooth line. */
export const TIMELINE_GAP_MS = 45 * 60 * 1000;

const BAND_NAMES = TABLE_PHASES.map((phase) => phaseLabel(phase));

export const TIMELINE_SUMMARY = `Share of $25,000 sell quotes filled by an RFQ market maker on each pass, from 0% to 100%. The line stops where passes are more than 45 minutes apart. Background bands are ${BAND_NAMES.slice(0, -1).join(", ")}, and ${BAND_NAMES[BAND_NAMES.length - 1]}.`;

export const TIMELINE_CHART = {
  width: 1000,
  height: 280,
  padTop: 12,
  padRight: 16,
  padBottom: 36,
  padLeft: 48,
} as const;

export type TimelineInput = {
  ts: string;
  phase: string;
  /** Quote attempts in the bucket. A bucket can hold more than one pass, so this can exceed the token count. */
  samples: number;
  /** Count of $25,000 sells with swapType "rfq" in the bucket. */
  rfq: number;
};

export type TimelineCaption =
  | { kind: "pass"; ts: string; phase: string; share: number | null }
  | { kind: "gap" };

export type ChartAnchor = "start" | "middle" | "end";

export type TimelineChartModel = {
  width: number;
  height: number;
  plot: { x: number; y: number; width: number; height: number };
  bands: { x: number; y: number; width: number; height: number; phase: string }[];
  gaps: { x: number; y: number; width: number; height: number }[];
  points: { x: number; y: number; share: number; phase: string; ts: string }[];
  segments: { x1: number; y1: number; x2: number; y2: number }[];
  xTicks: { x: number; label: string; anchor: ChartAnchor }[];
  yTicks: { y: number; label: string; baseline: YTickBaseline }[];
};

/** "middle" centres the label on the tick. "auto" puts the text baseline on `y`, so the label sits above it. */
export type YTickBaseline = "middle" | "auto";

/** Distance in chart units from the strip bottom to the baseline of the 0% label, so its box stays inside the strip. */
export const ZERO_TICK_LIFT = 6;

/** RFQ quotes divided by samples in the bucket. Null when samples is 0 or missing. */
export function passRfqShare(samples: number | undefined, rfq: number): number | null {
  if (typeof samples !== "number" || typeof rfq !== "number") return null;
  if (!Number.isFinite(samples) || !Number.isFinite(rfq)) return null;
  if (samples <= 0 || rfq < 0) return null;
  return rfq / samples;
}

/**
 * Indexes of entries whose following entry is more than `gapMs` later.
 * Compares the list in the order given. It does not invent points in the hole.
 */
export function findTimelineGaps(entries: readonly { ts: string }[], gapMs = TIMELINE_GAP_MS): number[] {
  const gaps: number[] = [];
  for (let i = 0; i < entries.length - 1; i++) {
    const start = Date.parse(entries[i]?.ts ?? "");
    const end = Date.parse(entries[i + 1]?.ts ?? "");
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    if (end - start > gapMs) gaps.push(i);
  }
  return gaps;
}

function sortedEntries(entries: readonly TimelineInput[]): TimelineInput[] {
  return [...entries]
    .filter((entry) => Number.isFinite(Date.parse(entry.ts)))
    .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
}

/** Pass rows in time order, with a gap row wherever the recorder skipped more than 45 minutes. */
export function timelineCaptions(entries: readonly TimelineInput[]): TimelineCaption[] {
  const sorted = sortedEntries(entries);
  const gapAfter = new Set(findTimelineGaps(sorted));
  const rows: TimelineCaption[] = [];
  sorted.forEach((entry, index) => {
    rows.push({
      kind: "pass",
      ts: entry.ts,
      phase: entry.phase,
      share: passRfqShare(entry.samples, entry.rfq),
    });
    if (gapAfter.has(index)) rows.push({ kind: "gap" });
  });
  return rows;
}

function plotBox(): { x: number; y: number; width: number; height: number } {
  return {
    x: TIMELINE_CHART.padLeft,
    y: TIMELINE_CHART.padTop,
    width: TIMELINE_CHART.width - TIMELINE_CHART.padLeft - TIMELINE_CHART.padRight,
    height: TIMELINE_CHART.height - TIMELINE_CHART.padTop - TIMELINE_CHART.padBottom,
  };
}

function yOf(share: number, plot: { y: number; height: number }): number {
  const clamped = Math.min(1, Math.max(0, share));
  return plot.y + (1 - clamped) * plot.height;
}

/**
 * Line chart of RFQ share per pass.
 * `TimelineEntry.sell25k.rfq` is the per-pass RFQ count, so the share is `rfq / samples`.
 * Steps longer than 45 minutes are gap rectangles and are not connected.
 */
export function buildTimelineChart(entries: readonly TimelineInput[]): TimelineChartModel {
  const plot = plotBox();
  const sorted = sortedEntries(entries);
  const empty: TimelineChartModel = {
    width: TIMELINE_CHART.width,
    height: TIMELINE_CHART.height,
    plot,
    bands: [],
    gaps: [],
    points: [],
    segments: [],
    xTicks: [],
    yTicks: [
      { y: yOf(1, plot), label: formatShareTick(1), baseline: "middle" },
      { y: yOf(0.5, plot), label: formatShareTick(0.5), baseline: "middle" },
      { y: yOf(0, plot) - ZERO_TICK_LIFT, label: formatShareTick(0), baseline: "auto" },
    ],
  };
  if (sorted.length === 0) return empty;

  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (first === undefined || last === undefined) return empty;
  const domainStart = Date.parse(first.ts);
  const domainEnd = Date.parse(last.ts);

  const xOf = (ts: number): number => {
    if (sorted.length === 1 || domainEnd === domainStart) return plot.x + plot.width / 2;
    return plot.x + ((ts - domainStart) / (domainEnd - domainStart)) * plot.width;
  };

  const placed = sorted.map((entry) => {
    const share = passRfqShare(entry.samples, entry.rfq);
    const x = xOf(Date.parse(entry.ts));
    return {
      x,
      y: share === null ? null : yOf(share, plot),
      share,
      phase: entry.phase,
      ts: entry.ts,
    };
  });

  const gapAfter = new Set(findTimelineGaps(sorted));
  const bands: TimelineChartModel["bands"] = [];
  const gaps: TimelineChartModel["gaps"] = [];
  const segments: TimelineChartModel["segments"] = [];

  for (let i = 0; i < placed.length - 1; i++) {
    const left = placed[i];
    const right = placed[i + 1];
    if (left === undefined || right === undefined) continue;
    const width = right.x - left.x;
    if (width <= 0) continue;
    if (gapAfter.has(i)) {
      gaps.push({ x: left.x, y: plot.y, width, height: plot.height });
      continue;
    }
    bands.push({ x: left.x, y: plot.y, width, height: plot.height, phase: left.phase });
    if (left.share !== null && right.share !== null && left.y !== null && right.y !== null) {
      segments.push({ x1: left.x, y1: left.y, x2: right.x, y2: right.y });
    }
  }

  const points = placed.flatMap((point) => {
    if (point.share === null || point.y === null) return [];
    return [{ x: point.x, y: point.y, share: point.share, phase: point.phase, ts: point.ts }];
  });

  const tickTimes = xTickTimes(domainStart, domainEnd);
  const xTicks = tickTimes.map((ts, index) => {
    const anchor: ChartAnchor = index === 0 ? "start" : index === tickTimes.length - 1 ? "end" : "middle";
    return { x: xOf(ts), label: `${formatEtAxis(new Date(ts).toISOString())} ET`, anchor };
  });

  return { ...empty, bands, gaps, points, segments, xTicks };
}

/** Radius in chart units of the visible dot drawn for a pass that no line segment touches. */
export const ISOLATED_DOT_RADIUS = 3.5;

/**
 * Points that are not an endpoint of any segment: a single pass, or a pass with a gap or a missing share on both
 * sides. The chart draws a small dot for each, because the line alone would leave them invisible.
 */
export function isolatedPoints(
  model: Pick<TimelineChartModel, "points" | "segments">,
): TimelineChartModel["points"] {
  const same = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
  return model.points.filter(
    (point) =>
      !model.segments.some(
        (segment) =>
          (same(segment.x1, point.x) && same(segment.y1, point.y)) ||
          (same(segment.x2, point.x) && same(segment.y2, point.y)),
      ),
  );
}

function xTickTimes(start: number, end: number): number[] {
  if (end === start) return [start];
  const span = end - start;
  const count = span > 2 * 60 * 60 * 1000 ? 4 : 2;
  const times: number[] = [];
  for (let i = 0; i < count; i++) times.push(start + (span * i) / (count - 1));
  return times;
}
