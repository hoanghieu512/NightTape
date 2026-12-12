# Night Tape identity

Files: `public/brand/logo-mark.svg`, `public/brand/logo-wordmark.svg`, `public/brand/logo-mark-mono.svg`, `public/brand/favicon.svg`.

## Concept

The mark is a strip of tape: a price line that climbs, then dips and fades into a dimmer segment beneath a crescent moon. The moon is night, when the product matters most; the dimmed tail is the thinning of market-maker quotes after 20:00 New York time. The look is deep navy with a pale moonlight accent: quiet, exact and calm, with no hype.

## Colour tokens

Dark theme first. Background and surface are the page layers; the four session bands are tinted panels that always carry a text label.

| Token | Hex | Role |
| --- | --- | --- |
| --nt-bg | #0E1220 | Page background |
| --nt-surface | #161B2E | Cards, tables, panels |
| --nt-border | #2A3150 | Hairlines and dividers (not used for text) |
| --nt-text | #E8ECF8 | Primary text and numbers |
| --nt-text-muted | #9AA3C0 | Secondary text, captions, labels |
| --nt-accent | #8DB2FF | Brand accent, links, focus ring, chart line |
| --nt-rfq | #4FD1C5 | Route RFQ (market maker, best) |
| --nt-aggregator | #B8A1FF | Route AGGREGATOR (AMM pools) |
| --nt-no-route | #FF7A8A | NO_ROUTE (cannot sell) |
| --nt-flag | #F09A5B | Data flags MARK_SUSPECT and QUOTE_SUSPECT |
| --nt-band-regular | #16304A | Session band REGULAR |
| --nt-band-after-hours | #2B2650 | Session band AFTER_HOURS |
| --nt-band-overnight | #07091A | Session band OVERNIGHT_CLOSED |
| --nt-band-weekend | #2A2A33 | Session band WEEKEND |

### Contrast (WCAG 2.x, computed, rounded to 0.1)

Every pair below reaches AA 4.5:1 for body text.

| Foreground | Background | Ratio |
| --- | --- | --- |
| --nt-text | --nt-bg | 15.8 |
| --nt-text | --nt-surface | 14.4 |
| --nt-text-muted | --nt-bg | 7.4 |
| --nt-text-muted | --nt-surface | 6.8 |
| --nt-accent | --nt-bg | 8.8 |
| --nt-accent | --nt-surface | 8.1 |
| --nt-bg | --nt-accent | 8.8 |
| --nt-rfq | --nt-bg | 10.0 |
| --nt-rfq | --nt-surface | 9.1 |
| --nt-aggregator | --nt-bg | 8.5 |
| --nt-aggregator | --nt-surface | 7.8 |
| --nt-no-route | --nt-bg | 7.5 |
| --nt-no-route | --nt-surface | 6.8 |
| --nt-flag | --nt-bg | 8.4 |
| --nt-flag | --nt-surface | 7.7 |
| --nt-text | --nt-band-regular | 11.4 |
| --nt-text | --nt-band-after-hours | 11.9 |
| --nt-text | --nt-band-overnight | 16.7 |
| --nt-text | --nt-band-weekend | 12.1 |

### Other tokens

| Token | Value | Role |
| --- | --- | --- |
| --nt-font-sans | Inter | UI text |
| --nt-font-mono | IBM Plex Mono | Numbers in tables and the hero |
| --nt-space-1 | 4px | Smallest gap |
| --nt-space-2 | 8px | Tight gap |
| --nt-space-3 | 12px | Control padding |
| --nt-space-4 | 16px | Default gap |
| --nt-space-6 | 24px | Card padding |
| --nt-space-8 | 32px | Section gap |
| --nt-space-12 | 48px | Page block gap |
| --nt-radius-sm | 6px | Chips, inputs |
| --nt-radius-md | 12px | Cards |

### Ready-to-paste CSS

