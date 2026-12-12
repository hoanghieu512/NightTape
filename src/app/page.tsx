import { getMarketSession } from "../core/session/marketSession.ts";
import { getRuntime } from "../server/runtime.ts";
import { ExitCheckPanel } from "../components/ExitCheckPanel.tsx";
import { HeroCompare } from "../components/HeroCompare.tsx";
import { SiteFooter } from "../components/SiteFooter.tsx";
import { SiteHeader } from "../components/SiteHeader.tsx";
import { TimelineChart } from "../components/TimelineChart.tsx";
import { TokenTable } from "../components/TokenTable.tsx";
import { toTokenTableRows } from "../ui/rows.ts";
import { defaultMint, sortUniverseOptions } from "../ui/universeOptions.ts";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const runtime = getRuntime();
  const session = getMarketSession(runtime.now());
  const [summary, universe] = await Promise.all([runtime.getSummary(), runtime.getUniverse()]);
  const options = sortUniverseOptions(
    (universe === null ? [] : universe.entries).map((entry) => ({
      mint: entry.mint,
      tokenSymbol: entry.tokenSymbol,
      underlyingSymbol: entry.underlyingSymbol,
    })),
  );
  const rows = summary === null ? [] : toTokenTableRows(Object.values(summary.tokens));

  return (
    <main className="page">
      <SiteHeader phase={session.phase} nyTime={session.nyTime} />
      <section className="section" aria-labelledby="tonight-heading">
        <h2 id="tonight-heading">Tonight vs the day</h2>
        {summary === null ? (
          <p className="empty">
            No tape summary is loaded. Recorded quotes will appear here when a summary file is present.
          </p>
        ) : (
          <HeroCompare
            currentPhase={session.phase}
            headline={summary.headline}
            firstTs={summary.meta.firstTs}
            lastTs={summary.meta.lastTs}
            passes={summary.meta.passes}
          />
        )}
      </section>
      <section className="section" aria-labelledby="exit-heading">
        <h2 id="exit-heading">Live exit check</h2>
        <ExitCheckPanel options={options} initialMint={defaultMint(options)} />
      </section>
      <section className="section" aria-labelledby="table-heading">
        <h2 id="table-heading">Exit cost by session</h2>
        {rows.length === 0 ? <p className="empty">No token rows to show.</p> : <TokenTable rows={rows} />}
      </section>
      <section className="section" aria-labelledby="timeline-heading">
        <h2 id="timeline-heading">RFQ coverage by pass</h2>
        {summary === null || summary.timeline.length === 0 ? (
          <p className="empty">No passes to chart.</p>
        ) : (
          <TimelineChart entries={summary.timeline} />
        )}
      </section>
      <SiteFooter />
    </main>
  );
}
