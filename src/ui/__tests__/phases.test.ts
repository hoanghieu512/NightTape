import { describe, expect, it } from "vitest";
import { phaseName } from "../phases.ts";

describe("phaseName", () => {
  it("gives plain wording for known phases", () => {
    expect(phaseName("REGULAR")).toBe("regular hours");
    expect(phaseName("AFTER_HOURS")).toBe("after hours");
    expect(phaseName("OVERNIGHT_CLOSED")).toBe("overnight");
    expect(phaseName("WEEKEND")).toBe("on the weekend");
    expect(phaseName("PRE_MARKET")).toBe("pre-market");
    expect(phaseName("MARKET_HOLIDAY")).toBe("on a market holiday");
  });

  it("returns an unknown code as it is", () => {
    expect(phaseName("SOMETHING_ELSE")).toBe("SOMETHING_ELSE");
  });
});
