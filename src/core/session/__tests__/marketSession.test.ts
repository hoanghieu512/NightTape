import { describe, expect, it } from "vitest";
import { getMarketSession } from "../marketSession";

const at = (iso: string) => getMarketSession(new Date(iso));
const iso = (d: Date | null) => (d ? d.toISOString() : null);

describe("phase across DST", () => {
  it("2026-03-06T14:30:00Z (Fri, EST) is REGULAR", () => {
    expect(at("2026-03-06T14:30:00Z").phase).toBe("REGULAR");
  });

  it("2026-03-09T13:30:00Z (Mon, EDT) is REGULAR", () => {
    expect(at("2026-03-09T13:30:00Z").phase).toBe("REGULAR");
  });

  it("2026-03-09T13:29:59Z is PRE_MARKET", () => {
    expect(at("2026-03-09T13:29:59Z").phase).toBe("PRE_MARKET");
  });

  it("2026-11-02T14:30:00Z (Mon, EST again) is REGULAR", () => {
    expect(at("2026-11-02T14:30:00Z").phase).toBe("REGULAR");
  });

  it("2026-03-08T07:30:00Z (Sunday, DST switch day) is WEEKEND", () => {
    expect(at("2026-03-08T07:30:00Z").phase).toBe("WEEKEND");
  });
});

describe("weekend, holiday, early close", () => {
  it("Saturday is WEEKEND and next open is Monday", () => {
    const s = at("2026-12-05T15:00:00Z");
    expect(s.phase).toBe("WEEKEND");
    expect(s.dayType).toBe("WEEKEND");
    expect(iso(s.nextRegularOpen)).toBe("2026-12-07T14:30:00.000Z");
  });

  it("Thursday 20:30 ET is OVERNIGHT_CLOSED", () => {
    expect(at("2026-12-04T01:30:00Z").phase).toBe("OVERNIGHT_CLOSED");
  });

  it("Christmas 2026 is MARKET_HOLIDAY and next open is Monday", () => {
    const s = at("2026-12-25T15:00:00Z");
    expect(s.phase).toBe("MARKET_HOLIDAY");
    expect(s.dayType).toBe("HOLIDAY");
    expect(iso(s.nextRegularOpen)).toBe("2026-12-28T14:30:00.000Z");
  });

  it("13:30 ET on an early-close day is AFTER_HOURS with EARLY_CLOSE day type", () => {
    const s = at("2026-11-27T18:30:00Z");
    expect(s.phase).toBe("AFTER_HOURS");
    expect(s.dayType).toBe("EARLY_CLOSE");
    expect(iso(s.lastRegularClose)).toBe("2026-11-27T18:00:00.000Z");
  });

  it("early-close Friday ends AFTER_HOURS at 17:00 ET and starts WEEKEND", () => {
    const s = at("2026-11-27T22:00:00Z");
    expect(s.phase).toBe("WEEKEND");
    expect(at("2026-11-27T21:59:59Z").phase).toBe("AFTER_HOURS");
    expect(iso(at("2026-11-27T21:59:59Z").nextTransition?.at ?? null)).toBe("2026-11-27T22:00:00.000Z");
    expect(at("2026-11-27T21:59:59Z").nextTransition?.phase).toBe("WEEKEND");
  });

  it("Thursday 17:00 ET before a Friday holiday is AFTER_HOURS, next open is Monday", () => {
    const s = at("2026-07-02T21:00:00Z");
    expect(s.phase).toBe("AFTER_HOURS");
    expect(iso(s.nextRegularOpen)).toBe("2026-07-06T13:30:00.000Z");
  });

  it("Thursday 20:30 ET before a Friday holiday is still OVERNIGHT_CLOSED", () => {
    expect(at("2026-04-03T00:30:00Z").phase).toBe("OVERNIGHT_CLOSED");
  });

  it("Friday 20:00 ET starts WEEKEND and 19:59:59 ET is AFTER_HOURS", () => {
    expect(at("2026-12-12T00:59:59Z").phase).toBe("AFTER_HOURS");
    expect(at("2026-12-12T01:00:00Z").phase).toBe("WEEKEND");
    expect(at("2026-12-12T01:00:00Z").dayType).toBe("TRADING_DAY");
    expect(at("2026-12-12T04:59:59Z").phase).toBe("WEEKEND");
  });

  it("Sunday is WEEKEND until 20:00 ET, then OVERNIGHT_CLOSED before a trading Monday", () => {
    expect(at("2026-12-14T00:59:59Z").phase).toBe("WEEKEND");
    expect(at("2026-12-14T01:00:00Z").phase).toBe("OVERNIGHT_CLOSED");
    expect(at("2026-12-14T04:47:00Z").phase).toBe("OVERNIGHT_CLOSED");
    expect(at("2026-12-14T04:47:00Z").dayType).toBe("WEEKEND");
  });

  it("Sunday before a Monday market holiday stays WEEKEND at 21:00 ET", () => {
    const s = at("2027-01-18T02:00:00Z");
    expect(s.nyDate).toBe("2027-01-17");
    expect(s.phase).toBe("WEEKEND");
    expect(s.nextTransition?.phase).toBe("MARKET_HOLIDAY");
    expect(iso(s.nextTransition?.at ?? null)).toBe("2027-01-18T05:00:00.000Z");
  });

  it("Good Friday is MARKET_HOLIDAY at 21:00 ET", () => {
    const s = at("2026-04-04T01:00:00Z");
    expect(s.nyDate).toBe("2026-04-03");
    expect(s.phase).toBe("MARKET_HOLIDAY");
  });
});

