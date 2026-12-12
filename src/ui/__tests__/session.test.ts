import { describe, expect, it } from "vitest";
import { sessionBandFill, sessionBandName } from "../session.ts";

describe("sessionBandName", () => {
  it("maps the four session bands and leaves other phases plain", () => {
    expect(sessionBandName("REGULAR")).toBe("regular");
    expect(sessionBandName("AFTER_HOURS")).toBe("after-hours");
    expect(sessionBandName("OVERNIGHT_CLOSED")).toBe("overnight");
    expect(sessionBandName("WEEKEND")).toBe("weekend");
    expect(sessionBandName("PRE_MARKET")).toBe("plain");
    expect(sessionBandName("MARKET_HOLIDAY")).toBe("plain");
  });
});

describe("sessionBandFill", () => {
  it("uses identity band tokens and the surface token for an unknown phase", () => {
    expect(sessionBandFill("REGULAR")).toBe("var(--nt-band-regular)");
    expect(sessionBandFill("AFTER_HOURS")).toBe("var(--nt-band-after-hours)");
    expect(sessionBandFill("OVERNIGHT_CLOSED")).toBe("var(--nt-band-overnight)");
    expect(sessionBandFill("WEEKEND")).toBe("var(--nt-band-weekend)");
    expect(sessionBandFill("PRE_MARKET")).toBe("var(--nt-surface)");
  });
});
