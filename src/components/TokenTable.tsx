"use client";

import { useState } from "react";
import { StatusChip } from "./StatusChip.tsx";
import { TABLE_PHASES, TOP_ROW_COUNT } from "../ui/phases.ts";
import { shareChipKind, hasIssuerColumn, tokenTableCaption, visibleTokenRows, type TokenTableRow } from "../ui/rows.ts";
import { sessionBandName } from "../ui/session.ts";
import { phaseLabel } from "../ui/story.ts";
import { NO_TOKEN_MATCH, filterTokens, isFiltering } from "../ui/tokenFilter.ts";

export function TokenTable({ rows }: { rows: TokenTableRow[] }) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const filtering = isFiltering(query);
  const shown = filtering ? filterTokens(rows, query) : visibleTokenRows(rows, expanded);
  const showIssuer = hasIssuerColumn(rows);
  return (
    <div>
      <div className="table-filter">
        <div className="field">
          <label className="field-label" htmlFor="table-filter">
            Find a token
          </label>
          <input
            id="table-filter"
            className="text-input"
            type="text"
            value={query}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>
      <p className="caption table-caption" id="token-table-caption">
        {tokenTableCaption(shown.length, rows.length, filtering)}
      </p>
      {filtering && shown.length === 0 ? (
        <p className="exit-hint" role="status">
          {NO_TOKEN_MATCH}
        </p>
      ) : (
      <>
      <div className="scroll-frame scroll-wide">
        <div className="table-scroll" tabIndex={0} aria-label="Exit cost by session">
        <table className="data-table wide" aria-describedby="token-table-caption">
          <thead>
            <tr>
              <th scope="col" className="token">
                Token
              </th>
              {showIssuer ? <th scope="col">Issuer</th> : null}
              {TABLE_PHASES.map((phase) => (
                <th key={phase} scope="col" className={`phase band-${sessionBandName(phase)}`}>
                  {phaseLabel(phase)}
                </th>
              ))}
              <th scope="col">Flags</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.mint}>
                <th scope="row" className="token">
                  <span className="token-symbol">{row.tokenSymbol}</span>
                  <span className="token-underlying">{row.underlyingSymbol}</span>
                </th>
                {showIssuer ? <td className="issuer">{row.issuer}</td> : null}
                {TABLE_PHASES.map((phase) => {
                  const cell = row.cells[phase];
                  if (cell === undefined) {
                    return (
                      <td key={phase} className="num">
                        -
                      </td>
                    );
                  }
                  return (
                    <td key={phase} className="num">
                      {cell.noRoute ? (
                        <StatusChip kind="no-route">NO_ROUTE</StatusChip>
                      ) : cell.unusable ? (
                        <span className="no-usable" title={cell.costTitle ?? undefined}>
                          {cell.costLabel}
                          {cell.costHiddenText === null ? null : (
                            <span className="visually-hidden">{cell.costHiddenText}</span>
                          )}
                        </span>
                      ) : (
                        <span className="mono">{cell.costLabel}</span>
                      )}
                      {cell.rfqLabel !== null ? (
                        <span className="cell-chip">
                          <StatusChip kind={shareChipKind(cell.rfqCount, cell.okCount)}>{cell.rfqLabel}</StatusChip>
                        </span>
                      ) : null}
                    </td>
                  );
                })}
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
      <p className="scroll-cue scroll-wide">Scroll sideways for more sessions.</p>
      {!filtering && (rows.length > shown.length || expanded) ? (
        <button type="button" className="button button-quiet" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
          {expanded ? `Show ${TOP_ROW_COUNT} tokens` : `Show all ${rows.length} tokens`}
        </button>
      ) : null}
      </>
      )}
    </div>
  );
}
