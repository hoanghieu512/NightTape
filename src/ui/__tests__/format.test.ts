import { describe, expect, it } from "vitest";
import {
  formatEtAxis,
  formatEtStamp,
  formatEtTime,
  formatPercent,
  formatRecordedRange,
  formatSellSize,
  formatSessionChip,
  formatShare,
  formatShareTick,
  formatUsd,
} from "../format.ts";

describe("formatShare", () => {
  it("rounds a share of tokens half up to a whole percent", () => {
    expect(formatShare(0.7111)).toBe("71%");
    expect(formatShare(0.4667)).toBe("47%");
    expect(formatShare(0.005)).toBe("1%");
    expect(formatShare(0)).toBe("0%");
    expect(formatShare(1)).toBe("100%");
  });

  it("renders null and non-finite values as a dash", () => {
    expect(formatShare(null)).toBe("-");
    expect(formatShare(Number.NaN)).toBe("-");
  });
});

describe("formatPercent", () => {
  it("renders null and non-finite values as a dash", () => {
    expect(formatPercent(null)).toBe("-");
    expect(formatPercent(Number.NaN)).toBe("-");
    expect(formatPercent(Number.POSITIVE_INFINITY)).toBe("-");
  });

  it("formats a fraction as an en-US percent with two decimals", () => {
    expect(formatPercent(0)).toBe("0.00%");
    expect(formatPercent(1)).toBe("100.00%");
    expect(formatPercent(0.711111)).toBe("71.11%");
    expect(formatPercent(0.477778)).toBe("47.78%");
    expect(formatPercent(0.003694)).toBe("0.37%");
    expect(formatPercent(0.7)).toBe("70.00%");
    expect(formatPercent(-0.005)).toBe("-0.50%");
  });
});

describe("formatUsd", () => {
  it("renders null and non-finite values as a dash", () => {
    expect(formatUsd(null)).toBe("-");
    expect(formatUsd(Number.NaN)).toBe("-");
    expect(formatUsd(Number.POSITIVE_INFINITY)).toBe("-");
  });

  it("formats en-US dollars with cents and grouping", () => {
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(25000)).toBe("$25,000.00");
    expect(formatUsd(990.5)).toBe("$990.50");
    expect(formatUsd(24890.126)).toBe("$24,890.13");
    expect(formatUsd(1000000)).toBe("$1,000,000.00");
    expect(formatUsd(-1.2)).toBe("-$1.20");
  });
});

describe("formatSellSize", () => {
  it("formats whole dollar sizes", () => {
    expect(formatSellSize(1000)).toBe("$1,000");
    expect(formatSellSize(5000)).toBe("$5,000");
    expect(formatSellSize(25000)).toBe("$25,000");
    expect(formatSellSize(Number.NaN)).toBe("-");
  });
});

describe("formatShareTick", () => {
  it("rounds to a whole percent", () => {
    expect(formatShareTick(0)).toBe("0%");
    expect(formatShareTick(0.5)).toBe("50%");
    expect(formatShareTick(1)).toBe("100%");
    expect(formatShareTick(Number.NaN)).toBe("-");
  });
});

describe("ET time on a DST-free December date", () => {
  it("converts 15:14 UTC on 12 Dec 2026 to 10:14 ET", () => {
    expect(formatEtTime("2026-12-12T15:14:00.000Z")).toBe("10:14 ET");
    expect(formatEtStamp("2026-12-12T15:14:00.000Z")).toBe("12 Dec 2026, 10:14 ET");
    expect(formatEtAxis("2026-12-12T15:14:00.000Z")).toBe("12 Dec 10:14");
  });

  it("keeps the previous New York date for 01:30 UTC on 4 Dec", () => {
    expect(formatEtTime("2026-12-04T01:30:00.000Z")).toBe("20:30 ET");
    expect(formatEtStamp("2026-12-04T01:30:00.000Z")).toBe("3 Dec 2026, 20:30 ET");
  });

  it("shows midnight as 00:00 ET, not 24:00", () => {
    expect(formatEtTime("2026-12-12T05:00:00.000Z")).toBe("00:00 ET");
    expect(formatEtStamp("2026-12-12T05:00:00.000Z")).toBe("12 Dec 2026, 00:00 ET");
  });

  it("renders invalid input as a dash", () => {
    expect(formatEtTime(null)).toBe("-");
    expect(formatEtTime("not-a-date")).toBe("-");
    expect(formatEtStamp(null)).toBe("-");
    expect(formatEtAxis("not-a-date")).toBe("-");
  });
});

describe("formatSessionChip", () => {
  it("joins the phase and the hour and minute", () => {
    expect(formatSessionChip("OVERNIGHT_CLOSED", "22:14:09")).toBe("OVERNIGHT_CLOSED, 22:14 ET");
    expect(formatSessionChip("REGULAR", "09:30:00")).toBe("REGULAR, 09:30 ET");
  });

  it("renders a dash when both parts are empty", () => {
    expect(formatSessionChip("", "")).toBe("-");
  });
});

describe("formatRecordedRange", () => {
  it("uses the recorded-from shape with ET stamps and the pass count", () => {
    expect(formatRecordedRange("2026-12-11T14:50:15.493Z", "2026-12-12T12:07:30.260Z", 41)).toBe(
      "Recorded from 11 Dec 2026, 09:50 ET to 12 Dec 2026, 07:07 ET (41 passes).",
    );
  });

  it("uses a dash when a timestamp is missing", () => {
    expect(formatRecordedRange(null, null, 0)).toBe("Recorded from - to - (0 passes).");
  });
});
