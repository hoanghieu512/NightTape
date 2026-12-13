import { describe, expect, it } from "vitest";
import {
  TIMELINE_CHART,
  TIMELINE_GAP_MS,
  TIMELINE_SUMMARY,
  buildTimelineChart,
  findTimelineGaps,
  isolatedPoints,
  ISOLATED_DOT_RADIUS,
  passRfqShare,
  timelineCaptions,
  type TimelineInput,
} from "../timeline.ts";

const START = "2026-12-12T15:00:00.000Z";

function at(offsetMs: number): string {
  return new Date(Date.parse(START) + offsetMs).toISOString();
}

function point(offsetMs: number, rfq: number, samples = 4, phase = "REGULAR"): TimelineInput {
  return { ts: at(offsetMs), phase, samples, rfq };
}

describe("passRfqShare", () => {
  it("divides RFQ quotes by samples and rejects an empty or missing sample count", () => {
    expect(passRfqShare(10, 4)).toBe(0.4);
    expect(passRfqShare(10, 0)).toBe(0);
    expect(passRfqShare(0, 0)).toBeNull();
    expect(passRfqShare(undefined, 3)).toBeNull();
    expect(passRfqShare(10, -1)).toBeNull();
    expect(passRfqShare(Number.NaN, 1)).toBeNull();
  });

  it("stays below 100% when a bucket holds two passes (90 tokens, 180 samples, 91 rfq)", () => {
    expect(passRfqShare(180, 91)).toBeCloseTo(0.5056, 4);
  });
});

describe("findTimelineGaps", () => {
  it("marks only spaces longer than 45 minutes", () => {
    const plus30 = at(30 * 60 * 1000);
    const plus45 = at(TIMELINE_GAP_MS);
    const plusJustOver = at(TIMELINE_GAP_MS + 1);
    expect(findTimelineGaps([{ ts: START }, { ts: plus30 }])).toEqual([]);
    expect(findTimelineGaps([{ ts: START }, { ts: plus45 }])).toEqual([]);
    expect(findTimelineGaps([{ ts: START }, { ts: plusJustOver }])).toEqual([0]);
  });

  it("returns each break in a longer list and skips an unreadable timestamp", () => {
    const entries = [
      { ts: START },
      { ts: at(46 * 60 * 1000) },
      { ts: at(70 * 60 * 1000) },
      { ts: at(130 * 60 * 1000) },
    ];
    expect(findTimelineGaps(entries)).toEqual([0, 2]);
    expect(findTimelineGaps([{ ts: "nope" }, { ts: START }])).toEqual([]);
  });
});

describe("timelineCaptions", () => {
  it("inserts a gap row and does not invent a pass inside it", () => {
    const rows = timelineCaptions([
      point(60 * 60 * 1000, 1, 4, "AFTER_HOURS"),
      point(0, 4, 4, "REGULAR"),
    ]);
    expect(rows.map((row) => row.kind)).toEqual(["pass", "gap", "pass"]);
    expect(rows[0]).toMatchObject({ kind: "pass", phase: "REGULAR", share: 1 });
    expect(rows[2]).toMatchObject({ kind: "pass", phase: "AFTER_HOURS", share: 0.25 });
  });
});

