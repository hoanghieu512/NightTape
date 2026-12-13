import { describe, expect, it } from "vitest";
import {
  NO_USABLE_QUOTE,
  STORY_COST_LIMIT,
  exitCostView,
  fallbackPanels,
  isUsableExitCost,
  phaseLabel,
  pickStoryToken,
  rfqTone,
  storyBarPercent,
  tokenPanels,
  type StoryTokenInput,
} from "../story.ts";

type Cell = { cost: number | null; rfq: number; samples: number };
type Cells = Partial<Record<"REGULAR" | "AFTER_HOURS" | "OVERNIGHT_CLOSED" | "WEEKEND", Cell>>;

function token(symbol: string, cells: Cells, flags: string[] = []): StoryTokenInput {
  const phases: StoryTokenInput["phases"] = {};
  for (const [phase, cell] of Object.entries(cells)) {
    phases[phase] = { "25000": { medianExitCost: cell.cost, rfq: cell.rfq, samples: cell.samples } };
  }
  return { mint: `mint-${symbol}`, tokenSymbol: symbol, underlyingSymbol: symbol.slice(0, 3), flags, phases };
}

const AVGOX_CELLS: Cells = {
  REGULAR: { cost: 0.0009, rfq: 13, samples: 14 },
  AFTER_HOURS: { cost: 0.0081, rfq: 7, samples: 8 },
  OVERNIGHT_CLOSED: { cost: 0.0157, rfq: 0, samples: 5 },
  WEEKEND: { cost: 0.0335, rfq: 0, samples: 15 },
};

/** A qualifying token whose score is `gap` above REGULAR 0.001. */
function withGap(symbol: string, gap: number, extra: Partial<Cells> = {}, flags: string[] = []): StoryTokenInput {
  return token(
    symbol,
    {
      REGULAR: { cost: 0.001, rfq: 10, samples: 10 },
      AFTER_HOURS: { cost: 0.001 + gap, rfq: 5, samples: 10 },
      OVERNIGHT_CLOSED: { cost: 0.001, rfq: 5, samples: 10 },
      WEEKEND: { cost: 0.001, rfq: 5, samples: 10 },
      ...extra,
    },
    flags,
  );
}

