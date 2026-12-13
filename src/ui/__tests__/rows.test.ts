import { describe, expect, it } from "vitest";
import type { SizeStats, TokenSummary } from "../../tape/summary.ts";
import { HEADLINE_SIZE_KEY, NIGHT_PHASES, TABLE_PHASES, TOP_ROW_COUNT } from "../phases.ts";
import {
  hasIssuerColumn,
  nightExitGap,
  sessionCellView,
  shareChipKind,
  sortTokensByNightGap,
  toTokenTableRows,
  tokenTableCaption,
  visibleTokenRows,
} from "../rows.ts";

function size(partial: Partial<SizeStats> = {}): SizeStats {
  return {
    samples: 4,
    ok: 4,
    rfq: 4,
    noRoute: 0,
    otherError: 0,
    skipped: 0,
    suspect: 0,
    medianExitCost: 0.01,
    p90ExitCost: 0.02,
    lastSeen: "2026-12-12T15:00:00.000Z",
    ...partial,
  };
}

function token(
  symbol: string,
  phases: TokenSummary["phases"],
  extras: Partial<Pick<TokenSummary, "flags" | "issuer" | "mint">> = {},
): TokenSummary {
  return {
    mint: extras.mint ?? symbol,
    tokenSymbol: symbol,
    underlyingSymbol: "UND",
    coinId: symbol,
    issuer: extras.issuer ?? null,
    latest: {
      ts: "2026-12-12T15:00:00.000Z",
      phase: "REGULAR",
      cg: { priceUsd: 1, reserveUsd: null, volume24hUsd: null },
      reference: null,
    },
    flags: extras.flags ?? [],
    phases,
  };
}

describe("phase constants", () => {
  it("locks the table phases, night phases, size key, and row limit", () => {
    expect(TABLE_PHASES).toEqual(["REGULAR", "AFTER_HOURS", "OVERNIGHT_CLOSED", "WEEKEND"]);
    expect(NIGHT_PHASES).toEqual(["AFTER_HOURS", "OVERNIGHT_CLOSED", "WEEKEND"]);
    expect(HEADLINE_SIZE_KEY).toBe("25000");
    expect(TOP_ROW_COUNT).toBe(15);
  });
});

describe("sessionCellView", () => {
  it("shows NO_ROUTE when ok is 0 and noRoute is above 0", () => {
    expect(sessionCellView(size({ ok: 0, rfq: 0, noRoute: 3, medianExitCost: null }))).toEqual({
      costLabel: "NO_ROUTE",
      noRoute: true,
      unusable: false,
      costTitle: null,
      costHiddenText: null,
      rfqLabel: null,
      rfqCount: 0,
      okCount: 0,
    });
  });

  it("shows the median and the RFQ count when there is an OK quote", () => {
    expect(sessionCellView(size({ ok: 2, rfq: 1, medianExitCost: 0.02 }))).toEqual({
      costLabel: "2.00%",
      noRoute: false,
      unusable: false,
      costTitle: null,
      costHiddenText: null,
      rfqLabel: "RFQ 1/2",
      rfqCount: 1,
      okCount: 2,
    });
  });

  it("shows no usable quote above 10% and keeps the real value and the RFQ chip", () => {
    expect(sessionCellView(size({ ok: 3, rfq: 0, medianExitCost: 0.9969 }))).toEqual({
      costLabel: "no usable quote",
      noRoute: false,
      unusable: true,
      costTitle: "Median exit cost 99.69%",
      costHiddenText: " (median 99.69%)",
      rfqLabel: "RFQ 0/3",
      rfqCount: 0,
      okCount: 3,
    });
    expect(sessionCellView(size({ medianExitCost: -0.25 }))).toMatchObject({
      costLabel: "no usable quote",
      unusable: true,
      costTitle: "Median exit cost -25.00%",
    });
  });

  it("keeps a median of exactly 10% as a number", () => {
    expect(sessionCellView(size({ medianExitCost: 0.1 }))).toMatchObject({ costLabel: "10.00%", unusable: false });
    expect(sessionCellView(size({ medianExitCost: -0.1 }))).toMatchObject({ costLabel: "-10.00%", unusable: false });
  });

  it("uses a dash when the cell is missing or has no OK and no NO_ROUTE samples", () => {
    expect(sessionCellView(undefined)).toEqual({
      costLabel: "-",
      noRoute: false,
      unusable: false,
      costTitle: null,
      costHiddenText: null,
      rfqLabel: null,
      rfqCount: 0,
      okCount: 0,
    });
    expect(sessionCellView(size({ ok: 0, rfq: 0, noRoute: 0, medianExitCost: null })).costLabel).toBe("-");
  });

  it("keeps a dash for the median when every OK quote is excluded from the cost", () => {
    expect(sessionCellView(size({ ok: 3, rfq: 0, medianExitCost: null }))).toMatchObject({
      costLabel: "-",
      rfqLabel: "RFQ 0/3",
      rfqCount: 0,
    });
  });
});

