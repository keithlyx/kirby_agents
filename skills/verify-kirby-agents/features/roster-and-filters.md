# Roster & Filters

## What Exists
- Searchable, filterable `#agent-roster` with keyed DOM reconciliation sorted deterministically by attention priority and cast slot.
- Each row shows a `Model:` chip with the reported model or `Unknown` when no model was reported. Meeting Mode replaces the model value with `Hidden in Meeting Mode`.
- Status filter pills (`[data-filter="all|attention|working|completed|failed|stalled"]`) and search input (`#roster-search`), collapsing into a horizontally scrollable strip on narrow screens (`<= 600px`).
- Dynamic `#layout-toggle` (`Auto` → `Stage` → `Grid`, persisted in `localStorage`) and draggable / keyboard-accessible `#split-resizer` (`ArrowLeft`/`ArrowRight`, double-click reset, persisted width `250px`–`56vw`).
- Container queries (`@container roster (max-width: 300px)`) and responsive stacking across `320px`–`1920px` with non-color status signifiers and segmented pixel HP bars.

## How a User Reaches It
- Visible beside the canvas on desktop (`>= 961px`), in a multi-column grid in `Grid` mode or tablet (`<= 960px`), and stacked single-column at `<= 600px` down to `320px`.
- Drag `#split-resizer` (or focus + `ArrowLeft`/`ArrowRight`) to resize `#roster-panel`; click `#layout-toggle` to cycle `Auto`/`Stage`/`Grid`.
- Type in `#roster-search` or click any `[data-filter]` pill; press `Enter`/`Space` on a row to open `#drawer`.

## How to Drive It
```bash
node scripts/verify-cli.mjs filter --status stalled --agents 30
node scripts/verify-cli.mjs filter --status working --search kirby --agents 30 --out tests/e2e/artifacts/proof-filter.png
node scripts/verify-cli.mjs invariants --agents 30 --viewports 1920x1080,1440x930,1024x768,768x900,460x900,380x900,320x760
```

## What Usually Lies
- **Horizontal overflow at 320px/380px:** long agent names or overflow `#31+` badges can silently push `scrollWidth > innerWidth`; always verify down to `320x760`.
- **Filter state mismatch:** when `activeFilter === "all"` and `searchQuery === ""`, `rosterCount` must strictly equal `agentCount`.
- **Grid card wrapping:** narrow `minmax()` values near `265px` can cause uneven `.activity-chip` wrapping; verify `kirby-agents-30-grid.png` and `kirby-agents-30-tablet.png`.
- **Empty search result:** searching a non-matching token (`zzzz-no-match`) must render cleanly without throwing or desyncing keyed rows when cleared.
- **Model updates:** verify a later telemetry value replaces the chip, a null value returns it to `Unknown`, and toggling Meeting Mode clears the value and tooltip. Run `node --test tests/unit/model-ui.test.mjs`.