describe("pickStoryToken", () => {
  it("picks an AVGOX-like token from a minimal fixture", () => {
    const small = withGap("AAPLX", 0.002);
    const picked = pickStoryToken([small, token("AVGOX", AVGOX_CELLS)]);
    expect(picked).not.toBeNull();
    expect(picked?.tokenSymbol).toBe("AVGOX");
    expect(picked?.worstNightPhase).toBe("WEEKEND");
    expect(picked?.score).toBeCloseTo(0.0326, 10);
    expect(picked?.phases.map((item) => item.phase)).toEqual([
      "REGULAR",
      "AFTER_HOURS",
      "OVERNIGHT_CLOSED",
      "WEEKEND",
    ]);
  });

  it("skips flagged tokens even when their score is highest", () => {
    const flagged = token("ZZZX", AVGOX_CELLS, ["QUOTE_SUSPECT"]);
    expect(pickStoryToken([flagged, withGap("AAPLX", 0.002)])?.tokenSymbol).toBe("AAPLX");
    expect(pickStoryToken([flagged])).toBeNull();
  });

  it("skips tokens whose REGULAR RFQ share is below 0.5 and keeps exactly 0.5", () => {
    const low = token("LOWX", { ...AVGOX_CELLS, REGULAR: { cost: 0.0009, rfq: 6, samples: 14 } });
    const half = token("HALFX", { ...AVGOX_CELLS, REGULAR: { cost: 0.0009, rfq: 7, samples: 14 } });
    expect(pickStoryToken([low, withGap("AAPLX", 0.002)])?.tokenSymbol).toBe("AAPLX");
    expect(pickStoryToken([low, half])?.tokenSymbol).toBe("HALFX");
  });

  it("skips tokens with no REGULAR samples", () => {
    const empty = token("NONEX", { ...AVGOX_CELLS, REGULAR: { cost: 0.0009, rfq: 0, samples: 0 } });
    expect(pickStoryToken([empty])).toBeNull();
  });

  it("skips exit costs outside [-0.10, 0.10] and keeps the edges", () => {
    const tooHigh = token("HIGHX", { ...AVGOX_CELLS, WEEKEND: { cost: 0.11, rfq: 0, samples: 15 } });
    const tooLow = token("LOWCX", { ...AVGOX_CELLS, AFTER_HOURS: { cost: -0.11, rfq: 7, samples: 8 } });
    const edge = token("EDGEX", { ...AVGOX_CELLS, WEEKEND: { cost: 0.1, rfq: 0, samples: 15 } });
    const negativeEdge = token("NEGEX", { ...AVGOX_CELLS, AFTER_HOURS: { cost: -0.1, rfq: 7, samples: 8 } });
    expect(pickStoryToken([tooHigh, tooLow])).toBeNull();
    expect(pickStoryToken([tooHigh, tooLow, edge])?.tokenSymbol).toBe("EDGEX");
    expect(pickStoryToken([tooHigh, negativeEdge])?.tokenSymbol).toBe("NEGEX");
  });

  it("skips tokens with a null median in any phase", () => {
    const hole = token("HOLEX", { ...AVGOX_CELLS, OVERNIGHT_CLOSED: { cost: null, rfq: 0, samples: 0 } });
    expect(pickStoryToken([hole])).toBeNull();
  });

  it("breaks ties by tokenSymbol ascending, whatever the input order", () => {
    const a = withGap("BBBX", 0.01);
    const b = withGap("AAAX", 0.01);
    const c = withGap("CCCX", 0.01);
    expect(pickStoryToken([a, b, c])?.tokenSymbol).toBe("AAAX");
    expect(pickStoryToken([c, a, b])?.tokenSymbol).toBe("AAAX");
    expect(pickStoryToken([b, c, a])?.tokenSymbol).toBe("AAAX");
  });

  it("skips a token with a missing phase", () => {
    const { WEEKEND: _weekend, ...missingWeekend } = AVGOX_CELLS;
    const noPhase = token("GONEX", missingWeekend);
    expect(pickStoryToken([noPhase])).toBeNull();
    expect(pickStoryToken([noPhase, withGap("AAPLX", 0.002)])?.tokenSymbol).toBe("AAPLX");
  });

  it("skips a token that has no $25,000 stats in a phase", () => {
    const odd = token("ODDX", AVGOX_CELLS);
    odd.phases.WEEKEND = { "5000": { medianExitCost: 0.03, rfq: 0, samples: 15 } };
    expect(pickStoryToken([odd])).toBeNull();
  });

  it("returns null when no token qualifies, including an empty list", () => {
    expect(pickStoryToken([])).toBeNull();
    expect(pickStoryToken([token("FLAGX", AVGOX_CELLS, ["MARK_SUSPECT"])])).toBeNull();
  });

  it("picks the worst night phase and scores against REGULAR", () => {
    const picked = pickStoryToken([
      token("MIDX", {
        REGULAR: { cost: 0.002, rfq: 9, samples: 10 },
        AFTER_HOURS: { cost: 0.004, rfq: 5, samples: 10 },
        OVERNIGHT_CLOSED: { cost: 0.02, rfq: 1, samples: 10 },
        WEEKEND: { cost: 0.01, rfq: 2, samples: 10 },
      }),
    ]);
    expect(picked?.worstNightPhase).toBe("OVERNIGHT_CLOSED");
    expect(picked?.score).toBeCloseTo(0.018, 10);
  });
});

describe("storyBarPercent", () => {
  it("is proportional to the scale maximum", () => {
    expect(storyBarPercent(0.0335, 0.0335)).toBe(100);
    expect(storyBarPercent(0.01675, 0.0335)).toBeCloseTo(50, 10);
  });

  it("clamps to 0 to 100 and treats bad input as 0", () => {
    expect(storyBarPercent(0.05, 0.0335)).toBe(100);
    expect(storyBarPercent(-0.01, 0.0335)).toBe(0);
    expect(storyBarPercent(0.01, 0)).toBe(0);
    expect(storyBarPercent(null, 1)).toBe(0);
    expect(storyBarPercent(Number.NaN, 1)).toBe(0);
  });
});

describe("rfqTone", () => {
  it("is teal at 0.5 and above and coral below", () => {
    expect(rfqTone(13, 14)).toBe("rfq");
    expect(rfqTone(7, 14)).toBe("rfq");
    expect(rfqTone(6, 14)).toBe("no-route");
    expect(rfqTone(0, 5)).toBe("no-route");
    expect(rfqTone(0, 0)).toBe("no-route");
  });
});

describe("phaseLabel", () => {
  it("gives a plain title for each band", () => {
    expect(phaseLabel("REGULAR")).toBe("Regular hours");
    expect(phaseLabel("AFTER_HOURS")).toBe("After hours");
    expect(phaseLabel("OVERNIGHT_CLOSED")).toBe("Overnight");
    expect(phaseLabel("WEEKEND")).toBe("Weekend");
    expect(phaseLabel("SOMETHING")).toBe("SOMETHING");
  });
});

