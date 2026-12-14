import { describe, expect, it } from "vitest";
import { getMarketSession } from "../../core/session/marketSession.ts";
import type { TapeLine } from "../line.ts";
import { comparePhases, summarizeTape, type SizeStats } from "../summary.ts";
import { loadSampleLines, loadSampleText, sampleUniverse } from "./sampleLines.ts";

const text = loadSampleText();
const lines = loadSampleLines();
const universe = sampleUniverse();
const summary = summarizeTape(text, universe);

function stats(symbol: string, phase: string, size: number): SizeStats {
  const token = Object.values(summary.tokens).find((t) => t.tokenSymbol === symbol);
  const found = token?.phases[phase]?.[String(size)];
  if (found === undefined) throw new Error(`no stats for ${symbol} ${phase} ${size}`);
  return found;
}

function sellQuote(line: TapeLine, size: number): TapeLine["quotes"][number] {
  const quote = line.quotes.find((q) => q.side === "sell" && q.usd === size);
  if (quote === undefined) throw new Error("sell quote not found");
  return quote;
}

/** The phase the summary must assign: the classifier result for the line timestamp. */
function phaseAt(line: TapeLine): string {
  return getMarketSession(new Date(line.ts)).phase;
}

describe("summarizeTape on the recorded sample", () => {
  it("lists the phases in the fixed order", () => {
    // The sample ends before Sunday 20:00 ET, so the lines recorded after Friday 20:00 ET are all WEEKEND.
    expect(summary.phases).toEqual(["REGULAR", "AFTER_HOURS", "WEEKEND"]);
    expect(Object.keys(summary.headline)).toEqual(summary.phases);
  });

  it("orders known phases first, then any other value alphabetically", () => {
    const shuffled = ["ZETA", "PRE_MARKET", "WEEKEND", "ALPHA", "OVERNIGHT_CLOSED", "REGULAR", "AFTER_HOURS"];
    expect([...shuffled].sort(comparePhases)).toEqual([
      "REGULAR",
      "AFTER_HOURS",
      "OVERNIGHT_CLOSED",
      "WEEKEND",
      "PRE_MARKET",
      "ALPHA",
      "ZETA",
    ]);
  });

  it("keeps a phase value the app does not know when the timestamp is outside calendar coverage", () => {
    const halted = "HALTED" as unknown as TapeLine["session"]["phase"];
    const odd: TapeLine = {
      ...(lines[1] as TapeLine),
      ts: "2025-06-02T15:00:00.000Z",
      session: { phase: halted, referencePolicy: "UNKNOWN" },
    };
    const result = summarizeTape([...lines, odd], universe);
    expect(result.phases).toEqual(["REGULAR", "AFTER_HOURS", "WEEKEND", "HALTED"]);
    expect(result.tokens[odd.mint]?.phases.HALTED?.["1000"]?.samples).toBe(1);
  });

  it("counts every line once per token, phase and size", () => {
    expect(summary.meta.lines).toBe(lines.length);
    expect(summary.meta.skippedLines).toBe(0);
    const perToken = new Map<string, number>();
    for (const line of lines) perToken.set(line.mint, (perToken.get(line.mint) ?? 0) + 1);
    expect(Object.keys(summary.tokens).sort()).toEqual([...perToken.keys()].sort());

    for (const [mint, token] of Object.entries(summary.tokens)) {
      for (const size of [1000, 5000, 25000]) {
        let total = 0;
        for (const phaseStats of Object.values(token.phases)) {
          const s = phaseStats[String(size)] as SizeStats;
          total += s.samples;
          expect(s.ok + s.noRoute + s.otherError + s.skipped).toBe(s.samples);
          expect(s.rfq).toBeLessThanOrEqual(s.ok);
          expect(s.suspect).toBeLessThanOrEqual(s.ok);
        }
        expect(total).toBe(perToken.get(mint));
      }
    }
  });

  it("counts per phase from the phase recomputed from each timestamp", () => {
    for (const phase of summary.phases) {
      for (const [mint, token] of Object.entries(summary.tokens)) {
        const expected = lines.filter((l) => l.mint === mint && phaseAt(l) === phase).length;
        const s = token.phases[phase]?.["25000"];
        expect(s?.samples ?? 0).toBe(expected);
      }
    }
  });

  it("shows the RFQ loss of NFLXX after the Friday close of liquidity", () => {
    const nflxx = lines.filter((l) => l.tokenSymbol === "NFLXX");
    const countRfq = (phase: string, size: number): number =>
      nflxx
        .filter((l) => phaseAt(l) === phase)
        .filter((l) => {
          const q = sellQuote(l, size);
          return q.status === "OK" && q.swapType === "rfq";
        }).length;

    // During the regular session the $25k sell is filled by an RFQ market maker.
    expect(countRfq("REGULAR", 25000)).toBeGreaterThan(0);
    expect(stats("NFLXX", "REGULAR", 25000).rfq).toBe(countRfq("REGULAR", 25000));

    // From Friday 20:00 ET the same sizes lose the RFQ route and the large sells get no quote at all.
    expect(countRfq("WEEKEND", 25000)).toBe(0);
    expect(countRfq("WEEKEND", 5000)).toBe(0);
    const night25k = stats("NFLXX", "WEEKEND", 25000);
    expect(night25k.rfq).toBe(0);
    expect(night25k.ok).toBe(0);
    expect(night25k.otherError).toBe(night25k.samples);
    expect(night25k.samples).toBe(nflxx.filter((l) => phaseAt(l) === "WEEKEND").length);
    const night1k = stats("NFLXX", "WEEKEND", 1000);
    expect(night1k.ok).toBe(night1k.samples);
    expect(night1k.rfq).toBe(0);
  });

  it("leaves flagged quotes out of the cost statistics", () => {
    const nflxxRegular = stats("NFLXX", "REGULAR", 25000);
    expect(nflxxRegular.ok).toBe(1);
    expect(nflxxRegular.suspect).toBe(1);
    expect(nflxxRegular.medianExitCost).toBeNull();
    expect(nflxxRegular.p90ExitCost).toBeNull();

    const sndk = Object.values(summary.tokens).find((t) => t.tokenSymbol === "SNDK");
    expect(sndk?.flags).toEqual(["QUOTE_SUSPECT"]);
    const sndkon = Object.values(summary.tokens).find((t) => t.tokenSymbol === "SNDKON");
    expect(sndkon?.flags).toEqual(["MARK_SUSPECT"]);
    const aapl = Object.values(summary.tokens).find((t) => t.tokenSymbol === "AAPLX");
    expect(aapl?.flags).toEqual([]);
  });

  it("computes the median and p90 over usable costs only", () => {
    // AAPLX at 25k in REGULAR has two lines; the older one has no haircutVsMark, so one usable cost.
    const aaplLine = lines.find((l) => l.tokenSymbol === "AAPLX" && l.ts.startsWith("2026-12-11T14:58"));
    const expected = sellQuote(aaplLine as TapeLine, 25000).haircutVsMark as number;
    const s = stats("AAPLX", "REGULAR", 25000);
    expect(s.samples).toBe(2);
    expect(s.medianExitCost).toBeCloseTo(expected, 6);
    expect(s.p90ExitCost).toBeCloseTo(expected, 6);
    expect(s.lastSeen).toBe("2026-12-11T14:58:46.822Z");
  });

  it("builds the headline for $25k sells per phase", () => {
    const regular = summary.headline.REGULAR;
    // AAPLX, NFLXX, SNDKON, SNDK and COIN have a 25k sample in the regular session.
    expect(regular?.tokens).toBe(5);
    // AAPLX, NFLXX and SNDKON got an RFQ fill; SNDK routed through an aggregator; COIN had no route.
    expect(regular?.shareWithRfq).toBe(0.6);
    expect(regular?.shareWithNoOkQuote).toBe(0.2);
    expect(regular?.medianExitCost).toBeCloseTo(stats("AAPLX", "REGULAR", 25000).medianExitCost as number, 6);
    const weekend = summary.headline.WEEKEND;
    expect(weekend?.tokens).toBe(4);
    expect(weekend?.shareWithNoOkQuote).toBe(0.25);
  });

  it("builds one timeline entry per recording pass", () => {
    expect(summary.meta.passes).toBe(5);
    expect(summary.timeline).toHaveLength(5);
    const first = summary.timeline[0];
    expect(first?.ts).toBe("2026-12-11T14:50:15.493Z");
    expect(first?.phase).toBe("REGULAR");
    expect(first?.tokens).toBe(5);
    expect(first?.sell25k).toMatchObject({ samples: 6, ok: 5, rfq: 4, noRoute: 1 });
    const stamps = summary.timeline.map((e) => e.ts);
    expect([...stamps].sort()).toEqual(stamps);
    // The passes after Friday 20:00 ET (two overnight, one recorded as WEEKEND) are all WEEKEND entries.
    expect(summary.timeline.filter((e) => e.phase === "WEEKEND")).toHaveLength(3);
  });

  it("fills the meta block", () => {
    expect(summary.meta.firstTs).toBe("2026-12-11T14:50:15.493Z");
    expect(summary.meta.lastTs).toBe("2026-12-12T05:07:30.028Z");
    expect(summary.meta.generatedAt).toBe(summary.meta.lastTs);
    const named = summarizeTape(text, universe, {
      sourceFiles: ["data/tape/2026-12-12.jsonl", "data/tape/2026-12-11.jsonl", "2026-12-11.jsonl"],
      generatedAt: "2026-12-13T00:00:00.000Z",
    });
    expect(named.meta.sourceFiles).toEqual(["2026-12-11.jsonl", "2026-12-12.jsonl"]);
    expect(named.meta.generatedAt).toBe("2026-12-13T00:00:00.000Z");
  });

  it("fills the token header from the latest line and the universe", () => {
    const nvdaon = summary.tokens["gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo"];
    expect(nvdaon?.issuer).toBe("Ondo");
    expect(nvdaon?.underlyingSymbol).toBe("NVDA");
    expect(nvdaon?.latest.phase).toBe("WEEKEND");
    expect(nvdaon?.latest.cg.priceUsd).toBe(132.981650);
    expect(nvdaon?.latest.reference?.price).toBe(127.53);
    const aapl = summary.tokens["XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp"];
    expect(aapl?.issuer).toBeNull();
    // A token missing from the universe is still summarized.
    const coin = Object.values(summary.tokens).find((t) => t.tokenSymbol === "COIN");
    expect(coin?.issuer).toBeNull();
  });

  it("ignores buy quotes", () => {
    const withoutBuys = lines.map((l) => ({ ...l, quotes: l.quotes.filter((q) => q.side === "sell") }));
    expect(JSON.stringify(summarizeTape(withoutBuys, universe))).toBe(JSON.stringify(summary));
  });

  it("rounds numbers to 6 decimals", () => {
    const check = (value: unknown): void => {
      if (typeof value === "number") expect(Math.round(value * 1e6) / 1e6).toBe(value);
      else if (Array.isArray(value)) value.forEach(check);
      else if (typeof value === "object" && value !== null) Object.values(value).forEach(check);
    };
    check(summary);
  });
});