describe("boundaries (Thursday 2026-12-03, EST)", () => {
  it("04:00 ET starts PRE_MARKET", () => {
    expect(at("2026-12-03T08:59:59Z").phase).toBe("OVERNIGHT_CLOSED");
    expect(at("2026-12-03T09:00:00Z").phase).toBe("PRE_MARKET");
  });

  it("09:30 ET starts REGULAR", () => {
    expect(at("2026-12-03T14:29:59Z").phase).toBe("PRE_MARKET");
    expect(at("2026-12-03T14:30:00Z").phase).toBe("REGULAR");
  });

  it("16:00 ET starts AFTER_HOURS", () => {
    expect(at("2026-12-03T20:59:59Z").phase).toBe("REGULAR");
    expect(at("2026-12-03T21:00:00Z").phase).toBe("AFTER_HOURS");
  });

  it("20:00 ET starts OVERNIGHT_CLOSED", () => {
    expect(at("2026-12-04T00:59:59Z").phase).toBe("AFTER_HOURS");
    expect(at("2026-12-04T01:00:00Z").phase).toBe("OVERNIGHT_CLOSED");
  });
});

describe("nextTransition, nextRegularOpen, lastRegularClose", () => {
  it("from Thursday 20:30 ET the next transition is Friday 04:00 ET PRE_MARKET", () => {
    const t = at("2026-12-04T01:30:00Z").nextTransition;
    expect(t?.phase).toBe("PRE_MARKET");
    expect(iso(t?.at ?? null)).toBe("2026-12-04T09:00:00.000Z");
  });

  it("from Friday 20:00 ET the next transition is Sunday 20:00 ET OVERNIGHT_CLOSED", () => {
    const t = at("2026-12-05T01:00:00Z").nextTransition;
    expect(t?.phase).toBe("OVERNIGHT_CLOSED");
    expect(iso(t?.at ?? null)).toBe("2026-12-07T01:00:00.000Z");
  });

  it("from Saturday the next transition is Sunday 20:00 ET OVERNIGHT_CLOSED", () => {
    const s = at("2026-12-05T15:00:00Z");
    expect(s.phase).toBe("WEEKEND");
    expect(s.nextTransition?.phase).toBe("OVERNIGHT_CLOSED");
    expect(iso(s.nextTransition?.at ?? null)).toBe("2026-12-07T01:00:00.000Z");
  });

  it("from Sunday 15:00 ET the next transition is Sunday 20:00 ET OVERNIGHT_CLOSED", () => {
    const t = at("2026-12-06T20:00:00Z").nextTransition;
    expect(t?.phase).toBe("OVERNIGHT_CLOSED");
    expect(iso(t?.at ?? null)).toBe("2026-12-07T01:00:00.000Z");
  });

  it("from Sunday 20:30 ET the next transition is Monday 04:00 ET PRE_MARKET", () => {
    const t = at("2026-12-07T01:30:00Z").nextTransition;
    expect(t?.phase).toBe("PRE_MARKET");
    expect(iso(t?.at ?? null)).toBe("2026-12-07T09:00:00.000Z");
  });

  it("during REGULAR the next open is the next trading day and the last close is the previous day", () => {
    const s = at("2026-12-03T15:00:00Z");
    expect(iso(s.nextRegularOpen)).toBe("2026-12-04T14:30:00.000Z");
    expect(iso(s.lastRegularClose)).toBe("2026-12-02T21:00:00.000Z");
    expect(s.nextTransition?.phase).toBe("AFTER_HOURS");
  });

  it("lastRegularClose on a weekend is the Friday close", () => {
    expect(iso(at("2026-12-05T15:00:00Z").lastRegularClose)).toBe("2026-12-04T21:00:00.000Z");
  });

  it("lastRegularClose is null when it would fall before coverage", () => {
    expect(at("2026-01-02T15:00:00Z").lastRegularClose).toBeNull();
  });

  it("nextRegularOpen and nextTransition are null when beyond coverage", () => {
    const s = at("2028-01-01T01:30:00Z");
    expect(s.phase).toBe("WEEKEND");
    expect(s.nextRegularOpen).toBeNull();
    expect(s.nextTransition).toBeNull();
  });
});

