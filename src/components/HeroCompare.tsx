import type { PhaseHeadline } from "../tape/summary.ts";
import { formatRecordedRange, formatShare, formatPercent } from "../ui/format.ts";
import { comparisonPhase, heroSentence } from "../ui/hero.ts";
import { sessionBandName } from "../ui/session.ts";

function Band({ phase, stats }: { phase: string; stats: PhaseHeadline | undefined }) {
  return (
    <div className={`hero-band band-${sessionBandName(phase)}`}>
      <p className="phase-name">{phase}</p>
      <p className="hero-figure mono">{formatShare(stats?.shareWithRfq ?? null)}</p>
      <p className="hero-caption">with an RFQ quote</p>
      <ul className="metric-list">
        <li>
          <span>no sell quote</span>
          <span className="mono metric-value">{formatShare(stats?.shareWithNoOkQuote ?? null)}</span>
        </li>
        <li>
          <span>median exit cost</span>
          <span className="mono metric-value">{formatPercent(stats?.medianExitCost ?? null)}</span>
        </li>
      </ul>
    </div>
  );
}

export function HeroCompare({
  currentPhase,
  headline,
  firstTs,
  lastTs,
  passes,
}: {
  currentPhase: string;
  headline: Record<string, PhaseHeadline>;
  firstTs: string | null;
  lastTs: string | null;
  passes: number;
}) {
  const otherPhase = comparisonPhase(currentPhase);
  const regular = headline.REGULAR;
  const other = headline[otherPhase];
  return (
    <>
      <p>For a $25,000 sell.</p>
      <div className="hero-card">
        <div className="hero-split">
          <Band phase="REGULAR" stats={regular} />
          <Band phase={otherPhase} stats={other} />
        </div>
        <div className="hero-note">
          <p className="hero-sentence">{heroSentence(regular, other, otherPhase)}</p>
          <p className="caption">{formatRecordedRange(firstTs, lastTs, passes)}</p>
        </div>
      </div>
    </>
  );
}
