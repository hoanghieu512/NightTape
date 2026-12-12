import { formatSessionChip } from "../ui/format.ts";
import { sessionBandName } from "../ui/session.ts";

export function SiteHeader({ phase, nyTime }: { phase: string; nyTime: string }) {
  return (
    <header className="site-header">
      <div className="brand">
        <div className="mark-wrap">
          <img src="/brand/logo-mark.svg" width={40} height={40} alt="" />
        </div>
        <h1>Night Tape</h1>
      </div>
      <p className={`session-chip band-${sessionBandName(phase)}`}>
        <span className="visually-hidden">New York session. </span>
        {formatSessionChip(phase, nyTime)}
      </p>
      <p className="subtitle">
        Observed sell quotes for tokenized US stocks on Solana, recorded every 30 minutes across the New York session.
      </p>
    </header>
  );
}
