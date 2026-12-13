import { formatSessionChip } from "../ui/format.ts";
import { sessionBandName } from "../ui/session.ts";
import { phaseLabel } from "../ui/story.ts";

/** Slim header: logo and wordmark on the left, the session chip on the right. The page's single h1 is the story headline. */
export function SiteHeader({ phase, nyTime }: { phase: string; nyTime: string }) {
  return (
    <header className="site-header wrap">
      <div className="brand">
        <div className="mark-wrap">
          <img src="/brand/logo-mark.svg" width={32} height={32} alt="" />
        </div>
        <p className="brand-name">Night Tape</p>
      </div>
      <p className={`session-chip band-${sessionBandName(phase)}`}>
        <span className="visually-hidden">New York session. </span>
        {formatSessionChip(phaseLabel(phase), nyTime)}
      </p>
    </header>
  );
}
