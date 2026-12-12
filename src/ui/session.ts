/** CSS class suffix for a session band. Unknown phases stay on the surface colour. */
export function sessionBandName(phase: string): "regular" | "after-hours" | "overnight" | "weekend" | "plain" {
  switch (phase) {
    case "REGULAR":
      return "regular";
    case "AFTER_HOURS":
      return "after-hours";
    case "OVERNIGHT_CLOSED":
      return "overnight";
    case "WEEKEND":
      return "weekend";
    default:
      return "plain";
  }
}

/** SVG fill for a session band. Uses identity tokens only. */
export function sessionBandFill(phase: string): string {
  switch (phase) {
    case "REGULAR":
      return "var(--nt-band-regular)";
    case "AFTER_HOURS":
      return "var(--nt-band-after-hours)";
    case "OVERNIGHT_CLOSED":
      return "var(--nt-band-overnight)";
    case "WEEKEND":
      return "var(--nt-band-weekend)";
    default:
      return "var(--nt-surface)";
  }
}
