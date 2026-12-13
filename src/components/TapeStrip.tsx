"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { isStepKey, nearestPassIndex, readoutText, stepPassIndex, type ReadoutPass } from "../ui/readout.ts";

export type StripPoint = ReadoutPass & {
  /** Position in chart units. */
  x: number;
  y: number;
};

/**
 * The interactive part of the tape chart: one readout above the strip, and a chart box that follows the pointer
 * or the arrow keys. The server renders the SVG and labels and passes them in as children.
 * `underlay` holds the edge-to-edge band colour blocks that sit behind the box.
 */
export function TapeStrip({
  points,
  chartWidth,
  chartHeight,
  underlay,
  children,
}: {
  points: StripPoint[];
  chartWidth: number;
  chartHeight: number;
  underlay: ReactNode;
  children: ReactNode;
}) {
  const [active, setActive] = useState<number | null>(null);
  const hovering = useRef(false);
  const focused = useRef(false);
  const current = active === null ? null : (points[active] ?? null);

  function onPointer(event: PointerEvent<HTMLDivElement>): void {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    hovering.current = true;
    const fraction = (event.clientX - rect.left) / rect.width;
    setActive(
      nearestPassIndex(
        points.map((point) => point.x),
        fraction,
        chartWidth,
      ),
    );
  }

  function onPointerLeave(): void {
    hovering.current = false;
    if (!focused.current) setActive(null);
  }

  function onFocus(): void {
    focused.current = true;
  }

  function onBlur(): void {
    focused.current = false;
    if (!hovering.current) setActive(null);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (!isStepKey(event.key) || points.length === 0) return;
    event.preventDefault();
    setActive((value) => stepPassIndex(value, points.length, event.key));
  }

  return (
    <>
      <div className="wrap">
        <p className="chart-readout mono" aria-live="polite">
          {readoutText(current)}
        </p>
      </div>
      <div className="tape-scroll" tabIndex={0} aria-label="RFQ coverage chart">
        <div className="tape-canvas">
          {underlay}
          <div
            className="tape-box"
            role="group"
            tabIndex={0}
            aria-label="RFQ share by pass. Use the left and right arrow keys to move between passes, Home and End to jump."
            onPointerMove={onPointer}
            onPointerDown={onPointer}
            onPointerLeave={onPointerLeave}
            onFocus={onFocus}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          >
            {children}
            {current === null ? null : (
              <svg
                className="tape-marker"
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                aria-hidden="true"
                focusable="false"
              >
                <line className="tape-guide" x1={current.x} x2={current.x} y1={0} y2={chartHeight} />
                <circle className="tape-dot" cx={current.x} cy={current.y} r={5} />
              </svg>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