describe("shareChipKind", () => {
  it("uses the RFQ chip only when at least half of the OK quotes are RFQ", () => {
    expect(shareChipKind(0, 4)).toBe("muted");
    expect(shareChipKind(5, 15)).toBe("muted");
    expect(shareChipKind(2, 4)).toBe("rfq");
    expect(shareChipKind(13, 14)).toBe("rfq");
    expect(shareChipKind(0, 0)).toBe("muted");
    expect(shareChipKind(2, 0)).toBe("muted");
  });
});

describe("nightExitGap", () => {
  it("subtracts the regular median from the worst night median", () => {
    const row = token("HIGH", {
      REGULAR: { "25000": size({ medianExitCost: 0.01 }) },
      AFTER_HOURS: { "25000": size({ medianExitCost: 0.2 }) },
      OVERNIGHT_CLOSED: { "25000": size({ medianExitCost: 0.5 }) },
      WEEKEND: { "25000": size({ medianExitCost: 0.1 }) },
    });
    expect(nightExitGap(row)).toBeCloseTo(0.49);
  });

  it("returns null when regular or every night median is missing", () => {
    expect(nightExitGap(token("DAY", { REGULAR: { "25000": size({ medianExitCost: 0.01 }) } }))).toBeNull();
    expect(
      nightExitGap(token("NIGHT", { OVERNIGHT_CLOSED: { "25000": size({ medianExitCost: 0.5 }) } })),
    ).toBeNull();
  });

  it("treats a zero median as data", () => {
    const row = token("FLAT", {
      REGULAR: { "25000": size({ medianExitCost: 0 }) },
      WEEKEND: { "25000": size({ medianExitCost: 0.02 }) },
    });
    expect(nightExitGap(row)).toBeCloseTo(0.02);
  });
});

describe("sortTokensByNightGap", () => {
  const high = token("HIGH", {
    REGULAR: { "25000": size({ medianExitCost: 0.01 }) },
    OVERNIGHT_CLOSED: { "25000": size({ medianExitCost: 0.5 }) },
  });
  const low = token("LOW", {
    REGULAR: { "25000": size({ medianExitCost: 0.01 }) },
    OVERNIGHT_CLOSED: { "25000": size({ medianExitCost: 0.02 }) },
  });
  const cheaper = token("CHEAP", {
    REGULAR: { "25000": size({ medianExitCost: 0.09 }) },
    OVERNIGHT_CLOSED: { "25000": size({ medianExitCost: 0.01 }) },
  });
  const missing = token("AAA", { REGULAR: { "25000": size({ medianExitCost: 0.01 }) } });
  const alsoMissing = token("MMM", {});

  it("puts the largest gap first and missing data last", () => {
    expect(sortTokensByNightGap([low, missing, high, cheaper]).map((row) => row.tokenSymbol)).toEqual([
      "HIGH",
      "LOW",
      "CHEAP",
      "AAA",
    ]);
  });

  it("sorts missing rows by symbol", () => {
    expect(sortTokensByNightGap([alsoMissing, missing]).map((row) => row.tokenSymbol)).toEqual(["AAA", "MMM"]);
  });

  it("breaks an equal gap by symbol", () => {
    const aaa = token("AAA", {
      REGULAR: { "25000": size({ medianExitCost: 0.03125 }) },
      WEEKEND: { "25000": size({ medianExitCost: 0.0625 }) },
    });
    const bbb = token("BBB", {
      REGULAR: { "25000": size({ medianExitCost: 0.0625 }) },
      WEEKEND: { "25000": size({ medianExitCost: 0.09375 }) },
    });
    expect(sortTokensByNightGap([bbb, aaa]).map((row) => row.tokenSymbol)).toEqual(["AAA", "BBB"]);
  });

  it("sorts a token with no usable regular-hours quote after a normal token", () => {
    const hims = token("HIMS", {
      REGULAR: { "25000": size({ medianExitCost: 0.67 }) },
      WEEKEND: { "25000": size({ medianExitCost: 0.7 }) },
    });
    const normal = token("ZZZ", {
      REGULAR: { "25000": size({ medianExitCost: 0.01 }) },
      WEEKEND: { "25000": size({ medianExitCost: 0.02 }) },
    });
    expect(nightExitGap(hims)).toBeNull();
    expect(sortTokensByNightGap([hims, normal]).map((row) => row.tokenSymbol)).toEqual(["ZZZ", "HIMS"]);
  });

  it("still counts a night median beyond the limit", () => {
    const row = token("DAYONLY", {
      REGULAR: { "25000": size({ medianExitCost: 0.01 }) },
      WEEKEND: { "25000": size({ medianExitCost: 0.9 }) },
    });
    expect(nightExitGap(row)).toBeCloseTo(0.89);
  });
});

