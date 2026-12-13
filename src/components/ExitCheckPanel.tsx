"use client";

import { useRef, useState, type FormEvent } from "react";
import { StatusChip } from "./StatusChip.tsx";
import {
  EXIT_NETWORK_MESSAGE,
  EXIT_UNREADABLE_MESSAGE,
  benchmarkLine,
  exitCaption,
  interpretExitHttp,
  type LiveQuoteRow,
} from "../ui/exitView.ts";
import { formatPercent, formatSellSize, formatUsd } from "../ui/format.ts";
import { routeChipKind } from "../ui/routeLabel.ts";
import { EXIT_COST_NOTE } from "../ui/rows.ts";
import type { UniverseOption } from "../ui/universeOptions.ts";

type PanelState =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; label: string; caption: string; benchmark: string; quotes: LiveQuoteRow[] };

export function ExitCheckPanel({ options, initialMint }: { options: UniverseOption[]; initialMint: string }) {
  const [mint, setMint] = useState(initialMint);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<PanelState>({ phase: "idle" });
  const requestSeq = useRef(0);

  async function run(): Promise<void> {
    if (mint === "" || busy) return;
    const selected = options.find((option) => option.mint === mint);
    const label = selected === undefined ? mint : `${selected.tokenSymbol} (${selected.underlyingSymbol})`;
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    setBusy(true);
    setState({ phase: "loading" });
    try {
      const response = await fetch(`/api/exit?mint=${encodeURIComponent(mint)}`, { cache: "no-store" });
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
        quotes: view.quotes,
      });
    } catch {
      if (seq !== requestSeq.current) return;
      setState({ phase: "error", message: EXIT_NETWORK_MESSAGE });
    } finally {
      if (seq === requestSeq.current) setBusy(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void run();
  }

  return (
    <div className="exit-check" id="exit-check">
      <div className="exit-control">
        <form className="exit-form" aria-label="Live exit check" onSubmit={onSubmit}>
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
              {options.map((option) => (
                <option key={option.mint} value={option.mint}>
                  {option.tokenSymbol} ({option.underlyingSymbol})
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="button" disabled={busy || mint === ""} aria-busy={busy}>
            {busy ? "Checking 3 sell sizes..." : "Check exit now"}
          </button>
        </form>
        {state.phase === "loading" ? (
          <p className="exit-status" role="status">
            Checking the exit.
          </p>
        ) : null}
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
            <p className="caption">{EXIT_COST_NOTE}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
