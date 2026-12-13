import type { CSSProperties } from "react";
import type { TimelineEntry } from "../tape/summary.ts";
import { TapeStrip } from "./TapeStrip.tsx";
import { formatEtAxis, formatEtStamp, formatPercent, formatShareTick } from "../ui/format.ts";
import { TABLE_PHASES } from "../ui/phases.ts";
import { sessionBandFill, sessionBandName } from "../ui/session.ts";
import { phaseLabel } from "../ui/story.ts";
import { bandLabels, bandRuns, calloutPlacement, edgeBandPhases, fullBleedRuns, type TapeCallout } from "../ui/tape.ts";
import {
  ISOLATED_DOT_RADIUS,
  TIMELINE_SUMMARY,
  buildTimelineChart,
  isolatedPoints,
  timelineCaptions,
  type TimelineInput,
} from "../ui/timeline.ts";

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
 * Outside the box, two bleed blocks repeat the colour of the band that touches each plot edge, at the same top and
 * height as the SVG band rects. A side where a gap touches the plot edge has no bleed. `.tape-rule` carries the
 * bottom border line across. Both are plain CSS, no measuring.
 * The caption and the legend stay in the content column. Below 1000px the canvas keeps a 1000px minimum and scrolls
 * sideways, and the call-outs are a static row above the strip. From 1000px they are pinned over their bands.
 * A call-out that has no room to be pinned stays in the static row at every width.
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
  const rawRuns = bandRuns(model);
  const runs = fullBleedRuns(rawRuns, model.width, model.plot);
  const labels = bandLabels(runs, model.width, model.plot.x);
  const stripBottom = model.plot.y + model.plot.height;
  const edges = edgeBandPhases(rawRuns, model.plot);
  const bleedHeight = `${((stripBottom / model.height) * 100).toFixed(4)}%`;
  const placed = callouts.map((callout) => ({
    callout,
    placement: calloutPlacement(model, callout.phase, callout.label),
  }));
  const pinned = placed.flatMap(({ callout, placement }) => (placement === null ? [] : [{ callout, placement }]));
  const allPinned = pinned.length === callouts.length;
  const isolated = isolatedPoints(model);
  return (
    <div className="tape-chart">
      <div className="wrap">
        <p className="chart-summary">{caption}</p>
      </div>
      {callouts.length > 0 ? (
        <div className="wrap">
          <div className={allPinned ? "callouts-static callouts-static-all-pinned" : "callouts-static"}>
            {placed.map(({ callout, placement }) => (
              <p
                key={callout.phase}
                className={placement === null ? "callout-static" : "callout-static callout-static-pinned"}
              >
                <span className="callout-value mono">{callout.value}</span>
                <span className="callout-label">{callout.label}</span>
              </p>
            ))}
          </div>
        </div>
      ) : null}
      <TapeStrip
        points={model.points.map((point) => ({
          x: point.x,
          y: point.y,
          ts: point.ts,
          phase: point.phase,
          share: point.share,
        }))}
        chartWidth={model.width}
        chartHeight={model.height}
        underlay={
          <>
            {edges.left === null ? null : (
              <div
                className="tape-bleed tape-bleed-left"
                aria-hidden="true"
                style={{ height: bleedHeight, background: sessionBandFill(edges.left) }}
              />
            )}
            {edges.right === null ? null : (
              <div
                className="tape-bleed tape-bleed-right"
                aria-hidden="true"
                style={{ height: bleedHeight, background: sessionBandFill(edges.right) }}
              />
            )}
            <div className="tape-rule" aria-hidden="true" style={{ top: bleedHeight }} />
          </>
        }
      >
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
            {isolated.map((point) => (
              <circle
                key={`dot-${point.ts}`}
                className="isolated-dot"
                cx={point.x}
                cy={point.y}
                r={ISOLATED_DOT_RADIUS}
                fill="var(--nt-accent)"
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
      </TapeStrip>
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
          <div className="pass-table-box" tabIndex={0} aria-label="Pass values">
            <table className="pass-table">
              <thead>
                <tr>
                  <th scope="col">Time (ET)</th>
                  <th scope="col">Session</th>
                  <th scope="col" className="num">
                    RFQ share
                  </th>
                </tr>
              </thead>
              <tbody>
                {captions.map((item, index) =>
                  item.kind === "gap" ? (
                    <tr key={`gap-${index}`} className="pass-gap">
                      <td colSpan={3}>Gap, more than 45 minutes.</td>
                    </tr>
                  ) : (
                    <tr key={`${item.ts}-${index}`}>
                      <td className="mono">{formatEtAxis(item.ts)}</td>
                      <td>{phaseLabel(item.phase)}</td>
                      <td className="num mono">{item.share === null ? "no data" : formatShareTick(item.share)}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </div>
  );
}
