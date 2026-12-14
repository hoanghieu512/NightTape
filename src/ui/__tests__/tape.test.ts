import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { comparisonPhase } from "../hero.ts";
import {
  BAND_LABEL_MIN_PX,
  BAND_LABEL_PX,
  bandLabels,
  bandRuns,
  calloutPlacement,
  edgeBandPhases,
  fullBleedRuns,
  tapeCallouts,
  type BandLabel,
} from "../tape.ts";
import { buildTimelineChart, type TimelineChartModel, type TimelineInput } from "../timeline.ts";

const HALF_HOUR = 30 * 60 * 1000;
const START = Date.parse("2026-12-11T14:30:00Z");

/** One pass every 30 minutes, with the phases and RFQ counts given in order. */
function passes(spec: { phase: string; rfq: number }[]): TimelineInput[] {
  return spec.map((item, index) => ({
    ts: new Date(START + index * HALF_HOUR).toISOString(),
    phase: item.phase,
    samples: 10,
    rfq: item.rfq,
  }));
}

/** Passes at the given minutes after the start. Phases default to REGULAR. Every share is 70%. */
function passesAt(minutes: number[], phases: string[] = []): TimelineInput[] {
  return minutes.map((minute, index) => ({
    ts: new Date(START + minute * 60 * 1000).toISOString(),
    phase: phases[index] ?? "REGULAR",
    samples: 10,
    rfq: 7,
  }));
}

describe("bandRuns", () => {
  it("merges neighbouring bands of the same phase", () => {
    const model = buildTimelineChart(
      passes([
        { phase: "REGULAR", rfq: 7 },
        { phase: "REGULAR", rfq: 7 },
        { phase: "REGULAR", rfq: 7 },
        { phase: "AFTER_HOURS", rfq: 6 },
        { phase: "AFTER_HOURS", rfq: 6 },
      ]),
    );
    const runs = bandRuns(model);
    expect(runs.map((run) => run.phase)).toEqual(["REGULAR", "AFTER_HOURS"]);
    const first = runs[0];
    const second = runs[1];
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect((first?.x ?? 0) + (first?.width ?? 0)).toBeCloseTo(second?.x ?? -1, 6);
  });

  it("starts a new run after a gap", () => {
    const entries = passes([
      { phase: "REGULAR", rfq: 7 },
      { phase: "REGULAR", rfq: 7 },
      { phase: "REGULAR", rfq: 7 },
      { phase: "REGULAR", rfq: 7 },
    ]);
    const third = entries[2];
    const fourth = entries[3];
    if (third === undefined || fourth === undefined) throw new Error("fixture");
    third.ts = new Date(Date.parse(third.ts) + 2 * 60 * 60 * 1000).toISOString();
    fourth.ts = new Date(Date.parse(fourth.ts) + 2 * 60 * 60 * 1000).toISOString();
    const runs = bandRuns(buildTimelineChart(entries));
    expect(runs).toHaveLength(2);
    expect(runs.every((run) => run.phase === "REGULAR")).toBe(true);
  });

  it("is empty without bands", () => {
    expect(bandRuns(buildTimelineChart([]))).toEqual([]);
  });
});

