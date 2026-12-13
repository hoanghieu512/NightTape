import { describe, expect, it } from "vitest";
import { comparisonPhase, heroSentence } from "../hero.ts";
import { isNightPhase } from "../phases.ts";

const day = { shareWithRfq: 0.711111 };
const night = { shareWithRfq: 0.477778 };

describe("isNightPhase", () => {
  it("treats after hours, overnight, and weekend as night", () => {
    expect(isNightPhase("AFTER_HOURS")).toBe(true);
    expect(isNightPhase("OVERNIGHT_CLOSED")).toBe(true);
    expect(isNightPhase("WEEKEND")).toBe(true);
    expect(isNightPhase("REGULAR")).toBe(false);
    expect(isNightPhase("PRE_MARKET")).toBe(false);
  });
});

describe("comparisonPhase", () => {
  const shares = (after: number | null, overnight: number | null, weekend: number | null) => ({
    REGULAR: { shareWithRfq: 0.711 },
    AFTER_HOURS: { shareWithRfq: after },
    OVERNIGHT_CLOSED: { shareWithRfq: overnight },
    WEEKEND: { shareWithRfq: weekend },
  });

  it("returns the committed-data winner, the weekend", () => {
    expect(comparisonPhase(shares(0.7, 0.478, 0.467))).toBe("WEEKEND");
  });

  it("lets each night phase win when it has the lowest share", () => {
    expect(comparisonPhase(shares(0.3, 0.5, 0.6))).toBe("AFTER_HOURS");
    expect(comparisonPhase(shares(0.6, 0.3, 0.5))).toBe("OVERNIGHT_CLOSED");
    expect(comparisonPhase(shares(0.6, 0.5, 0.3))).toBe("WEEKEND");
  });

  it("breaks ties in favour of the weekend, then overnight, then after hours", () => {
    expect(comparisonPhase(shares(0.4, 0.4, 0.4))).toBe("WEEKEND");
    expect(comparisonPhase(shares(0.4, 0.4, 0.9))).toBe("OVERNIGHT_CLOSED");
    expect(comparisonPhase(shares(0.4, 0.9, 0.4))).toBe("WEEKEND");
    expect(comparisonPhase(shares(0.4, 0.9, 0.9))).toBe("AFTER_HOURS");
  });

  it("skips night phases without a finite share", () => {
    expect(comparisonPhase(shares(0.5, null, null))).toBe("AFTER_HOURS");
    expect(comparisonPhase({ OVERNIGHT_CLOSED: { shareWithRfq: 0.5 }, WEEKEND: { shareWithRfq: Number.NaN } })).toBe(
      "OVERNIGHT_CLOSED",
    );
  });

  it("is null when no night phase has a share", () => {
    expect(comparisonPhase({})).toBeNull();
    expect(comparisonPhase(shares(null, null, null))).toBeNull();
    expect(comparisonPhase({ REGULAR: { shareWithRfq: 0.7 } })).toBeNull();
  });

  it("ignores REGULAR and phases that were never recorded as night", () => {
    expect(
      comparisonPhase({
        REGULAR: { shareWithRfq: 0.01 },
        PRE_MARKET: { shareWithRfq: 0.02 },
        MARKET_HOLIDAY: { shareWithRfq: 0.03 },
        UNKNOWN: { shareWithRfq: 0.04 },
        AFTER_HOURS: { shareWithRfq: 0.7 },
      }),
    ).toBe("AFTER_HOURS");
  });
});

describe("heroSentence with a null comparison phase", () => {
  it("shows only the regular-hours share and never a dash", () => {
    const text = heroSentence(day, undefined, null);
    expect(text).toBe(
      "In regular hours, 71% of tokens get a market-maker quote. The comparison period has no recorded $25,000 sample.",
    );
    expect(text).not.toMatch(/(^|\s)-(\s|[.,%]|$)/);
    expect(heroSentence(undefined, undefined, null)).toBe(
      "No $25,000 sell sample is recorded for regular hours or the comparison period.",
    );
  });
});

describe("heroSentence", () => {
  it("says the night share is down from regular hours", () => {
    expect(heroSentence(day, night, "OVERNIGHT_CLOSED")).toBe(
      "Overnight, 48% of tokens get a market-maker quote, down from 71% in regular hours.",
    );
    expect(heroSentence(day, { shareWithRfq: 0.4667 }, "WEEKEND")).toBe(
      "On the weekend, 47% of tokens get a market-maker quote, down from 71% in regular hours.",
    );
  });

  it("says up from when the other phase has a higher RFQ share", () => {
    expect(heroSentence(day, { shareWithRfq: 0.8 }, "AFTER_HOURS")).toBe(
      "After hours, 80% of tokens get a market-maker quote, up from 71% in regular hours.",
    );
  });

  it("says the same when the formatted percents match", () => {
    expect(heroSentence({ shareWithRfq: 0.7 }, { shareWithRfq: 0.700004 }, "AFTER_HOURS")).toBe(
      "After hours, 70% of tokens get a market-maker quote, the same as in regular hours.",
    );
  });

  it("uses plain wording for a non-night phase", () => {
    expect(heroSentence(day, { shareWithRfq: 0.1 }, "PRE_MARKET")).toBe(
      "Pre-market, 10% of tokens get a market-maker quote, down from 71% in regular hours.",
    );
  });

  it("names a missing side instead of inventing a percent", () => {
    expect(heroSentence(undefined, night, "OVERNIGHT_CLOSED")).toBe(
      "Overnight, 48% of tokens get a market-maker quote. Regular hours have no recorded $25,000 sample.",
    );
    expect(heroSentence(day, undefined, "WEEKEND")).toBe(
      "In regular hours, 71% of tokens get a market-maker quote. The comparison period has no recorded $25,000 sample.",
    );
    expect(heroSentence(undefined, undefined, "OVERNIGHT_CLOSED")).toBe(
      "No $25,000 sell sample is recorded for regular hours or the comparison period.",
    );
  });

  it("never prints a raw phase code", () => {
    const codes = ["OVERNIGHT_CLOSED", "AFTER_HOURS", "WEEKEND", "PRE_MARKET", "MARKET_HOLIDAY"];
    for (const code of codes) {
      for (const other of [night, undefined]) {
        expect(heroSentence(day, other, code)).not.toMatch(/[A-Z]+_[A-Z]+/);
      }
    }
  });

  it("does not use an exclamation mark", () => {
    expect(heroSentence(day, night, "OVERNIGHT_CLOSED").includes("!")).toBe(false);
  });
});
