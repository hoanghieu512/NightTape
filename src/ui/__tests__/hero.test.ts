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
      "At night in OVERNIGHT_CLOSED, 47.78% of tokens get a market-maker quote, down from 71.11% in regular hours.",
    );
  });

  it("says up from when the other phase has a higher RFQ share", () => {
    expect(heroSentence(day, { shareWithRfq: 0.8 }, "WEEKEND")).toBe(
      "At night in WEEKEND, 80.00% of tokens get a market-maker quote, up from 71.11% in regular hours.",
    );
  });

  it("says the same when the formatted percents match", () => {
    expect(heroSentence({ shareWithRfq: 0.7 }, { shareWithRfq: 0.700004 }, "AFTER_HOURS")).toBe(
      "At night in AFTER_HOURS, 70.00% of tokens get a market-maker quote, the same as in regular hours.",
    );
  });

  it("names a non-night phase without calling it night", () => {
    expect(heroSentence(day, { shareWithRfq: 0.1 }, "PRE_MARKET")).toBe(
      "In PRE_MARKET, 10.00% of tokens get a market-maker quote, down from 71.11% in regular hours.",
    );
  });

  it("names a missing side instead of inventing a percent", () => {
    expect(heroSentence(undefined, night, "OVERNIGHT_CLOSED")).toBe(
      "At night in OVERNIGHT_CLOSED, 47.78% of tokens get a market-maker quote. Regular hours have no recorded $25,000 sample.",
    );
    expect(heroSentence(day, undefined, "WEEKEND")).toBe(
      "In regular hours, 71.11% of tokens get a market-maker quote. WEEKEND has no recorded $25,000 sample.",
    );
    expect(heroSentence(undefined, undefined, "OVERNIGHT_CLOSED")).toBe(
      "No $25,000 sell sample is recorded for REGULAR or OVERNIGHT_CLOSED.",
    );
  });

  it("does not use an exclamation mark", () => {
    expect(heroSentence(day, night, "OVERNIGHT_CLOSED").includes("!")).toBe(false);
  });
});
