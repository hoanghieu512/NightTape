import { describe, expect, it } from "vitest";
import { pickStoryToken } from "../story.ts";
import {
  NO_SUMMARY_HEADLINE,
  RULE_CAPTION_TOKEN,
  TAPE_HEADING,
  fallbackHeadlineParts,
  noQuoteCount,
  partsToText,
  ruleCaption,
  sourceLine,
  storyHeadlineParts,
  tapeCaption,
  tokenSentenceParts,
} from "../storyCopy.ts";

const EM_DASH = "\u2014";

const headline = {
  REGULAR: { tokens: 90, shareWithRfq: 0.711111, shareWithNoOkQuote: 0.04 },
  AFTER_HOURS: { tokens: 90, shareWithRfq: 0.6, shareWithNoOkQuote: 0.08 },
  OVERNIGHT_CLOSED: { tokens: 90, shareWithRfq: 0.477778, shareWithNoOkQuote: 0.155556 },
  WEEKEND: { tokens: 90, shareWithRfq: 0.466667, shareWithNoOkQuote: 0.16 },
};

/** The same data plus phases that were never recorded as night. They must change nothing. */
const withPreMarket = {
  ...headline,
  PRE_MARKET: { tokens: 90, shareWithRfq: 0.01, shareWithNoOkQuote: 0.9 },
  MARKET_HOLIDAY: { tokens: 90, shareWithRfq: 0.02, shareWithNoOkQuote: 0.9 },
  UNKNOWN: { tokens: 90, shareWithRfq: 0.03, shareWithNoOkQuote: 0.9 },
};

function avgox() {
  const cell = (cost: number, rfq: number, samples: number) => ({ "25000": { medianExitCost: cost, rfq, samples } });
  const picked = pickStoryToken([
    {
      mint: "m",
      tokenSymbol: "AVGOX",
      underlyingSymbol: "AVGO",
      flags: [],
      phases: {
        REGULAR: cell(0.0009, 13, 14),
        AFTER_HOURS: cell(0.0081, 7, 8),
        OVERNIGHT_CLOSED: cell(0.0157, 0, 5),
        WEEKEND: cell(0.0335, 0, 15),
      },
    },
  ]);
  if (picked === null) throw new Error("fixture must qualify");
  return picked;
}

function allCopy(): string[] {
  const token = avgox();
  return [
    partsToText(storyHeadlineParts(token)),
    partsToText(fallbackHeadlineParts(headline)),
    partsToText(fallbackHeadlineParts(withPreMarket)),
    partsToText(fallbackHeadlineParts({ REGULAR: headline.REGULAR })),
    partsToText(fallbackHeadlineParts({})),
    partsToText(tokenSentenceParts(headline, 90)),
    partsToText(tokenSentenceParts(withPreMarket, 90)),
    partsToText(tokenSentenceParts({ REGULAR: headline.REGULAR }, 90)),
    partsToText(tokenSentenceParts({}, 90)),
    ruleCaption("token", 90),
    ruleCaption("fallback", 90),
    sourceLine("2026-12-11T14:50:00Z", "2026-12-12T12:07:00Z", 41),
    tapeCaption(90, 41),
    TAPE_HEADING,
    NO_SUMMARY_HEADLINE,
  ];
}

describe("storyHeadlineParts", () => {
  it("states the regular and worst night exit cost for the story token", () => {
    expect(partsToText(storyHeadlineParts(avgox()))).toBe(
      "Selling $25k of AVGOX cost 0.09% in regular hours. On the weekend it cost 3.35%.",
    );
  });

  it("marks only the two costs as numbers", () => {
    const nums = storyHeadlineParts(avgox())
      .filter((part) => part.num === true)
      .map((part) => part.text);
    expect(nums).toEqual(["0.09%", "3.35%"]);
  });

  it("uses plain wording for an overnight worst phase", () => {
    const cell = (cost: number) => ({ "25000": { medianExitCost: cost, rfq: 9, samples: 10 } });
    const picked = pickStoryToken([
      {
        mint: "m",
        tokenSymbol: "NIGHTX",
        underlyingSymbol: "NIGHT",
        flags: [],
        phases: {
          REGULAR: cell(0.001),
          AFTER_HOURS: cell(0.002),
          OVERNIGHT_CLOSED: cell(0.02),
          WEEKEND: cell(0.01),
        },
      },
    ]);
    expect(picked).not.toBeNull();
    expect(partsToText(storyHeadlineParts(picked as NonNullable<typeof picked>))).toBe(
      "Selling $25k of NIGHTX cost 0.10% in regular hours. Overnight it cost 2.00%.",
    );
  });
});