describe("summarizeTape input handling", () => {
  it("counts malformed lines and skips them without throwing", () => {
    const bad = [
      "not json at all",
      "",
      "[]",
      '{"mint":"m1","quotes":[],"session":{"phase":"REGULAR"}}',
      '{"ts":"2026-12-11T14:00:00.000Z","quotes":[],"session":{"phase":"REGULAR"}}',
      '{"ts":"2026-12-11T14:00:00.000Z","mint":"m1","session":{"phase":"REGULAR"}}',
      '{"ts":"not a date","mint":"m1","quotes":[],"session":{"phase":"REGULAR"}}',
    ];
    const result = summarizeTape([...bad, ...text], universe);
    expect(result.meta.skippedLines).toBe(bad.length);
    expect(result.meta.lines).toBe(lines.length);
    expect(JSON.stringify({ ...result, meta: { ...result.meta, skippedLines: 0 } })).toBe(JSON.stringify(summary));
  });

  it("handles an empty input", () => {
    const result = summarizeTape([], universe);
    expect(result.meta).toMatchObject({ lines: 0, passes: 0, skippedLines: 0, firstTs: null, lastTs: null });
    expect(result.tokens).toEqual({});
    expect(result.phases).toEqual([]);
  });

  it("counts statuses outside the known set as other errors", () => {
    const base = lines[1] as TapeLine;
    const odd: TapeLine = {
      ...base,
      quotes: base.quotes.map((q) => (q.side === "sell" ? { ...q, status: "RATE_LIMITED" as const } : q)),
    };
    const result = summarizeTape([odd], universe);
    const token = result.tokens[odd.mint];
    expect(token?.phases.REGULAR?.["1000"]).toMatchObject({ samples: 1, ok: 0, otherError: 1 });
  });

  it("counts skipped quotes", () => {
    const base = lines[1] as TapeLine;
    const skipped: TapeLine = {
      ...base,
      quotes: base.quotes.map((q) => (q.side === "sell" ? { ...q, status: "SKIPPED" as const } : q)),
    };
    const token = summarizeTape([skipped], universe).tokens[skipped.mint];
    expect(token?.phases.REGULAR?.["5000"]).toMatchObject({ samples: 1, skipped: 1, ok: 0 });
  });
});

