import { getMarketSession } from "../core/session/marketSession.ts";
import { getRuntime } from "../server/runtime.ts";
import { ExitCheckPanel } from "../components/ExitCheckPanel.tsx";
import { SiteFooter } from "../components/SiteFooter.tsx";
import { SiteHeader } from "../components/SiteHeader.tsx";
import { CopyText, StoryPanels } from "../components/StoryPanels.tsx";
import { TimelineChart } from "../components/TimelineChart.tsx";
import { TokenTable } from "../components/TokenTable.tsx";
import { toTokenTableRows } from "../ui/rows.ts";
import { fallbackPanels, pickStoryToken, tokenPanels } from "../ui/story.ts";
import {
  NO_SUMMARY_HEADLINE,
  TAPE_HEADING,
  fallbackHeadlineParts,
  ruleCaption,
  sourceLine,
  storyHeadlineParts,
  tapeCaption,
  tokenSentenceParts,
} from "../ui/storyCopy.ts";
import { tapeCallouts } from "../ui/tape.ts";
import { initialMint, sortUniverseOptions } from "../ui/universeOptions.ts";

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
  const tokens = summary === null ? [] : Object.values(summary.tokens);
  const rows = summary === null ? [] : toTokenTableRows(tokens);
  const picked = pickStoryToken(tokens);
  const story =
    summary === null
      ? null
      : picked !== null
        ? {
            headline: storyHeadlineParts(picked),
            panels: tokenPanels(picked),
            caption: ruleCaption("token", tokens.length),
            panelsLabel: `Exit cost by session for ${picked.tokenSymbol}, $25,000 sell`,
          }
        : {
            headline: fallbackHeadlineParts(summary.headline, session.phase),
            panels: fallbackPanels(summary.headline),
            caption: ruleCaption("fallback", tokens.length),
            panelsLabel: "RFQ share by session across all tokens, $25,000 sell",
          };

  return (
    <>
      <SiteHeader phase={session.phase} nyTime={session.nyTime} />
      <main className="page">
        <section className="story wrap" aria-labelledby="story-heading">
          <div className="lede">
            <h1 id="story-heading" className="story-headline">
              {story === null ? NO_SUMMARY_HEADLINE : <CopyText parts={story.headline} />}
            </h1>
            {summary === null ? null : (
              <p className="source-line">{sourceLine(summary.meta.firstTs, summary.meta.lastTs, summary.meta.passes)}</p>
            )}
          </div>
          {summary === null || story === null ? (
            <p className="empty">
              No tape summary is loaded. Recorded quotes will appear here when a summary file is present.
            </p>
          ) : (
            <>
              <StoryPanels panels={story.panels} label={story.panelsLabel} />
              <p className="rule-caption">{story.caption}</p>
            </>
          )}
          <div className="story-bottom">
            {summary === null ? null : (
              <p className="token-sentence">
                <CopyText parts={tokenSentenceParts(summary.headline, session.phase, tokens.length)} />
              </p>
            )}
            <ExitCheckPanel options={options} initialMint={initialMint(options, picked === null ? null : picked.mint)} />
          </div>
        </section>
        <section className="tape-section section" aria-labelledby="timeline-heading">
          <div className="wrap">
            <h2 id="timeline-heading">{TAPE_HEADING}</h2>
          </div>
          {summary === null || summary.timeline.length === 0 ? (
            <div className="wrap">
              <p className="empty">No passes to chart.</p>
            </div>
          ) : (
            <TimelineChart
              entries={summary.timeline}
              callouts={tapeCallouts(summary.headline, session.phase)}
              caption={tapeCaption(tokens.length, summary.meta.passes)}
            />
          )}
        </section>
        <section className="section wrap" aria-labelledby="table-heading">
          <h2 id="table-heading">Exit cost by session</h2>
          {rows.length === 0 ? <p className="empty">No token rows to show.</p> : <TokenTable rows={rows} />}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
