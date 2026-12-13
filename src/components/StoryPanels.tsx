import type { CSSProperties } from "react";
import { sessionBandName } from "../ui/session.ts";
import { STORY_BAR_MIN_PX, type StoryPanel } from "../ui/story.ts";
import type { CopyPart } from "../ui/storyCopy.ts";

/** Copy with the number parts in mono accent. */
export function CopyText({ parts }: { parts: readonly CopyPart[] }) {
  return (
    <>
      {parts.map((part, index) =>
        part.num === true ? (
          <span key={`${index}-${part.text}`} className="mono story-num">
            {part.text}
          </span>
        ) : (
          <span key={`${index}-${part.text}`}>{part.text}</span>
        ),
      )}
    </>
  );
}

function barStyle(percent: number): CSSProperties {
  return { height: `max(${STORY_BAR_MIN_PX}px, ${percent.toFixed(2)}%)` };
}

/** Four session band panels in one row. Each one carries its plain phase name as text. */
export function StoryPanels({ panels, label }: { panels: readonly StoryPanel[]; label: string }) {
  return (
    <ul className="band-panels" aria-label={label}>
      {panels.map((panel) => (
        <li key={panel.phase} className={`band-panel band-${sessionBandName(panel.phase)}`}>
          <p className="panel-phase">{panel.label}</p>
          <div className="panel-track" aria-hidden="true">
            {panel.tone === "none" ? null : <span className="panel-bar" style={barStyle(panel.barPercent)} />}
          </div>
          <p className="panel-value mono">{panel.value}</p>
          <p className="panel-detail mono">
            <span className={`tone-${panel.tone}`}>{panel.detailStrong}</span>
            {panel.detailRest}
          </p>
        </li>
      ))}
    </ul>
  );
}