describe("phase recomputed from the timestamp", () => {
  const base = lines[1] as TapeLine;
  const withPhase = (ts: string, phase: string): TapeLine => ({
    ...base,
    ts,
    session: { ...base.session, phase: phase as TapeLine["session"]["phase"] },
  });

  it("counts a line stored as WEEKEND at Sunday 21:00 ET under OVERNIGHT_CLOSED", () => {
    const line = withPhase("2026-12-13T21:00:00-05:00", "WEEKEND");
    const result = summarizeTape([line], universe);
    expect(result.phases).toEqual(["OVERNIGHT_CLOSED"]);
    expect(result.tokens[line.mint]?.phases.OVERNIGHT_CLOSED?.["1000"]?.samples).toBe(1);
    expect(result.tokens[line.mint]?.phases.WEEKEND).toBeUndefined();
  });

  it("counts a line stored as OVERNIGHT_CLOSED at Friday 21:00 ET under WEEKEND", () => {
    const line = withPhase("2026-12-11T21:00:00-05:00", "OVERNIGHT_CLOSED");
    const result = summarizeTape([line], universe);
    expect(result.phases).toEqual(["WEEKEND"]);
    expect(result.tokens[line.mint]?.phases.WEEKEND?.["1000"]?.samples).toBe(1);
    expect(result.tokens[line.mint]?.phases.OVERNIGHT_CLOSED).toBeUndefined();
  });

  it("keeps the stored phase for a timestamp outside calendar coverage", () => {
    const line = withPhase("2025-06-02T15:00:00.000Z", "OVERNIGHT_CLOSED");
    const result = summarizeTape([line], universe);
    expect(result.phases).toEqual(["OVERNIGHT_CLOSED"]);
    expect(result.tokens[line.mint]?.latest.phase).toBe("OVERNIGHT_CLOSED");
  });

  it("uses the recomputed phase for the pass and for latest.phase", () => {
    const line = withPhase("2026-12-13T21:00:00-05:00", "WEEKEND");
    const result = summarizeTape([line], universe);
    expect(result.timeline).toHaveLength(1);
    expect(result.timeline[0]?.phase).toBe("OVERNIGHT_CLOSED");
    expect(result.tokens[line.mint]?.latest.phase).toBe("OVERNIGHT_CLOSED");
  });
});

describe("determinism", () => {
  it("gives byte-identical JSON for the same input", () => {
    const a = JSON.stringify(summarizeTape(text, universe));
    const b = JSON.stringify(summarizeTape(text, universe));
    expect(a).toBe(b);
    expect(JSON.stringify(summarizeTape(lines, universe))).toBe(a);
  });
});