describe("buildTimelineChart", () => {
  const plotHeight = TIMELINE_CHART.height - TIMELINE_CHART.padTop - TIMELINE_CHART.padBottom;

  it("connects passes 30 minutes apart and maps 100% to the top", () => {
    const model = buildTimelineChart([point(0, 4), point(30 * 60 * 1000, 0)]);
    expect(model.segments).toHaveLength(1);
    expect(model.gaps).toHaveLength(0);
    expect(model.points).toHaveLength(2);
    expect(model.points[0]?.y).toBe(TIMELINE_CHART.padTop);
    expect(model.points[1]?.y).toBe(TIMELINE_CHART.padTop + plotHeight);
    expect(model.points[1]?.x).toBeGreaterThan(model.points[0]?.x ?? 0);
    expect(model.segments[0]?.x1).toBe(model.points[0]?.x);
    expect(model.segments[0]?.x2).toBe(model.points[1]?.x);
  });

  it("breaks the line when passes are more than 45 minutes apart", () => {
    const model = buildTimelineChart([
      point(0, 2, 4, "REGULAR"),
      point(46 * 60 * 1000, 1, 4, "OVERNIGHT_CLOSED"),
    ]);
    expect(model.segments).toHaveLength(0);
    expect(model.gaps).toHaveLength(1);
    expect(model.gaps[0]?.width).toBeGreaterThan(0);
    expect(model.bands).toHaveLength(0);
    expect(model.points).toHaveLength(2);
  });

  it("keeps the close step and drops the segment across a later gap", () => {
    const model = buildTimelineChart([
      point(0, 4),
      point(30 * 60 * 1000, 2),
      point(30 * 60 * 1000 + 46 * 60 * 1000, 1, 4, "WEEKEND"),
    ]);
    expect(model.segments).toHaveLength(1);
    expect(model.gaps).toHaveLength(1);
  });

  it("does not connect across a pass with no tokens", () => {
    const model = buildTimelineChart([point(0, 4), point(30 * 60 * 1000, 0, 0), point(60 * 60 * 1000, 1)]);
    expect(model.segments).toHaveLength(0);
    expect(model.gaps).toHaveLength(0);
    expect(model.points).toHaveLength(2);
  });

  it("sorts by time and labels the axis in ET", () => {
    const model = buildTimelineChart([
      { ts: "2026-12-12T15:44:00.000Z", phase: "AFTER_HOURS", samples: 2, rfq: 1 },
      { ts: "2026-12-12T15:14:00.000Z", phase: "REGULAR", samples: 2, rfq: 2 },
    ]);
    expect(model.points[0]?.x).toBeLessThan(model.points[1]?.x ?? 0);
    expect(model.bands[0]?.phase).toBe("REGULAR");
    expect(model.segments).toHaveLength(1);
    expect(model.xTicks[0]?.label).toBe("12 Dec 10:14 ET");
    expect(model.xTicks[0]?.anchor).toBe("start");
    expect(model.xTicks[model.xTicks.length - 1]?.label).toBe("12 Dec 10:44 ET");
    expect(model.xTicks[model.xTicks.length - 1]?.anchor).toBe("end");
  });

  it("returns no points for an empty list or an unreadable timestamp", () => {
    expect(buildTimelineChart([]).points).toEqual([]);
    expect(buildTimelineChart([{ ts: "nope", phase: "REGULAR", samples: 1, rfq: 1 }]).points).toEqual([]);
    expect(buildTimelineChart([]).yTicks.map((tick) => tick.label)).toEqual(["100%", "50%", "0%"]);
  });

  it("keeps the 0% label above the strip bottom with an alphabetic baseline", () => {
    const model = buildTimelineChart([]);
    const bottom = model.plot.y + model.plot.height;
    const [top, mid, zero] = model.yTicks;
    expect(top?.baseline).toBe("middle");
    expect(mid?.baseline).toBe("middle");
    expect(top?.y).toBe(model.plot.y);
    expect(zero?.baseline).toBe("auto");
    expect(zero?.y).toBeLessThanOrEqual(bottom - 4);
  });
});

describe("TIMELINE_SUMMARY", () => {
  it("names the RFQ share, the 45 minute break, and the session bands in plain words", () => {
    expect(TIMELINE_SUMMARY.startsWith("Share of $25,000 sell quotes filled by an RFQ market maker on each pass")).toBe(true);
    expect(TIMELINE_SUMMARY.includes("RFQ")).toBe(true);
    expect(TIMELINE_SUMMARY.includes("45 minutes")).toBe(true);
    expect(TIMELINE_SUMMARY.endsWith("Background bands are Regular hours, After hours, Overnight, and Weekend.")).toBe(true);
    expect(TIMELINE_SUMMARY).not.toMatch(/REGULAR|AFTER_HOURS|OVERNIGHT_CLOSED|WEEKEND/);
    expect(TIMELINE_SUMMARY.includes("!")).toBe(false);
  });
});

describe("isolatedPoints", () => {
  const MIN = 60 * 1000;

  it("lists the only pass of a single-pass timeline", () => {
    const model = buildTimelineChart([point(0, 3)]);
    expect(model.points).toHaveLength(1);
    expect(model.segments).toHaveLength(0);
    expect(isolatedPoints(model)).toEqual(model.points);
  });

  it("lists a pass between two gaps and no pass that a segment touches", () => {
    const model = buildTimelineChart([
      point(0, 3),
      point(30 * MIN, 3),
      point(150 * MIN, 4),
      point(270 * MIN, 5),
      point(300 * MIN, 5),
    ]);
    expect(model.gaps).toHaveLength(2);
    const isolated = isolatedPoints(model);
    expect(isolated.map((item) => item.ts)).toEqual([at(150 * MIN)]);
  });

  it("lists a pass whose neighbours have no share", () => {
    const model = buildTimelineChart([point(0, 3), point(30 * MIN, 0, 0), point(60 * MIN, 3), point(90 * MIN, 3)]);
    expect(isolatedPoints(model).map((item) => item.ts)).toEqual([at(0)]);
  });

  it("is empty for a connected line and for no data", () => {
    expect(isolatedPoints(buildTimelineChart([point(0, 3), point(30 * MIN, 4), point(60 * MIN, 2)]))).toEqual([]);
    expect(isolatedPoints(buildTimelineChart([]))).toEqual([]);
  });

  it("draws the dot at 3.5 chart units", () => {
    expect(ISOLATED_DOT_RADIUS).toBe(3.5);
  });
});
