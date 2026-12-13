import type { CSSProperties } from "react";
import type { TimelineEntry } from "../tape/summary.ts";
import { formatEtStamp, formatPercent } from "../ui/format.ts";
import { TABLE_PHASES } from "../ui/phases.ts";
import { sessionBandFill, sessionBandName } from "../ui/session.ts";
import { phaseLabel } from "../ui/story.ts";
import { bandLabels, bandRuns, calloutPlacement, fullBleedRuns, type TapeCallout } from "../ui/tape.ts";
import { TIMELINE_SUMMARY, buildTimelineChart, timelineCaptions, type TimelineInput } from "../ui/timeline.ts";

/** Radius of the invisible target that carries each pass's tooltip, in chart units. */
const HIT_RADIUS = 6;

function toInput(entry: TimelineEntry): TimelineInput {
  // sell25k.rfq and sell25k.samples are bucket counts, so the share stays within 0 to 100%.
  return {
    ts: entry.ts,
    phase: entry.phase,
    samples: entry.sell25k.samples,
    rfq: entry.sell25k.rfq,
  };
}

function calloutStyle(placement: NonNullable<ReturnType<typeof calloutPlacement>>): CSSProperties {
  const offset = `${placement.offsetPercent.toFixed(3)}%`;
  const style: Record<string, string> = {
    left: `${placement.leftPercent.toFixed(3)}%`,
    maxWidth: `${placement.maxWidthPercent.toFixed(3)}%`,
    [placement.edge]: offset,
    "--callout-scale": String(placement.valueScale),
  };
  return style as CSSProperties;
}

/**
 * The tape strip. The coloured bands run edge to edge of the viewport. The chart itself (SVG, band labels and
 * pinned call-outs) sits in `.tape-box`, centred and never wider than 1200px, so text and line keep a steady size.
 * Outside the box, two bleed blocks repeat the first and last band colours at the same top and height as the SVG
 * band rects, and `.tape-rule` carries the bottom border line across. Both are plain CSS, no measuring.
 * The caption and the legend stay in the content column. Below 1000px the canvas keeps a 1000px minimum and scrolls
 * sideways, and the call-outs are a static row above the strip. From 1000px they are pinned over their bands.
 */
export function TimelineChart({
  entries,
  callouts = [],
  caption,
}: {
  entries: TimelineEntry[];
  callouts?: TapeCallout[];
  caption: string;
}) {
  const inputs = entries.map(toInput);
  const model = buildTimelineChart(inputs);
  const captions = timelineCaptions(inputs);
  const runs = fullBleedRuns(bandRuns(model), model.width);
  const labels = bandLabels(runs, model.width, model.plot.x);
  const stripBottom = model.plot.y + model.plot.height;
  const firstRun = runs[0];
  const lastRun = runs[runs.length - 1];
  const bleedHeight = `${((stripBottom / model.height) * 100).toFixed(4)}%`;
  const pinned = callouts.flatMap((callout) => {
    const placement = calloutPlacement(model, callout.phase, callout.label);
    return placement === null ? [] : [{ callout, placement }];
  });
  return (
    <div className="tape-chart">
      <div className="wrap">
        <p className="chart-summary">{caption}</p>
      </div>
      {callouts.length > 0 ? (
        <div className="wrap">
          <div className="callouts-static">
            {callouts.map((callout) => (
              <p key={callout.phase} className="callout-static">
                <span className="callout-value mono">{callout.value}</span>
                <span className="callout-label">{callout.label}</span>
              </p>
            ))}
          </div>
        </div>
      ) : null}
      <div className="tape-scroll" tabIndex={0} aria-label="RFQ coverage chart">
        <div className="tape-canvas">
          {firstRun !== undefined && lastRun !== undefined ? (
            <>
              <div
                className="tape-bleed tape-bleed-left"
                aria-hidden="true"
                style={{ height: bleedHeight, background: sessionBandFill(firstRun.phase) }}
              />
              <div
                className="tape-bleed tape-bleed-right"
                aria-hidden="true"
                style={{ height: bleedHeight, background: sessionBandFill(lastRun.phase) }}
              />
            </>
          ) : null}
          <div className="tape-rule" aria-hidden="true" style={{ top: bleedHeight }} />
          <div className="tape-box">
          <svg
            className="timeline-chart"
            viewBox={`0 0 ${model.width} ${model.height}`}
            role="img"
            aria-labelledby="rfq-chart-title rfq-chart-desc"
          >
            <title id="rfq-chart-title">Chart of RFQ share by recording pass</title>
            <desc id="rfq-chart-desc">{TIMELINE_SUMMARY}</desc>
            {runs.map((run) => (
              <rect
                key={`band-${run.x}-${run.phase}`}
                x={run.x}
                y={0}
                width={run.width}
                height={stripBottom}
                fill={sessionBandFill(run.phase)}
              />
            ))}
            {model.gaps.map((gap) => (
              <rect
                key={`gap-${gap.x}`}
                x={gap.x}
                y={0}
                width={gap.width}
                height={stripBottom}
                fill="var(--nt-bg)"
                stroke="var(--nt-text-muted)"
                strokeDasharray="4 4"
              />
            ))}
            <line
              x1={0}
              y1={stripBottom}
              x2={model.width}
              y2={stripBottom}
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
                strokeWidth={2.5}
              />
            ))}
            {model.points.map((point) => (
              <circle key={point.ts} cx={point.x} cy={point.y} r={HIT_RADIUS} fill="transparent">
                <title>{`${formatEtStamp(point.ts)} ${phaseLabel(point.phase)} RFQ ${formatPercent(point.share)}`}</title>
              </circle>
            ))}
            {model.yTicks.map((tick) => (
              <text
                key={tick.label}
                className="tick-y"
                x={model.plot.x - 8}
                y={tick.y}
                textAnchor="end"
                dominantBaseline={tick.baseline}
              >
                {tick.label}
              </text>
            ))}
            {model.xTicks.map((tick) => (
              <text key={`${tick.anchor}-${tick.x}`} x={tick.x} y={model.height - 10} textAnchor={tick.anchor}>
                {tick.label}
              </text>
            ))}
          </svg>
          {labels.map((label) => (
            <span
              key={`label-${label.phase}`}
              className="band-label"
              aria-hidden="true"
              style={{
                left: `${((label.x / model.width) * 100).toFixed(3)}%`,
                fontSize: `${label.fontSize}px`,
              }}
            >
              {label.text}
            </span>
          ))}
          {pinned.map(({ callout, placement }) => (
            <p key={callout.phase} className="callout" style={calloutStyle(placement)}>
              <span className="callout-value mono">{callout.value}</span>
              <span className="callout-label">{callout.label}</span>
            </p>
          ))}
          </div>
        </div>
      </div>
      <div className="wrap tape-meta">
        <ul className="legend">
          <li>
            <span className="legend-swatch swatch-line" aria-hidden="true" />
            RFQ share
          </li>
          {TABLE_PHASES.map((phase) => (
            <li key={phase}>
              <span className={`legend-swatch band-${sessionBandName(phase)}`} aria-hidden="true" />
              {phaseLabel(phase)}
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
                  {formatEtStamp(item.ts)} {phaseLabel(item.phase)} RFQ {formatPercent(item.share)}
                </li>
              ),
            )}
          </ol>
        </details>
      </div>
    </div>
  );
}
