import type { TimelineEntry } from "../tape/summary.ts";
import { formatEtStamp, formatPercent } from "../ui/format.ts";
import { TABLE_PHASES } from "../ui/phases.ts";
import { sessionBandFill, sessionBandName } from "../ui/session.ts";
import { TIMELINE_SUMMARY, buildTimelineChart, timelineCaptions, type TimelineInput } from "../ui/timeline.ts";

function toInput(entry: TimelineEntry): TimelineInput {
  // sell25k.rfq and sell25k.samples are bucket counts, so the share stays within 0 to 100%.
  return {
    ts: entry.ts,
    phase: entry.phase,
    samples: entry.sell25k.samples,
    rfq: entry.sell25k.rfq,
  };
}

export function TimelineChart({ entries }: { entries: TimelineEntry[] }) {
  const inputs = entries.map(toInput);
  const model = buildTimelineChart(inputs);
  const captions = timelineCaptions(inputs);
  return (
    <div className="chart-card">
      <p className="chart-summary">{TIMELINE_SUMMARY}</p>
      <div className="chart-scroll" tabIndex={0} aria-label="RFQ coverage chart">
        <svg
          className="timeline-chart"
          viewBox={`0 0 ${model.width} ${model.height}`}
          role="img"
          aria-labelledby="rfq-chart-title rfq-chart-desc"
        >
          <title id="rfq-chart-title">Chart of RFQ share by recording pass</title>
          <desc id="rfq-chart-desc">{TIMELINE_SUMMARY}</desc>
          {model.bands.map((band) => (
            <rect
              key={`band-${band.x}-${band.phase}`}
              x={band.x}
              y={band.y}
              width={band.width}
              height={band.height}
              fill={sessionBandFill(band.phase)}
            />
          ))}
          {model.gaps.map((gap) => (
            <rect
              key={`gap-${gap.x}`}
              x={gap.x}
              y={gap.y}
              width={gap.width}
              height={gap.height}
              fill="var(--nt-bg)"
              stroke="var(--nt-text-muted)"
              strokeDasharray="4 4"
            />
          ))}
          <line
            x1={model.plot.x}
            y1={model.plot.y + model.plot.height}
            x2={model.plot.x + model.plot.width}
            y2={model.plot.y + model.plot.height}
            stroke="var(--nt-border)"
          />
          {model.segments.map((segment) => (
            <line
              key={`seg-${segment.x1}`}
              x1={segment.x1}
              y1={segment.y1}
              x2={segment.x2}
              y2={segment.y2}
              stroke="var(--nt-accent)"
              strokeWidth={2}
            />
          ))}
          {model.points.map((point) => (
            <circle key={point.ts} cx={point.x} cy={point.y} r={3.5} fill="var(--nt-accent)">
              <title>{`${formatEtStamp(point.ts)} ${point.phase} ${formatPercent(point.share)}`}</title>
            </circle>
          ))}
          {model.yTicks.map((tick) => (
            <text key={tick.label} x={model.plot.x - 8} y={tick.y} textAnchor="end" dominantBaseline="middle">
              {tick.label}
            </text>
          ))}
          {model.xTicks.map((tick) => (
            <text key={`${tick.anchor}-${tick.x}`} x={tick.x} y={model.height - 10} textAnchor={tick.anchor}>
              {tick.label}
            </text>
          ))}
        </svg>
      </div>
      <ul className="legend">
        <li>
          <span className="legend-swatch swatch-line" aria-hidden="true" />
          RFQ share
        </li>
        {TABLE_PHASES.map((phase) => (
          <li key={phase}>
            <span className={`legend-swatch band-${sessionBandName(phase)}`} aria-hidden="true" />
            {phase}
          </li>
        ))}
        <li>
          <span className="legend-swatch swatch-gap" aria-hidden="true" />
          Gap over 45 minutes
        </li>
      </ul>
      <details className="pass-list">
        <summary>Pass values</summary>
        <ol>
          {captions.map((item, index) =>
            item.kind === "gap" ? (
              <li key={`gap-${index}`}>Gap, more than 45 minutes.</li>
            ) : (
              <li key={`${item.ts}-${index}`}>
                {formatEtStamp(item.ts)} {item.phase} RFQ {formatPercent(item.share)}
              </li>
            ),
          )}
        </ol>
      </details>
    </div>
  );
}