describe("toTokenTableRows", () => {
  it("builds sorted rows with a dash issuer and the four phase cells", () => {
    const rows = toTokenTableRows([
      token("BBB", { REGULAR: { "25000": size({ medianExitCost: 0.01, ok: 0, rfq: 0, noRoute: 2 }) } }, { issuer: "" }),
      token(
        "AAA",
        {
          REGULAR: { "25000": size({ medianExitCost: 0.01 }) },
          OVERNIGHT_CLOSED: { "25000": size({ medianExitCost: 0.2, ok: 4, rfq: 1 }) },
        },
        { flags: ["MARK_SUSPECT"], issuer: "Ondo" },
      ),
    ]);
    expect(rows.map((row) => row.tokenSymbol)).toEqual(["AAA", "BBB"]);
    expect(rows[0]?.issuer).toBe("Ondo");
    expect(rows[0]?.flags).toEqual(["MARK_SUSPECT"]);
    expect(rows[0]?.cells.OVERNIGHT_CLOSED.rfqLabel).toBe("RFQ 1/4");
    expect(rows[1]?.issuer).toBe("-");
    expect(rows[1]?.cells.REGULAR.noRoute).toBe(true);
    expect(rows[1]?.cells.WEEKEND.costLabel).toBe("-");
  });
});

describe("visibleTokenRows", () => {
  const rows = Array.from({ length: 20 }, (_, index) => index);

  it("keeps the first 15 until expanded, and keeps a short list whole", () => {
    expect(visibleTokenRows(rows, false)).toHaveLength(15);
    expect(visibleTokenRows(rows, true)).toHaveLength(20);
    expect(visibleTokenRows([1, 2, 3], false)).toEqual([1, 2, 3]);
  });
});

describe("tokenTableCaption", () => {
  it("names the visible count and the sort", () => {
    expect(tokenTableCaption(15, 90)).toBe(
      "15 of 90 tokens, largest gap between regular hours and the worst night median exit cost first. Tokens with no comparable median are last. Exit cost is the gap between the quote and the mark (the CoinGecko price, or a fallback when CoinGecko has none); a negative value means the quote paid above it. Exit costs beyond 10% either way are shown as no usable quote; hover a cell for the recorded median.",
    );
    expect(tokenTableCaption(4, 4).startsWith("4 tokens,")).toBe(true);
  });
});

describe("hasIssuerColumn", () => {
  it("is false when every row has a dash issuer and true when one row has an issuer", () => {
    const none = toTokenTableRows([token("A", {}), token("B", {})]);
    expect(hasIssuerColumn(none)).toBe(false);
    expect(hasIssuerColumn([])).toBe(false);
    const some = toTokenTableRows([token("A", {}), token("B", {}, { issuer: "Backed", mint: "mint-b" })]);
    expect(hasIssuerColumn(some)).toBe(true);
  });
});
