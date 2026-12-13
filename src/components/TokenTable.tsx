"use client";

import { useState } from "react";
import { StatusChip } from "./StatusChip.tsx";
import { TABLE_PHASES, TOP_ROW_COUNT } from "../ui/phases.ts";
import { shareChipKind, hasIssuerColumn, tokenTableCaption, visibleTokenRows, type TokenTableRow } from "../ui/rows.ts";
import { sessionBandName } from "../ui/session.ts";
import { phaseLabel } from "../ui/story.ts";

export function TokenTable({ rows }: { rows: TokenTableRow[] }) {
  const [expanded, setExpanded] = useState(false);
  const shown = visibleTokenRows(rows, expanded);
  const showIssuer = hasIssuerColumn(rows);
  return (
    <div>
      <p className="caption table-caption" id="token-table-caption">
        {tokenTableCaption(shown.length, rows.length)}
      </p>
      <div className="scroll-frame">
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
                        <span className="no-usable" role="img" title={cell.costTitle ?? undefined} aria-label={cell.costAriaLabel ?? undefined}>
                          {cell.costLabel}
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
      <p className="scroll-cue">Scroll sideways for more sessions.</p>
      {rows.length > shown.length || expanded ? (
        <button type="button" className="button button-quiet" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
          {expanded ? `Show ${TOP_ROW_COUNT} tokens` : `Show all ${rows.length} tokens`}
        </button>
      ) : null}
    </div>
  );
}
