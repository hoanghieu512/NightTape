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
  it("uses overnight when the current phase is regular, otherwise the current phase", () => {
    expect(comparisonPhase("REGULAR")).toBe("OVERNIGHT_CLOSED");
    expect(comparisonPhase("AFTER_HOURS")).toBe("AFTER_HOURS");
    expect(comparisonPhase("OVERNIGHT_CLOSED")).toBe("OVERNIGHT_CLOSED");
    expect(comparisonPhase("WEEKEND")).toBe("WEEKEND");
    expect(comparisonPhase("PRE_MARKET")).toBe("PRE_MARKET");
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