describe("UNKNOWN", () => {
  const expectUnknown = (s: ReturnType<typeof getMarketSession>) => {
    expect(s.phase).toBe("UNKNOWN");
    expect(s.dayType).toBe("UNKNOWN");
    expect(s.referencePolicy).toBe("UNKNOWN");
    expect(s.nextTransition).toBeNull();
    expect(s.nextRegularOpen).toBeNull();
    expect(s.lastRegularClose).toBeNull();
  };

  it("2025-12-31T15:00:00Z is UNKNOWN", () => {
    expectUnknown(at("2025-12-31T15:00:00Z"));
  });

  it("2028-01-03T15:00:00Z is UNKNOWN", () => {
    expectUnknown(at("2028-01-03T15:00:00Z"));
  });

  it("an invalid Date is UNKNOWN", () => {
    expectUnknown(getMarketSession(new Date(NaN)));
  });
});

describe("referencePolicy", () => {
  it("is LIVE_TRADFI in REGULAR", () => {
    expect(at("2026-12-03T15:00:00Z").referencePolicy).toBe("LIVE_TRADFI");
  });

  it("is LAST_OFFICIAL_CLOSE in AFTER_HOURS", () => {
    expect(at("2026-12-03T22:00:00Z").referencePolicy).toBe("LAST_OFFICIAL_CLOSE");
  });

  it("is LAST_OFFICIAL_CLOSE on WEEKEND", () => {
    expect(at("2026-12-05T15:00:00Z").referencePolicy).toBe("LAST_OFFICIAL_CLOSE");
  });

  it("is LAST_OFFICIAL_CLOSE on MARKET_HOLIDAY", () => {
    expect(at("2026-12-25T15:00:00Z").referencePolicy).toBe("LAST_OFFICIAL_CLOSE");
  });
});

describe("nyDate and nyTime", () => {
  it("formats NY date and HH:MM:SS", () => {
    const s = at("2026-12-04T01:30:05Z");
    expect(s.nyDate).toBe("2026-12-03");
    expect(s.nyTime).toBe("20:30:05");
  });
});