describe("fallbackHeadlineParts", () => {
  it("compares the RFQ share of regular hours with the lowest night phase", () => {
    expect(partsToText(fallbackHeadlineParts(headline))).toBe(
      "For a $25k sell, 71% of tokens get a market-maker quote in regular hours. On the weekend, 47% do.",
    );
  });

  it("does not change for phases that were never recorded as night", () => {
    expect(partsToText(fallbackHeadlineParts(withPreMarket))).toBe(partsToText(fallbackHeadlineParts(headline)));
  });

  it("follows the data: another night phase can be the lowest", () => {
    const low = { ...headline, AFTER_HOURS: { tokens: 90, shareWithRfq: 0.3 } };
    expect(partsToText(fallbackHeadlineParts(low))).toBe(
      "For a $25k sell, 71% of tokens get a market-maker quote in regular hours. After hours, 30% do.",
    );
  });

  it("shows only the regular-hours share when no night phase has one, with no dash", () => {
    const text = partsToText(fallbackHeadlineParts({ REGULAR: headline.REGULAR }));
    expect(text).toBe("For a $25k sell, 71% of tokens get a market-maker quote in regular hours.");
    expect(text).not.toMatch(/(^|\s)-(\s|[.,%]|$)/);
  });

  it("shows only the night share when regular hours have none", () => {
    expect(partsToText(fallbackHeadlineParts({ WEEKEND: headline.WEEKEND }))).toBe(
      "For a $25k sell, 47% of tokens get a market-maker quote on the weekend.",
    );
  });

  it("says no sample is recorded when nothing is available", () => {
    expect(partsToText(fallbackHeadlineParts({}))).toBe("No $25k sell sample is recorded yet.");
  });
});

describe("noQuoteCount", () => {
  it("rounds share times tokens", () => {
    expect(noQuoteCount({ tokens: 90, shareWithNoOkQuote: 0.16 })).toBe(14);
    expect(noQuoteCount({ tokens: 90, shareWithNoOkQuote: 0.04 })).toBe(4);
  });

  it("is null when either side is missing", () => {
    expect(noQuoteCount(undefined)).toBeNull();
    expect(noQuoteCount({ tokens: 90, shareWithNoOkQuote: null })).toBeNull();
    expect(noQuoteCount({ shareWithNoOkQuote: 0.1 })).toBeNull();
  });
});

describe("tokenSentenceParts", () => {
  it("writes the 90-token sentence with formatted shares and the no-quote count", () => {
    expect(partsToText(tokenSentenceParts(headline, 90))).toBe(
      "Not just one token. Across all 90, a market-maker quote drops from 71% of tokens in regular hours to 47% on the weekend, and 14 get no sell quote.",
    );
  });

  it("does not change for phases that were never recorded as night", () => {
    expect(partsToText(tokenSentenceParts(withPreMarket, 90))).toBe(partsToText(tokenSentenceParts(headline, 90)));
  });

  it("compares with the lowest night phase, whichever it is", () => {
    const overnightLowest = {
      ...headline,
      OVERNIGHT_CLOSED: { tokens: 90, shareWithRfq: 0.3, shareWithNoOkQuote: 0.155556 },
    };
    expect(partsToText(tokenSentenceParts(overnightLowest, 90))).toBe(
      "Not just one token. Across all 90, a market-maker quote drops from 71% of tokens in regular hours to 30% overnight, and 14 get no sell quote.",
    );
  });

  it("marks the three figures as numbers", () => {
    const nums = tokenSentenceParts(headline, 90)
      .filter((part) => part.num === true)
      .map((part) => part.text);
    expect(nums).toEqual(["71%", "47%", "14"]);
  });

  it("says rises from when the share goes up", () => {
    const up = { REGULAR: headline.REGULAR, WEEKEND: { tokens: 90, shareWithRfq: 0.9, shareWithNoOkQuote: 0 } };
    const text = partsToText(tokenSentenceParts(up, 90));
    expect(text).toContain("rises from 71%");
    expect(text).not.toContain("drops");
    expect(text).toContain("to 90% on the weekend");
    expect(text).toContain("all of them still get a sell quote");
  });

  it("says drops from when the whole percent is lower", () => {
    const text = partsToText(tokenSentenceParts(headline, 90));
    expect(text).toContain("drops from 71%");
    expect(text).not.toContain("rises");
  });

  it("says stays at when the formatted percents are equal, even if the raw shares differ", () => {
    const same = {
      REGULAR: { tokens: 90, shareWithRfq: 0.704, shareWithNoOkQuote: 0.04 },
      WEEKEND: { tokens: 90, shareWithRfq: 0.701, shareWithNoOkQuote: 0.1 },
    };
    const text = partsToText(tokenSentenceParts(same, 90));
    expect(text).toBe(
      "Not just one token. Across all 90, a market-maker quote stays at 70% of tokens in regular hours and on the weekend, and 9 get no sell quote.",
    );
    expect(text).not.toMatch(/drops|rises/);
    const nums = tokenSentenceParts(same, 90)
      .filter((part) => part.num === true)
      .map((part) => part.text);
    expect(nums).toEqual(["70%", "9"]);
    const higher = {
      REGULAR: { tokens: 90, shareWithRfq: 0.706, shareWithNoOkQuote: 0.04 },
      WEEKEND: { tokens: 90, shareWithRfq: 0.709, shareWithNoOkQuote: 0.1 },
    };
    expect(partsToText(tokenSentenceParts(higher, 90))).toContain("stays at 71%");
  });

  it("uses the singular for one token", () => {
    const one = { ...headline, WEEKEND: { tokens: 90, shareWithRfq: 0.4, shareWithNoOkQuote: 0.011 } };
    expect(partsToText(tokenSentenceParts(one, 90))).toMatch(/, and 1 gets no sell quote\.$/);
  });

  it("gives only the regular-hours share when no night phase has one, with no dash", () => {
    const text = partsToText(tokenSentenceParts({ REGULAR: headline.REGULAR }, 90));
    expect(text).toBe("Not just one token. Across all 90, a market-maker quote reaches 71% of tokens in regular hours.");
    expect(text).not.toMatch(/(^|\s)-(\s|[.,%]|$)/);
  });

  it("names missing data instead of inventing numbers", () => {
    expect(partsToText(tokenSentenceParts({}, 90))).toBe(
      "Not just one token. Across all 90, the recorded $25,000 sample is incomplete for regular hours or the comparison period.",
    );
  });
});

