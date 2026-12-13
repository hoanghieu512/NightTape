import { describe, expect, it } from "vitest";
import { READOUT_HINT, isStepKey, nearestPassIndex, readoutText, stepPassIndex } from "../readout.ts";

describe("nearestPassIndex", () => {
  const xs = [48, 200, 500, 984];

  it("picks the pass closest to the pointer", () => {
    expect(nearestPassIndex(xs, 0, 1000)).toBe(0);
    expect(nearestPassIndex(xs, 0.19, 1000)).toBe(1);
    expect(nearestPassIndex(xs, 0.45, 1000)).toBe(2);
    expect(nearestPassIndex(xs, 1, 1000)).toBe(3);
  });

  it("clamps a pointer outside the box", () => {
    expect(nearestPassIndex(xs, -0.5, 1000)).toBe(0);
    expect(nearestPassIndex(xs, 3, 1000)).toBe(3);
  });

  it("returns null without passes or with a bad fraction", () => {
    expect(nearestPassIndex([], 0.5, 1000)).toBeNull();
    expect(nearestPassIndex(xs, Number.NaN, 1000)).toBeNull();
  });

  it("gives ties to the earlier pass", () => {
    expect(nearestPassIndex([100, 300], 0.2, 1000)).toBe(0);
  });
});

describe("stepPassIndex", () => {
  it("moves one pass and clamps at both ends", () => {
    expect(stepPassIndex(2, 5, "ArrowRight")).toBe(3);
    expect(stepPassIndex(4, 5, "ArrowRight")).toBe(4);
    expect(stepPassIndex(2, 5, "ArrowLeft")).toBe(1);
    expect(stepPassIndex(0, 5, "ArrowLeft")).toBe(0);
  });

  it("jumps with Home and End", () => {
    expect(stepPassIndex(3, 5, "Home")).toBe(0);
    expect(stepPassIndex(1, 5, "End")).toBe(4);
  });

  it("starts at an end when nothing is active", () => {
    expect(stepPassIndex(null, 5, "ArrowRight")).toBe(0);
    expect(stepPassIndex(null, 5, "ArrowLeft")).toBe(4);
    expect(stepPassIndex(null, 5, "End")).toBe(4);
  });

  it("ignores other keys and empty lists", () => {
    expect(stepPassIndex(2, 5, "a")).toBe(2);
    expect(stepPassIndex(null, 5, "a")).toBeNull();
    expect(stepPassIndex(0, 0, "ArrowRight")).toBeNull();
  });

  it("knows which keys it handles", () => {
    expect(isStepKey("Home")).toBe(true);
    expect(isStepKey("Tab")).toBe(false);
  });
});

describe("readoutText", () => {
  it("shows the hint when nothing is active", () => {
    expect(readoutText(null)).toBe(READOUT_HINT);
    expect(READOUT_HINT).toBe("Hover or use arrow keys to read a pass.");
  });

  it("joins the stamp, plain phase name and share", () => {
    const text = readoutText({ ts: "2026-12-12T02:20:00.000Z", phase: "AFTER_HOURS", share: 0.62 });
    expect(text).toBe("11 Dec 21:20 ET, After hours, RFQ 62%");
    expect(text).not.toContain("AFTER_HOURS");
  });

  it("says no data when the share is null", () => {
    expect(readoutText({ ts: "2026-12-12T02:20:00.000Z", phase: "AFTER_HOURS", share: null })).toContain("RFQ no data");
  });
});
