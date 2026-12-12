import { describe, expect, it } from "vitest";
import { routeChipKind, routeLabel } from "../routeLabel.ts";

describe("routeLabel", () => {
  it("maps rfq, any other OK quote, NO_ROUTE, and other statuses", () => {
    expect(routeLabel({ status: "OK", swapType: "rfq" })).toBe("RFQ");
    expect(routeLabel({ status: "OK", swapType: "aggregator" })).toBe("AGGREGATOR");
    expect(routeLabel({ status: "OK", swapType: null })).toBe("AGGREGATOR");
    expect(routeLabel({ status: "OK", swapType: "RFQ" })).toBe("AGGREGATOR");
    expect(routeLabel({ status: "NO_ROUTE", swapType: null })).toBe("NO_ROUTE");
    expect(routeLabel({ status: "SKIPPED", swapType: null })).toBe("SKIPPED");
    expect(routeLabel({ status: "RATE_LIMITED", swapType: null })).toBe("RATE_LIMITED");
    expect(routeLabel({ status: "NETWORK_ERROR", swapType: null })).toBe("NETWORK_ERROR");
  });
});

describe("routeChipKind", () => {
  it("pairs each route label with a chip kind and mutes other text", () => {
    expect(routeChipKind("RFQ")).toBe("rfq");
    expect(routeChipKind("AGGREGATOR")).toBe("aggregator");
    expect(routeChipKind("NO_ROUTE")).toBe("no-route");
    expect(routeChipKind("SKIPPED")).toBe("muted");
    expect(routeChipKind("RFQ 3/4")).toBe("muted");
  });
});