describe("ruleCaption", () => {
  it("states the rule in one plain line", () => {
    expect(ruleCaption("token", 90)).toBe(RULE_CAPTION_TOKEN);
    expect(RULE_CAPTION_TOKEN).toBe(
      "Picked by rule: the unflagged token with the largest rise in exit cost from regular hours to the night, at\u00a0$25,000. RFQ means a market maker quoted the sale directly.",
    );
  });

  it("defines RFQ once in plain words and keeps $25,000. with the word before it", () => {
    expect(ruleCaption("token", 90).match(/RFQ means/g)).toHaveLength(1);
    expect(ruleCaption("fallback", 90).match(/RFQ means/g)).toHaveLength(1);
    expect(ruleCaption("token", 90)).toContain("at\u00a0$25,000.");
  });

  it("explains the fallback", () => {
    expect(ruleCaption("fallback", 90)).toContain("all 90 tokens");
  });
});

describe("sourceLine", () => {
  it("names the sources, the cadence, the range and the pass count", () => {
    expect(sourceLine("2026-12-11T14:50:00Z", "2026-12-12T12:07:00Z", 41)).toBe(
      "Real Jupiter sell quotes for tokenized US stocks on Solana vs the CoinGecko price, recorded every 30 min from 11 Dec 2026, 09:50 ET to 12 Dec 2026, 07:07 ET (41 passes).",
    );
  });

  it("uses the singular and shows a dash for missing times", () => {
    expect(sourceLine(null, null, 1)).toBe(
      "Real Jupiter sell quotes for tokenized US stocks on Solana vs the CoinGecko price, recorded every 30 min from - to - (1 pass).",
    );
  });
});

describe("tapeCaption", () => {
  it("builds one line from the token count and the pass count", () => {
    expect(tapeCaption(90, 41)).toBe(
      "Share of 90 tokens with an RFQ sell quote for $25,000, on each of 41 recorded passes.",
    );
    expect(tapeCaption(90, 41).includes("\n")).toBe(false);
  });

  it("handles one token and one pass", () => {
    expect(tapeCaption(1, 1)).toBe("Share of 1 token with an RFQ sell quote for $25,000, on the 1 recorded pass.");
  });

  it("keeps the section heading as written", () => {
    expect(TAPE_HEADING).toBe("Market makers quote through weekday nights, then leave for the weekend.");
  });
});

describe("copy rules", () => {
  it("has no em dash, no exclamation mark and no banned words", () => {
    for (const text of allCopy()) {
      expect(text.includes(EM_DASH)).toBe(false);
      expect(text.includes("!")).toBe(false);
      expect(text.toLowerCase()).not.toContain("cannot be sold");
      expect(text).not.toMatch(/\bSAFE\b|EXECUTE NOW|WAIT FOR NYSE OPEN/);
    }
  });

  it("never prints a raw phase code", () => {
    for (const text of allCopy()) expect(text).not.toMatch(/[A-Z]+_[A-Z]+/);
  });
});
