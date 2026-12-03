# PAFPL UI kit

The look of Pattabhi Agro Foods' web applications. It is plain CSS, so React, Angular, Vue or server-rendered pages can all use it. A new project gets the brand, accessible components and print-ready report sheets by adding four stylesheets.

```
design-system/
  tokens.css               brand palette, type scale, spacing, radii, motion, layers, layout sizes
  themes/harvest.css       the PAFPL look: cream paper, paddy green, grain gold, green navigation rail
  base.css                 element defaults + utilities (.pf-num, .pf-label, .pf-muted, .pf-sr-only …)
  components.css           buttons, fields, cards, stat tiles, tables, data-entry grid, navigation,
                           dialogs, menus, toasts, alerts, charts, printable report sheet …
```

## Use it in a project

Load the files in this order:

```html
<link rel="stylesheet" href="src/styles/design-system/tokens.css">
<link rel="stylesheet" href="src/styles/design-system/themes/harvest.css">
<link rel="stylesheet" href="src/styles/design-system/base.css">
<link rel="stylesheet" href="src/styles/design-system/components.css">
```

With a bundler and Tailwind v4 (as in `frontend/src/styles/index.css`), import them into cascade layers so utility classes can still override a component:

```css
@import "tailwindcss";
@import "./design-system/tokens.css" layer(theme);
@import "./design-system/themes/harvest.css" layer(theme);
@import "./design-system/base.css" layer(base);
@import "./design-system/components.css" layer(components);
```

Fonts: Inter (body), Fraunces (headings), JetBrains Mono (line codes such as RM-1). For Telugu and Hindi, add Noto Sans/Serif Telugu and Devanagari. The token font stacks already name all of them, and with `@fontsource-variable/*` each script downloads only when it appears on the page.

## Navigation layout

`.pf-shell[data-nav="side"]` gives the green navigation rail used by the Quality Check app; below 1024 px it becomes a drawer opened from the top bar (`data-nav-open="true"`). `data-nav="top"` is also available: the same navigation markup drawn as a horizontal bar on desktop, for products with few menu items.

## The one rule

Components read **semantic tokens only**: `--pf-surface`, `--pf-ink`, `--pf-ink-muted`, `--pf-line`, `--pf-primary`, `--pf-accent`, `--pf-ok`, `--pf-warn`, `--pf-danger`, `--pf-flag-bg`, `--pf-chart-1…5` and the rest. Never use a hex value or a `--pf-brand-*` value in a component. Then another product's look is just another theme file that redefines those tokens, and every screen follows:

1. Copy `themes/harvest.css`.
2. Change the selector to `[data-theme="your-name"]` and adjust the values.
3. Re-validate the chart colours (see below).
4. Set `data-theme="your-name"` on `<html>`.

## Components at a glance

| Class | What it is |
|---|---|
| `.pf-btn` + `--primary` `--accent` `--danger` `--ghost` `--quiet-danger` `--sm` `--lg` `--icon` `--block` | buttons |
| `.pf-field` `.pf-field__label` `.pf-field__hint` `.pf-field__error` · `.pf-input` `.pf-select` `.pf-textarea` · `.pf-input-wrap` | form fields (use `aria-invalid="true"` for errors) |
| `.pf-seg` + `.pf-seg__btn[aria-checked]` | segmented control (radio group) |
| `.pf-switch[role=switch][aria-checked]` · `.pf-check` | toggle and checkbox |
| `.pf-card` `__header` `__title` `__subtitle` `__body` `__footer` | cards |
| `.pf-stat` `__label` `__value` `__unit` `__delta[data-tone]` `__icon` `__spark` | KPI tile with sparkline |
| `.pf-chip` + `--ok` `--warn` `--danger` `--info` `--primary` `--accent` `--flag` `--outline` | status chips |
| `.pf-code` | a line / machine code (RM-1, PB-2) |
| `.pf-table-wrap` `.pf-table` `.pf-table__num` `.pf-table__group` `.pf-table__actions` | data tables |
| `.pf-grid-wrap` `.pf-grid` `.pf-grid__cell[data-flag][data-invalid][data-tip]` `.pf-grid__input` | spreadsheet-style entry grid |
| `.pf-readings` `.pf-reading` | the same readings as cards on phones |
| `.pf-shell[data-nav]` `.pf-shell__nav` `.pf-nav` `.pf-nav__link[aria-current=page]` `.pf-topbar` `.pf-main` | app frame: side rail, top bar, phone drawer (`data-nav-open`) |
| `.pf-page-head` `.pf-eyebrow` `.pf-toolbar(--sticky)` `.pf-tabs` `.pf-tab` | page structure |
| `.pf-overlay` `.pf-dialog` · `.pf-menu` `.pf-menu__item` · `.pf-tooltip` | overlays (work with Radix UI's data attributes) |
| `.pf-toaster` `.pf-toast[data-tone]` · `.pf-alert--*` · `.pf-empty` · `.pf-skeleton` · `.pf-spinner` | feedback |
| `.pf-legend` · `.pf-chart-tip` · `.pf-rank` | chart legend, chart tooltip, ranked bar list |
| `.pf-auth` `__brand` `__panel` `__form` | split sign-in screen |
| `.pf-sheet` `__head` `__meta` `__section` `__foot` `__sign` | printable report laid out like a paper sheet (A4 landscape) |

### The yellow cell

Out-of-limit readings use the sheet's own convention, a yellow cell:

```html
<td class="pf-grid__cell" data-flag="high" data-tip="Above limit · ≤ 8.00">
  <input class="pf-grid__input" value="8.60" aria-label="RM-1 12:00 Final broken, above limit ≤ 8.00">
</td>
```

Colour is never the only signal. The cell also gets a corner mark, a tooltip, a screen-reader label and, under the grid, a written list of flagged readings.

## Charts

`--pf-chart-1…5` are categorical colours in a fixed order, and each line keeps its colour whatever is filtered. The set was checked with the dataviz palette validator:

- adjacent colour-blind separation ΔE ≥ 18
- at least 3:1 contrast against the card surface

Validate again before you change them. Charts follow these conventions:

- 2px lines and a solid hairline grid
- the acceptable range drawn as a soft band (`--pf-chart-band`)
- a crosshair tooltip that lists every series
- a legend whenever there are two or more series
- a "show as table" view next to every chart

## Accessibility and print

- Focus rings use `--pf-focus-ring`, and every control is reachable by keyboard.
- Motion collapses to zero under `prefers-reduced-motion`.
- Text meets WCAG AA contrast.
- `@media print` turns the page into black-on-white A4 landscape and hides the navigation and anything marked `.pf-no-print`. Flagged cells print in yellow.