describe("fullBleedRuns", () => {
  const plot = { x: 48, width: 936 };

  it("stretches the first run to the left edge and the last run to the right edge", () => {
    const stretched = fullBleedRuns(
      [
        { phase: "REGULAR", x: 48, width: 400 },
        { phase: "WEEKEND", x: 448, width: 536 },
      ],
      1000,
      plot,
    );
    expect(stretched).toEqual([
      { phase: "REGULAR", x: 0, width: 448 },
      { phase: "WEEKEND", x: 448, width: 552 },
    ]);
  });

  it("does not change its input and handles an empty list", () => {
    const input = [{ phase: "REGULAR", x: 48, width: 400 }];
    fullBleedRuns(input, 1000, plot);
    expect(input).toEqual([{ phase: "REGULAR", x: 48, width: 400 }]);
    expect(fullBleedRuns([], 1000, plot)).toEqual([]);
  });

  it("keeps the first run in place when a gap sits between it and the left plot edge", () => {
    const chart = buildTimelineChart(passesAt([0, 120, 150, 180, 210]));
    expect(chart.gaps).toHaveLength(1);
    const raw = bandRuns(chart);
    const stretched = fullBleedRuns(raw, chart.width, chart.plot);
    const gap = chart.gaps[0];
    expect(gap?.x).toBeCloseTo(chart.plot.x, 6);
    expect(stretched[0]?.x).toBeCloseTo(raw[0]?.x ?? -1, 6);
    expect(stretched[0]?.x ?? 0).toBeGreaterThanOrEqual((gap?.x ?? 0) + (gap?.width ?? 0) - 1e-6);
    // This is also the last run, and it still reaches the right edge of the chart.
    expect((stretched[0]?.x ?? 0) + (stretched[0]?.width ?? 0)).toBeCloseTo(chart.width, 6);
  });

  it("keeps the last run in place when a gap sits between it and the right plot edge", () => {
    const chart = buildTimelineChart(passesAt([0, 30, 60, 90, 210]));
    expect(chart.gaps).toHaveLength(1);
    const raw = bandRuns(chart);
    const stretched = fullBleedRuns(raw, chart.width, chart.plot);
    const rawEnd = (raw[0]?.x ?? 0) + (raw[0]?.width ?? 0);
    const gap = chart.gaps[0];
    expect(gap?.x).toBeCloseTo(rawEnd, 6);
    expect((stretched[0]?.x ?? -1) + (stretched[0]?.width ?? -1)).toBeCloseTo(rawEnd, 6);
    expect(rawEnd).toBeLessThan(chart.plot.x + chart.plot.width - 1);
    // This is also the first run, and it still reaches the left edge of the chart.
    expect(stretched[0]?.x).toBe(0);
  });

  it("stretches an edge run that is within half a unit of the plot edge", () => {
    const stretched = fullBleedRuns(
      [
        { phase: "REGULAR", x: 48.4, width: 400 },
        { phase: "WEEKEND", x: 448.4, width: 535.2 },
      ],
      1000,
      plot,
    );
    expect(stretched[0]?.x).toBe(0);
    expect(stretched[1]).toEqual({ phase: "WEEKEND", x: 448.4, width: 551.6 });
  });
});

describe("edgeBandPhases", () => {
  it("names the band that touches each plot edge", () => {
    const chart = buildTimelineChart(
      passes([
        { phase: "REGULAR", rfq: 7 },
        { phase: "REGULAR", rfq: 7 },
        { phase: "AFTER_HOURS", rfq: 6 },
        { phase: "WEEKEND", rfq: 5 },
        { phase: "WEEKEND", rfq: 5 },
      ]),
    );
    expect(edgeBandPhases(bandRuns(chart), chart.plot)).toEqual({ left: "REGULAR", right: "WEEKEND" });
  });

  it("has no left bleed colour when a gap touches the left edge", () => {
    const chart = buildTimelineChart(passesAt([0, 120, 150, 180, 210], ["REGULAR", "AFTER_HOURS", "AFTER_HOURS", "AFTER_HOURS", "AFTER_HOURS"]));
    const edges = edgeBandPhases(bandRuns(chart), chart.plot);
    expect(edges.left).toBeNull();
    expect(edges.right).toBe("AFTER_HOURS");
  });

  it("has no right bleed colour when a gap touches the right edge", () => {
    const chart = buildTimelineChart(passesAt([0, 30, 60, 90, 210], ["REGULAR", "REGULAR", "REGULAR", "REGULAR", "WEEKEND"]));
    const edges = edgeBandPhases(bandRuns(chart), chart.plot);
    expect(edges.left).toBe("REGULAR");
    expect(edges.right).toBeNull();
  });

  it("is null on both sides without bands", () => {
    expect(edgeBandPhases([], buildTimelineChart([]).plot)).toEqual({ left: null, right: null });
  });
});