describe("tokenPanels", () => {
  const picked = pickStoryToken([token("AVGOX", AVGOX_CELLS)]);

  it("builds four panels with cost, RFQ passes and tone", () => {
    expect(picked).not.toBeNull();
    const panels = tokenPanels(picked as NonNullable<typeof picked>);
    expect(panels.map((panel) => panel.label)).toEqual(["Regular hours", "After hours", "Overnight", "Weekend"]);
    expect(panels.map((panel) => panel.value)).toEqual(["0.09%", "0.81%", "1.57%", "3.35%"]);
    expect(panels.map((panel) => `${panel.detailStrong}${panel.detailRest}`)).toEqual([
      "RFQ 13/14 passes",
      "RFQ 7/8 passes",
      "RFQ 0/5 passes",
      "RFQ 0/15 passes",
    ]);
    expect(panels.map((panel) => panel.tone)).toEqual(["rfq", "rfq", "no-route", "no-route"]);
  });

  it("scales bar heights to the largest cost", () => {
    const panels = tokenPanels(picked as NonNullable<typeof picked>);
    const heights = panels.map((panel) => panel.barPercent);
    expect(heights[3]).toBe(100);
    expect(heights[0]).toBeCloseTo((0.0009 / 0.0335) * 100, 8);
    expect(heights[0]).toBeLessThan(heights[1] as number);
    expect(heights[1]).toBeLessThan(heights[2] as number);
    expect(heights[2]).toBeLessThan(heights[3] as number);
  });
});

describe("fallbackPanels", () => {
  it("uses RFQ share instead of exit cost", () => {
    const panels = fallbackPanels({
      REGULAR: { tokens: 90, shareWithRfq: 0.711111 },
      AFTER_HOURS: { tokens: 90, shareWithRfq: 0.6 },
      OVERNIGHT_CLOSED: { tokens: 90, shareWithRfq: 0.477778 },
      WEEKEND: { tokens: 90, shareWithRfq: 0.466667 },
    });
    expect(panels.map((panel) => panel.value)).toEqual(["71%", "60%", "48%", "47%"]);
    expect(panels.map((panel) => panel.tone)).toEqual(["rfq", "rfq", "no-route", "no-route"]);
    expect(panels[0]?.detailStrong).toBe("RFQ 64/90");
    expect(panels[0]?.barPercent).toBeCloseTo(71.1111, 4);
  });

  it("marks a phase without a sample instead of inventing a number", () => {
    const panels = fallbackPanels({ REGULAR: { tokens: 90, shareWithRfq: 0.7 } });
    expect(panels).toHaveLength(4);
    expect(panels[1]?.value).toBe("-");
    expect(panels[1]?.barPercent).toBe(0);
    expect(panels[1]?.tone).toBe("none");
  });
});

describe("exitCostView", () => {
  it("shares the 10% limit with the story rule", () => {
    expect(STORY_COST_LIMIT).toBe(0.1);
    expect(isUsableExitCost(0.1)).toBe(true);
    expect(isUsableExitCost(-0.1)).toBe(true);
    expect(isUsableExitCost(0.1001)).toBe(false);
    expect(isUsableExitCost(-0.1001)).toBe(false);
    const edge = token("EDGE", {
      REGULAR: { cost: 0.1001, rfq: 10, samples: 10 },
      AFTER_HOURS: { cost: 0.01, rfq: 10, samples: 10 },
      OVERNIGHT_CLOSED: { cost: 0.01, rfq: 10, samples: 10 },
      WEEKEND: { cost: 0.01, rfq: 10, samples: 10 },
    });
    expect(pickStoryToken([edge])).toBeNull();
  });

  it("shows the percent inside the limit", () => {
    expect(exitCostView(0.0335)).toEqual({ text: "3.35%", unusable: false, title: null, ariaLabel: null });
    expect(exitCostView(-0.02)).toMatchObject({ text: "-2.00%", unusable: false });
    expect(exitCostView(0.1)).toMatchObject({ text: "10.00%", unusable: false });
  });

  it("replaces a cost beyond the limit with text and keeps the real value in the title and label", () => {
    expect(exitCostView(0.9969)).toEqual({
      text: NO_USABLE_QUOTE,
      unusable: true,
      title: "Median exit cost 99.69%",
      ariaLabel: "no usable quote, median exit cost 99.69%",
    });
    expect(exitCostView(-0.1001)).toMatchObject({ text: "no usable quote", title: "Median exit cost -10.01%" });
  });

  it("shows a dash when there is no median", () => {
    expect(exitCostView(null)).toEqual({ text: "-", unusable: false, title: null, ariaLabel: null });
    expect(exitCostView(Number.NaN).text).toBe("-");
  });
});
