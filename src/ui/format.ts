const ET_FORMAT = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hourCycle: "h23",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

type EtFields = {
  day: string;
  month: string;
  year: string;
  hour: string;
  minute: string;
};

function groupInteger(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** New York wall-clock fields for an ISO instant. December dates are EST (UTC-5). */
function etFields(iso: string): EtFields | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const bag: Record<string, string> = {};
  for (const part of ET_FORMAT.formatToParts(date)) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  const day = bag.day;
  const month = bag.month;
  const year = bag.year;
  const minuteRaw = bag.minute;
  const hourRaw = bag.hour;
  if (
    day === undefined ||
    month === undefined ||
    year === undefined ||
    minuteRaw === undefined ||
    hourRaw === undefined
  ) {
    return null;
  }
  const hourNum = Number(hourRaw);
  const minuteNum = Number(minuteRaw);
  if (!Number.isFinite(hourNum) || !Number.isFinite(minuteNum)) return null;
  return {
    day,
    month,
    year,
    hour: String(hourNum % 24).padStart(2, "0"),
    minute: String(minuteNum).padStart(2, "0"),
  };
}

/**
 * Formats a fraction as an en-US percent with two decimal places.
 * `null`, `NaN`, and non-finite values render as "-".
 * `0.01` is `1.00%`.
 */
export function formatPercent(value: number | null): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  const fixed = Math.abs(value * 100).toFixed(2);
  const [whole, frac] = fixed.split(".");
  if (whole === undefined || frac === undefined) return "-";
  const sign = value < 0 && fixed !== "0.00" ? "-" : "";
  return `${sign}${groupInteger(whole)}.${frac}%`;
}

/** Whole percent for shares of tokens, rounded half up. `0.4667` is `47%`. */
export function formatShare(value: number | null): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  return `${Math.floor(value * 100 + 0.5 + 1e-9)}%`;
}

/** Integer percent for chart axis ticks. `0.5` is `50%`. */
export function formatShareTick(value: number): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  return `${Math.round(value * 100)}%`;
}

/** en-US dollars with cents. `null` and non-finite values render as "-". */
export function formatUsd(value: number | null): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  const fixed = Math.abs(value).toFixed(2);
  const [whole, frac] = fixed.split(".");
  if (whole === undefined || frac === undefined) return "-";
  const sign = value < 0 && fixed !== "0.00" ? "-" : "";
  return `${sign}$${groupInteger(whole)}.${frac}`;
}

/** Whole-dollar sell size, for example `25000` as `$25,000`. */
export function formatSellSize(usd: number): string {
  if (typeof usd !== "number" || !Number.isFinite(usd)) return "-";
  const whole = Math.round(Math.abs(usd));
  const negative = usd < 0 && whole !== 0;
  return `${negative ? "-" : ""}$${groupInteger(String(whole))}`;
}

/** Clock only, such as `22:14 ET`. Invalid input is "-". */
export function formatEtTime(iso: string | null): string {
  if (iso === null) return "-";
  const fields = etFields(iso);
  if (fields === null) return "-";
  return `${fields.hour}:${fields.minute} ET`;
}

/** Date and clock, such as `12 Dec 2026, 10:14 ET`. */
export function formatEtStamp(iso: string | null): string {
  if (iso === null) return "-";
  const fields = etFields(iso);
  if (fields === null) return "-";
  return `${fields.day} ${fields.month} ${fields.year}, ${fields.hour}:${fields.minute} ET`;
}

/** Short axis label without the zone suffix, such as `12 Dec 10:14`. */
export function formatEtAxis(iso: string): string {
  const fields = etFields(iso);
  if (fields === null) return "-";
  return `${fields.day} ${fields.month} ${fields.hour}:${fields.minute}`;
}

/** `OVERNIGHT_CLOSED, 22:14 ET` from a session phase and `HH:MM:SS` wall time. */
export function formatSessionChip(phase: string, nyTime: string): string {
  const match = /^(\d{2}:\d{2})/.exec(nyTime);
  const clock = match?.[1] ?? "";
  if (phase === "" && clock === "") return "-";
  if (phase === "") return `${clock} ET`;
  if (clock === "") return phase;
  return `${phase}, ${clock} ET`;
}

/** `Recorded from ... to ... (N passes).` Missing timestamps render as "-". */
export function formatRecordedRange(firstTs: string | null, lastTs: string | null, passes: number): string {
  return `Recorded from ${formatEtStamp(firstTs)} to ${formatEtStamp(lastTs)} (${passes} passes).`;
}