describe("tapeCallouts", () => {
  const headline = {
    REGULAR: { shareWithRfq: 0.711111 },
    OVERNIGHT_CLOSED: { shareWithRfq: 0.477778 },
    WEEKEND: { shareWithRfq: 0.466667 },
  };

  it("pins REGULAR and the comparison phase for the weekend", () => {
    expect(tapeCallouts(headline)).toEqual([
      { phase: "REGULAR", value: "71%", label: "with an RFQ quote in regular hours" },
      { phase: "WEEKEND", value: "47%", label: "with an RFQ quote on the weekend" },
    ]);
  });

  it("follows the data, not the clock: another night phase can be the lowest", () => {
    const callouts = tapeCallouts({ ...headline, OVERNIGHT_CLOSED: { shareWithRfq: 0.3 } });
    expect(callouts.map((item) => item.phase)).toEqual(["REGULAR", "OVERNIGHT_CLOSED"]);
    expect(callouts[1]?.value).toBe("30%");
  });

  it("does not change for phases that were never recorded as night", () => {
    const extra = {
      ...headline,
      PRE_MARKET: { shareWithRfq: 0.01 },
      MARKET_HOLIDAY: { shareWithRfq: 0.02 },
      UNKNOWN: { shareWithRfq: 0.03 },
    };
    expect(tapeCallouts(extra)).toEqual(tapeCallouts(headline));
  });

  it("shows only the regular-hours call-out when no night phase has a share", () => {
    expect(tapeCallouts({ REGULAR: headline.REGULAR }).map((item) => item.phase)).toEqual(["REGULAR"]);
    expect(tapeCallouts({ REGULAR: headline.REGULAR, WEEKEND: { shareWithRfq: null } }).map((item) => item.phase)).toEqual([
      "REGULAR",
    ]);
    expect(tapeCallouts({})).toEqual([]);
  });

  it("keeps the label free of raw codes and em dashes", () => {
    for (const item of tapeCallouts(headline)) {
      expect(item.label).not.toMatch(/[A-Z]+_[A-Z]+/);
      expect(item.label.includes("\u2014")).toBe(false);
    }
  });
});

