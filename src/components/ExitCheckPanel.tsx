"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { StatusChip } from "./StatusChip.tsx";
import {
  EXIT_CANCELLED_MESSAGE,
  EXIT_NETWORK_MESSAGE,
  EXIT_UNREADABLE_MESSAGE,
  benchmarkLine,
  exitCaption,
  exitCostNote,
  interpretExitHttp,
  isAbortError,
  type LiveQuoteRow,
} from "../ui/exitView.ts";
import { formatPercent, formatSellSize, formatUsd } from "../ui/format.ts";
import { routeChipKind } from "../ui/routeLabel.ts";
import { NO_TOKEN_MATCH, filterOptionsKeepSelected, isFiltering, selectionAfterFilter } from "../ui/tokenFilter.ts";
import type { UniverseOption } from "../ui/universeOptions.ts";

type PanelState =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "cancelled" }
  | { phase: "error"; message: string }
  | { phase: "ready"; label: string; caption: string; benchmark: string; note: string; quotes: LiveQuoteRow[] };

export function ExitCheckPanel({ options, initialMint }: { options: UniverseOption[]; initialMint: string }) {
  const [mint, setMint] = useState(initialMint);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<PanelState>({ phase: "idle" });
  const requestSeq = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const cancelButton = useRef<HTMLButtonElement | null>(null);
  const submitButton = useRef<HTMLButtonElement | null>(null);
  const restoreFocus = useRef(false);

  const filtered = filterOptionsKeepSelected(options, query, mint);
  const noMatch = isFiltering(query) && filtered.matchCount === 0;

  // The submit button and the select are disabled while a check runs, so focus moves to Cancel. It returns to the
  // submit button after a cancel.
  useEffect(() => {
    if (busy) {
      cancelButton.current?.focus();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      submitButton.current?.focus();
    }
  }, [busy]);

  useEffect(() => () => controller.current?.abort(), []);

  async function run(): Promise<void> {
    if (mint === "" || busy) return;
    const selected = options.find((option) => option.mint === mint);
    const label = selected === undefined ? mint : `${selected.tokenSymbol} (${selected.underlyingSymbol})`;
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setState({ phase: "loading" });
    try {
      const response = await fetch(`/api/exit?mint=${encodeURIComponent(mint)}`, {
        cache: "no-store",
        signal: abort.signal,
      });
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        if (seq !== requestSeq.current) return;
        setState({ phase: "error", message: EXIT_UNREADABLE_MESSAGE });
        return;
      }
      if (seq !== requestSeq.current) return;
      const view = interpretExitHttp(response.status, body);
      if (!view.ok) {
        setState({ phase: "error", message: view.message });
        return;
      }
      setState({
        phase: "ready",
        label,
        caption: exitCaption(view.fromCache, view.fetchedAt),
        benchmark: benchmarkLine(view.benchmark),
        note: exitCostNote(view.benchmark.markSource),
        quotes: view.quotes,
      });
    } catch (error) {
      if (seq !== requestSeq.current || isAbortError(error)) return;
      setState({ phase: "error", message: EXIT_NETWORK_MESSAGE });
    } finally {
      if (seq === requestSeq.current) {
        controller.current = null;
        setBusy(false);
      }
    }
  }

  function cancel(): void {
    if (!busy) return;
    // Bumping the sequence makes any late response from the aborted request stale.
    requestSeq.current += 1;
    controller.current?.abort();
    controller.current = null;
    restoreFocus.current = true;
    setBusy(false);
    setState({ phase: "cancelled" });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void run();
  }

  function onKeyDown(event: KeyboardEvent<HTMLFormElement>): void {
    if (event.key === "Escape" && busy) {
      event.preventDefault();
      cancel();
    }
  }

  return (
    <div className="exit-check" id="exit-check">
      <div className="exit-control">
        <form className="exit-form" aria-label="Live exit check" onSubmit={onSubmit} onKeyDown={onKeyDown}>
          <div className="field">
            <label className="field-label" htmlFor="exit-filter">
              Filter tokens
            </label>
            <input
              id="exit-filter"
              className="text-input"
              type="text"
              value={query}
              autoComplete="off"
              spellCheck={false}
              disabled={options.length === 0 || busy}
              onChange={(event) => {
                const next = event.target.value;
                setQuery(next);
                setMint(selectionAfterFilter(options, next, mint));
              }}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="exit-mint">
              Token
            </label>
            <select
              id="exit-mint"
              className="select"
              value={mint}
              disabled={options.length === 0 || busy}
              onChange={(event) => setMint(event.target.value)}
            >
              {options.length === 0 ? <option value="">No token list is loaded</option> : null}
              {filtered.options.map((option) => (
                <option key={option.mint} value={option.mint}>
                  {option.tokenSymbol} ({option.underlyingSymbol})
                </option>
              ))}
            </select>
            {noMatch ? (
              <p className="exit-hint" role="status">
                {NO_TOKEN_MATCH}
              </p>
            ) : null}
          </div>
          <div className="exit-actions">
            <button
              ref={submitButton}
              type="submit"
              className="button"
              disabled={busy || mint === "" || noMatch}
              aria-busy={busy}
            >
              {busy ? "Checking 3 sell sizes..." : "Check exit now"}
            </button>
            {busy ? (
              <button ref={cancelButton} type="button" className="button button-secondary" onClick={cancel}>
                Cancel
              </button>
            ) : null}
          </div>
        </form>
        <p className="exit-status" aria-live="polite">
          {state.phase === "loading" ? "Checking the exit." : state.phase === "cancelled" ? EXIT_CANCELLED_MESSAGE : ""}
        </p>
        <p className="exit-hint">Current sell quotes for one token. Nothing runs until you press the button.</p>
      </div>
      <div className="exit-live" aria-live="polite">
        {state.phase === "error" ? (
          <p className="notice" role="alert">
            {state.message}
          </p>
        ) : null}
        {state.phase === "ready" ? (
          <div className="exit-result">
            <h2 className="exit-result-heading">{state.label}</h2>
            {state.benchmark === "" ? null : <p className="exit-benchmark">{state.benchmark}</p>}
            <div className="scroll-frame">
              <div className="table-scroll" tabIndex={0} aria-label="Live sell quotes">
                <table className="data-table quotes">
                  <caption>{state.caption}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Sell size</th>
                      <th scope="col" className="num">
                        USD received
                      </th>
                      <th scope="col" className="num">
                        Exit cost
                      </th>
                      <th scope="col">Route</th>
                      <th scope="col">Flags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.quotes.map((row) => (
                      <tr key={row.usd}>
                        <th scope="row">{formatSellSize(row.usd)}</th>
                        <td className="num mono">{formatUsd(row.outUsd)}</td>
                        <td className="num mono">{formatPercent(row.exitCost)}</td>
                        <td>
                          {row.route === "-" ? (
                            "-"
                          ) : (
                            <StatusChip kind={routeChipKind(row.route)}>{row.route}</StatusChip>
                          )}
                        </td>
                        <td>
                          {row.flags.length === 0 ? (
                            "-"
                          ) : (
                            <span className="chip-row">
                              {row.flags.map((flag) => (
                                <StatusChip key={flag} kind="flag">
                                  {flag}
                                </StatusChip>
                              ))}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="scroll-cue">Scroll sideways for exit cost and route.</p>
            <p className="caption">{state.note}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