```css
:root {
  --nt-bg: #0E1220;
  --nt-surface: #161B2E;
  --nt-border: #2A3150;
  --nt-text: #E8ECF8;
  --nt-text-muted: #9AA3C0;
  --nt-accent: #8DB2FF;
  --nt-rfq: #4FD1C5;
  --nt-aggregator: #B8A1FF;
  --nt-no-route: #FF7A8A;
  --nt-flag: #F09A5B;
  --nt-band-regular: #16304A;
  --nt-band-after-hours: #2B2650;
  --nt-band-overnight: #07091A;
  --nt-band-weekend: #2A2A33;
  --nt-font-sans: var(--font-inter), system-ui, sans-serif;
  --nt-font-mono: var(--font-plex-mono), ui-monospace, monospace;
  --nt-space-1: 4px;
  --nt-space-2: 8px;
  --nt-space-3: 12px;
  --nt-space-4: 16px;
  --nt-space-6: 24px;
  --nt-space-8: 32px;
  --nt-space-12: 48px;
  --nt-radius-sm: 6px;
  --nt-radius-md: 12px;
}
```

## Typography

Both fonts load through `next/font/google`: sans is `Inter` (variable `--font-inter`), numbers use `IBM_Plex_Mono` in code, spelled "IBM Plex Mono" by Google Fonts (variable `--font-plex-mono`).
All numbers use `font-variant-numeric: tabular-nums`, in both fonts, so columns align and live values do not jitter.

| Use | Font | Size / line height | Weight |
| --- | --- | --- | --- |
| Hero number | IBM Plex Mono | 56px / 60px | 500 |
| Heading 1 | Inter | 32px / 40px | 600 |
| Heading 2 | Inter | 22px / 30px | 600 |
| Body | Inter | 16px / 24px | 400 |
| Table | IBM Plex Mono for numbers, Inter for names | 14px / 20px | 400 |
| Caption | Inter | 12px / 16px | 400 |

## Usage rules

### Logo

- Clear space: keep at least one quarter of the mark width (16 units on the 64 unit mark) free on every side.
- Minimum size: mark 16px, wordmark 24px high. Below 24px use `favicon.svg`.
- On a light or single-colour background use `logo-mark-mono.svg` with `color` set to the text colour.
- The wordmark text is light (`--nt-text`), so `logo-wordmark.svg` is for dark backgrounds only; on light backgrounds pair the mono mark with live text in the page font.

Do:
- Use the mark on `--nt-bg` or `--nt-surface`.
- Use `favicon.svg` for 16 to 32px.
- Keep the mark and wordmark proportions as supplied.
- Use the mono mark in one colour with enough contrast.

Don't:
- Do not recolour the moon or the line to a status colour.
- Do not stretch, rotate, outline or add shadows.
- Do not use neon green or a green-on-black treatment.
- Do not place the mark on busy images or on a session band tint.
- Do not redraw the wordmark in another typeface.

### CoinGecko attribution

- Text: "Data provided by CoinGecko", the whole phrase linked to https://www.coingecko.com/.
- Placement: page footer on every page, left-aligned with the content column, after a `--nt-space-8` gap.
- Style: Caption size (12px), `--nt-text-muted`, link underlined and turning `--nt-accent` on hover and focus. Never hidden, never smaller than 12px.

### Colour is never the only signal

- Every status colour is paired with its text label: RFQ, AGGREGATOR, NO_ROUTE, MARK_SUSPECT, QUOTE_SUSPECT, REGULAR, AFTER_HOURS, OVERNIGHT_CLOSED, WEEKEND.
- Chips show the label in the status colour plus a distinct shape or icon.
- Charts need direct labels or a legend with text, not hue alone.

## Tone of copy

- Plain and factual: state what the quote returned, with the time and the route.
- No advice: describe the exit cost, never tell the reader what to do.
- No hype: no exclamation marks, no urgency words.
- Never use SAFE or EXECUTE NOW as verdicts, and never WAIT FOR NYSE OPEN.
- Show uncertainty: name flags such as MARK_SUSPECT and QUOTE_SUSPECT instead of hiding them.
- Keep numbers exact, with units and a timestamp.