describe("calloutPlacement", () => {
  const spec = [
    ...Array.from({ length: 6 }, () => ({ phase: "REGULAR", rfq: 7 })),
    ...Array.from({ length: 6 }, () => ({ phase: "WEEKEND", rfq: 5 })),
  ];
  const model = buildTimelineChart(passes(spec));

  /** Height of the RFQ line at chart x, or null where the line is not drawn. */
  function lineYAt(chart: TimelineChartModel, x: number): number | null {
    for (const segment of chart.segments) {
      if (x >= segment.x1 - 1e-9 && x <= segment.x2 + 1e-9) {
        const t = segment.x2 === segment.x1 ? 0 : (x - segment.x1) / (segment.x2 - segment.x1);
        return segment.y1 + t * (segment.y2 - segment.y1);
      }
    }
    return null;
  }

  /** Every y of the line and of the points under the callout's horizontal span, in chart units. */
  function ysUnder(chart: TimelineChartModel, placement: NonNullable<ReturnType<typeof calloutPlacement>>): number[] {
    const from = (placement.leftPercent / 100) * chart.width;
    const to = from + (placement.maxWidthPercent / 100) * chart.width;
    const ys: number[] = [];
    for (let step = 0; step <= 200; step++) {
      const y = lineYAt(chart, from + ((to - from) * step) / 200);
      if (y !== null) ys.push(y);
    }
    for (const point of chart.points) if (point.x >= from && point.x <= to) ys.push(point.y);
    return ys;
  }

  /** Callout box top and bottom in chart units, for a callout `heightUnits` tall. */
  function box(chart: TimelineChartModel, placement: NonNullable<ReturnType<typeof calloutPlacement>>, heightUnits: number) {
    const offset = (placement.offsetPercent / 100) * chart.height;
    return placement.edge === "top"
      ? { top: offset, bottom: offset + heightUnits }
      : { top: chart.height - offset - heightUnits, bottom: chart.height - offset };
  }

  function expectClear(chart: TimelineChartModel, phase: string) {
    const placement = calloutPlacement(chart, phase, "with an RFQ quote in regular hours");
    expect(placement).not.toBeNull();
    if (placement === null) return;
    const ys = ysUnder(chart, placement);
    expect(ys.length).toBeGreaterThan(0);
    if (placement.edge === "top") {
      expect(box(chart, placement, 0).top).toBeGreaterThan(Math.max(...ys));
    } else {
      expect(box(chart, placement, 0).bottom).toBeLessThan(Math.min(...ys));
    }
  }

  it("returns null for a phase without a band", () => {
    expect(calloutPlacement(model, "OVERNIGHT_CLOSED")).toBeNull();
  });

  it("insets the callout from the left edge of its band by max(16, 8% of the band width)", () => {
    const run = fullBleedRuns(bandRuns(model), model.width, model.plot).find((item) => item.phase === "WEEKEND");
    const placement = calloutPlacement(model, "WEEKEND");
    expect(run).toBeDefined();
    expect(placement).not.toBeNull();
    const left = ((placement?.leftPercent ?? 0) / 100) * model.width;
    const wanted = Math.max(16, 0.08 * (run?.width ?? 0));
    expect(left - (run?.x ?? 0)).toBeGreaterThanOrEqual(wanted - 1e-6);
    expect(left - (run?.x ?? 0)).toBeLessThan(wanted + 1);
  });

  it("uses 16 units when 8% of the band is smaller, and 8% of the band when that is larger", () => {
    const narrow = buildTimelineChart(
      passes([
        { phase: "REGULAR", rfq: 7 },
        { phase: "REGULAR", rfq: 7 },
        { phase: "WEEKEND", rfq: 5 },
        { phase: "WEEKEND", rfq: 5 },
      ]),
    );
    const run = fullBleedRuns(bandRuns(narrow), narrow.width, narrow.plot).find((item) => item.phase === "REGULAR");
    const placement = calloutPlacement(narrow, "REGULAR");
    expect(0.08 * (run?.width ?? 0)).toBeGreaterThan(16);
    const left = ((placement?.leftPercent ?? 0) / 100) * narrow.width;
    expect(left - narrow.plot.x).toBeCloseTo(0.08 * (run?.width ?? 0), 6);

    const many = buildTimelineChart(
      passes([
        ...Array.from({ length: 3 }, () => ({ phase: "WEEKEND", rfq: 5 })),
        ...Array.from({ length: 8 }, () => ({ phase: "REGULAR", rfq: 5 })),
        ...Array.from({ length: 30 }, () => ({ phase: "AFTER_HOURS", rfq: 5 })),
      ]),
    );
    const small = fullBleedRuns(bandRuns(many), many.width, many.plot).find((item) => item.phase === "REGULAR");
    expect(0.08 * (small?.width ?? 0)).toBeLessThan(16);
    const smallPlacement = calloutPlacement(many, "REGULAR");
    expect(smallPlacement).not.toBeNull();
    const smallLeft = ((smallPlacement?.leftPercent ?? 0) / 100) * many.width;
    expect(smallLeft - (small?.x ?? 0)).toBeCloseTo(16, 6);
  });

  it("pins below a high line, inside the band", () => {
    const placement = calloutPlacement(model, "REGULAR");
    expect(placement).not.toBeNull();
    expect(placement?.edge).toBe("top");
    expect(placement?.leftPercent ?? 0).toBeGreaterThan((model.plot.x / model.width) * 100);
    expect(placement?.maxWidthPercent ?? 0).toBeGreaterThan(0);
    const lineY = (model.points[0]?.y ?? 0) / model.height;
    expect((placement?.offsetPercent ?? 0) / 100).toBeGreaterThan(lineY);
  });

  it("pins above a low line", () => {
    const low = buildTimelineChart(
      passes([
        { phase: "REGULAR", rfq: 1 },
        { phase: "REGULAR", rfq: 1 },
        { phase: "REGULAR", rfq: 1 },
        { phase: "WEEKEND", rfq: 1 },
        { phase: "WEEKEND", rfq: 1 },
      ]),
    );
    const placement = calloutPlacement(low, "WEEKEND");
    expect(placement?.edge).toBe("bottom");
    const lineY = (low.points[0]?.y ?? 0) / low.height;
    expect(100 - (placement?.offsetPercent ?? 0)).toBeLessThan(lineY * 100);
  });

  it("keeps the callout left of the right edge of the chart", () => {
    const placement = calloutPlacement(model, "WEEKEND");
    expect(placement).not.toBeNull();
    expect((placement?.leftPercent ?? 0) + (placement?.maxWidthPercent ?? 0)).toBeCloseTo(100, 6);
  });

  it("clears the line and every point under its span for high, low and middle lines", () => {
    for (const rfq of [9, 7, 5, 3, 1]) {
      const chart = buildTimelineChart(
        passes([
          ...Array.from({ length: 6 }, () => ({ phase: "REGULAR", rfq })),
          ...Array.from({ length: 6 }, () => ({ phase: "WEEKEND", rfq })),
        ]),
      );
      expectClear(chart, "REGULAR");
      expectClear(chart, "WEEKEND");
    }
  });

  it("clears a sloping line and the first point of the neighbouring run on the edge", () => {
    const chart = buildTimelineChart(
      passes([
        { phase: "REGULAR", rfq: 9 },
        { phase: "REGULAR", rfq: 8 },
        { phase: "REGULAR", rfq: 8 },
        { phase: "REGULAR", rfq: 8 },
        { phase: "REGULAR", rfq: 8 },
        { phase: "AFTER_HOURS", rfq: 6 },
        { phase: "AFTER_HOURS", rfq: 6 },
        { phase: "AFTER_HOURS", rfq: 6 },
      ]),
    );
    const placement = calloutPlacement(chart, "REGULAR", "with an RFQ quote in regular hours");
    expect(placement).not.toBeNull();
    const edgePoint = chart.points[5];
    const to = ((placement?.leftPercent ?? 0) / 100) * chart.width + ((placement?.maxWidthPercent ?? 0) / 100) * chart.width;
    expect(edgePoint?.x ?? 0).toBeLessThanOrEqual(to + 1e-6);
    expectClear(chart, "REGULAR");
  });

  it("allows for a label that wraps in a narrow band", () => {
    const chart = buildTimelineChart(
      passes([
        ...Array.from({ length: 30 }, () => ({ phase: "REGULAR", rfq: 5 })),
        ...Array.from({ length: 8 }, () => ({ phase: "WEEKEND", rfq: 5 })),
      ]),
    );
    const short = calloutPlacement(chart, "WEEKEND", "x");
    const long = calloutPlacement(chart, "WEEKEND", "with an RFQ quote on the weekend, 14 get no sell quote");
    expect(short).not.toBeNull();
    expect(long).not.toBeNull();
    expect(short?.edge).toBe("top");
    expect(short?.valueScale).toBe(1);
    expect(long?.valueScale ?? 1).toBeLessThan(short?.valueScale ?? 0);
    expectClear(chart, "WEEKEND");
  });

  it("returns null for a band narrower than 160 CSS pixels at the 1000px canvas", () => {
    const chart = buildTimelineChart(
      passes([
        ...Array.from({ length: 20 }, () => ({ phase: "REGULAR", rfq: 8 })),
        ...Array.from({ length: 4 }, () => ({ phase: "OVERNIGHT_CLOSED", rfq: 8 })),
        ...Array.from({ length: 20 }, () => ({ phase: "WEEKEND", rfq: 8 })),
      ]),
    );
    const run = fullBleedRuns(bandRuns(chart), chart.width, chart.plot).find((item) => item.phase === "OVERNIGHT_CLOSED");
    expect(run?.width ?? 0).toBeLessThan(160);
    expect(calloutPlacement(chart, "OVERNIGHT_CLOSED", "with an RFQ quote overnight")).toBeNull();
    expect(calloutPlacement(chart, "REGULAR", "with an RFQ quote in regular hours")).not.toBeNull();
    expect(calloutPlacement(chart, "WEEKEND", "with an RFQ quote on the weekend")).not.toBeNull();
  });

  it("returns null when the line leaves no room above or below, even at the smallest size", () => {
    const chart = buildTimelineChart(
      passes(Array.from({ length: 10 }, (_, index) => ({ phase: "REGULAR", rfq: index % 2 === 0 ? 0 : 10 }))),
    );
    expect(calloutPlacement(chart, "REGULAR", "with an RFQ quote in regular hours")).toBeNull();
  });

  it("returns null for a deep dip under the span even when the rest of the line is high", () => {
    const chart = buildTimelineChart(
      passes([
        { phase: "REGULAR", rfq: 9 },
        { phase: "REGULAR", rfq: 0 },
        { phase: "REGULAR", rfq: 10 },
        { phase: "REGULAR", rfq: 0 },
        { phase: "REGULAR", rfq: 10 },
      ]),
    );
    expect(calloutPlacement(chart, "REGULAR", "with an RFQ quote in regular hours")).toBeNull();
  });

  it("keeps both call-outs at full size on a chart shaped like the real tape", () => {
    const entries: TimelineInput[] = [];
    let at = START;
    /** One pass per share, 30 minutes apart, except `gapBeforeMin` before the first pass and `gapAt.minutes` before pass `gapAt.index`. */
    const add = (phase: string, shares: number[], gapBeforeMin = 30, gapAt?: { index: number; minutes: number }) => {
      shares.forEach((share, index) => {
        const minutes = index === 0 ? gapBeforeMin : gapAt !== undefined && gapAt.index === index ? gapAt.minutes : 30;
        at += minutes * 60 * 1000;
        entries.push({ ts: new Date(at).toISOString(), phase, samples: 100, rfq: Math.round(share * 100) });
      });
    };
    const flat = (count: number, share: number, dips: Record<number, number> = {}) =>
      Array.from({ length: count }, (_, index) => dips[index] ?? share);

    add("REGULAR", flat(13, 0.71, { 0: 0.51 }), 0);
    add("AFTER_HOURS", [...flat(7, 0.7), 0.2]);
    add("OVERNIGHT_CLOSED", flat(5, 0.48), 30, { index: 4, minutes: 100 });
    add("WEEKEND", flat(15, 0.47, { 2: 0.4, 4: 0.4, 5: 0.43, 13: 0.4 }), 30);
    expect(entries).toHaveLength(41);

    const chart = buildTimelineChart(entries);
    expect(chart.gaps).toHaveLength(1);
    const callouts = tapeCallouts({ REGULAR: { shareWithRfq: 0.71 }, WEEKEND: { shareWithRfq: 0.47 } });
    expect(callouts.map((callout) => callout.label)).toEqual([
      "with an RFQ quote in regular hours",
      "with an RFQ quote on the weekend",
    ]);
    for (const phase of ["REGULAR", "WEEKEND"]) {
      const callout = callouts.find((item) => item.phase === phase);
      expect(callout).toBeDefined();
      const placement = calloutPlacement(chart, phase, callout?.label ?? "");
      expect(placement).not.toBeNull();
      expect(placement?.valueScale).toBe(1);
    }
  });

  it("scales the figure down instead of touching a line that fills the strip", () => {
    const chart = buildTimelineChart(
      passes(Array.from({ length: 10 }, (_, index) => ({ phase: "REGULAR", rfq: index % 2 === 0 ? 3 : 7 }))),
    );
    const placement = calloutPlacement(chart, "REGULAR", "with an RFQ quote in regular hours");
    expect(placement?.valueScale ?? 1).toBeLessThan(1);
    expect(placement?.valueScale ?? 0).toBeGreaterThanOrEqual(0.5);
    expectClear(chart, "REGULAR");
  });
});

describe("committed tape summary", () => {
  const summary = JSON.parse(readFileSync(resolve(process.cwd(), "data/summary/tape-summary.json"), "utf8")) as {
    headline: Record<string, { shareWithRfq: number | null }>;
    timeline: { ts: string; phase: string; sell25k: { samples: number; rfq: number } }[];
  };

  it("keeps the weekend as the comparison phase and the two call-outs the page shows today", () => {
    expect(comparisonPhase(summary.headline)).toBe("WEEKEND");
    expect(tapeCallouts(summary.headline)).toEqual([
      { phase: "REGULAR", value: "71%", label: "with an RFQ quote in regular hours" },
      { phase: "WEEKEND", value: "48%", label: "with an RFQ quote on the weekend" },
    ]);
  });

  it("places the weekend call-out on the real timeline", () => {
    const chart = buildTimelineChart(
      summary.timeline.map((entry) => ({
        ts: entry.ts,
        phase: entry.phase,
        samples: entry.sell25k.samples,
        rfq: entry.sell25k.rfq,
      })),
    );
    const weekend = tapeCallouts(summary.headline).find((callout) => callout.phase === "WEEKEND");
    expect(weekend).toBeDefined();
    expect(calloutPlacement(chart, "WEEKEND", weekend!.label)).not.toBeNull();
  });
});

describe("bandLabels", () => {
  /** Passes every 30 minutes with `gapAfter` extra minutes before the passes listed in `late`. */
  function labelled(spec: { phase: string; late?: number }[]) {
    let at = START;
    const entries: TimelineInput[] = spec.map((item, index) => {
      if (index > 0) at += HALF_HOUR + (item.late ?? 0) * 60 * 1000;
      return { ts: new Date(at).toISOString(), phase: item.phase, samples: 10, rfq: 5 };
    });
    const chart = buildTimelineChart(entries);
    const runs = fullBleedRuns(bandRuns(chart), chart.width, chart.plot);
    return { chart, runs, labels: bandLabels(runs, chart.width, chart.plot.x) };
  }

  function expectNoOverlap(labels: BandLabel[], chartWidth: number) {
    const sorted = [...labels].sort((a, b) => a.x - b.x);
    sorted.forEach((label, index) => {
      expect(label.x).toBeGreaterThanOrEqual(0);
      expect(label.x + label.width).toBeLessThanOrEqual(chartWidth);
      const next = sorted[index + 1];
      if (next !== undefined) expect(label.x + label.width).toBeLessThan(next.x);
    });
  }

  it("labels the overnight band when a gap splits it into two short runs", () => {
    const { chart, runs, labels } = labelled([
      ...Array.from({ length: 8 }, () => ({ phase: "REGULAR" })),
      ...Array.from({ length: 4 }, () => ({ phase: "AFTER_HOURS" })),
      { phase: "OVERNIGHT_CLOSED" },
      { phase: "OVERNIGHT_CLOSED" },
      { phase: "OVERNIGHT_CLOSED" },
      { phase: "OVERNIGHT_CLOSED", late: 120 },
      { phase: "OVERNIGHT_CLOSED" },
      ...Array.from({ length: 14 }, () => ({ phase: "WEEKEND" })),
    ]);
    const overnightRuns = runs.filter((run) => run.phase === "OVERNIGHT_CLOSED");
    expect(overnightRuns).toHaveLength(2);
    for (const run of overnightRuns) expect(run.width / chart.width).toBeLessThan(0.08);
    expect(labels.map((label) => label.text).sort()).toEqual(
      ["After hours", "Overnight", "Regular hours", "Weekend"].sort(),
    );
    const overnight = labels.find((label) => label.phase === "OVERNIGHT_CLOSED");
    expect(overnight).toBeDefined();
    const widest = overnightRuns.reduce((a, b) => (b.width > a.width ? b : a));
    expect(overnight?.x ?? 0).toBeGreaterThanOrEqual(widest.x);
    expect(overnight?.x ?? 0).toBeLessThan(widest.x + widest.width);
  });

  it("keeps every label at 12px or more and free of overlap, even on narrow runs", () => {
    const { chart, labels } = labelled([
      ...Array.from({ length: 3 }, () => ({ phase: "REGULAR" })),
      ...Array.from({ length: 2 }, () => ({ phase: "AFTER_HOURS" })),
      ...Array.from({ length: 2 }, () => ({ phase: "OVERNIGHT_CLOSED" })),
      ...Array.from({ length: 60 }, () => ({ phase: "WEEKEND" })),
    ]);
    expect(labels).toHaveLength(4);
    for (const label of labels) expect(label.fontSize).toBeGreaterThanOrEqual(BAND_LABEL_MIN_PX);
    expectNoOverlap(labels, chart.width);
  });

  it("uses the full size when the run is wide", () => {
    const { labels } = labelled(Array.from({ length: 12 }, () => ({ phase: "REGULAR" })));
    expect(labels).toHaveLength(1);
    expect(labels[0]?.fontSize).toBe(BAND_LABEL_PX);
  });

  it("labels a phase once, on its widest stretch", () => {
    const { runs, labels } = labelled([
      ...Array.from({ length: 3 }, () => ({ phase: "REGULAR" })),
      ...Array.from({ length: 3 }, () => ({ phase: "WEEKEND" })),
      ...Array.from({ length: 10 }, () => ({ phase: "REGULAR" })),
    ]);
    const regular = labels.filter((label) => label.phase === "REGULAR");
    expect(regular).toHaveLength(1);
    const widest = runs.filter((run) => run.phase === "REGULAR").reduce((a, b) => (b.width > a.width ? b : a));
    expect(regular[0]?.x ?? 0).toBeGreaterThanOrEqual(widest.x);
  });

  it("merges runs that a gap separates when it picks the widest stretch", () => {
    const runs = [
      { phase: "WEEKEND", x: 0, width: 100 },
      { phase: "AFTER_HOURS", x: 100, width: 100 },
      { phase: "WEEKEND", x: 300, width: 60 },
      { phase: "WEEKEND", x: 420, width: 60 },
    ];
    const weekend = bandLabels(runs, 1000, 48).find((label) => label.phase === "WEEKEND");
    expect(weekend?.x ?? 0).toBeGreaterThanOrEqual(300);
  });

  it("returns no labels without runs and honours a custom text", () => {
    expect(bandLabels([], 1000, 48)).toEqual([]);
    const [label] = bandLabels([{ phase: "REGULAR", x: 0, width: 500 }], 1000, 48, () => "Day");
    expect(label?.text).toBe("Day");
  });
});
