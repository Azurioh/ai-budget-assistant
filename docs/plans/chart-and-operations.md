# Plan: readable "Rythme" chart and usable "Opérations"

Status: scope and design approved by the owner on a mock-up (invented data, not in this repository). Nothing is implemented. All examples are invented.

The [public repository rules P1 to P5](poc-bank-sync.md#public-repository-rules) apply to every row, file, commit and capture. **V** and **P** are the checks of [the remaining-to-spend plan](remaining-to-spend.md#rows).

## Decisions

- "À classer" is the first card of the left column of Comptes, above "Comptes courants". The list stays in the right column. On a phone the card comes first.
- An operation is named by its bank label: cut with an ellipsis on the line, in full in the detail. The bank gives no counterparty.
- The chart shows the total spent when there is no sure income. With sure income already exceeded by charges, contributions and savings, it shows what is left, negative, without the regular pace.

## Applies to both rows

- One card per section, never a card inside a card, no text on the gradient except the page header. Equal-size choices in a switch. Existing column grid and 1024 px breakpoint.
- Spacing from `0 1 2 3 5 8 13 21 34 55 89 144` px only. Light by default, dark as a choice, existing colour tokens. Targets of 44 px or more, no hover-only action.
- Vendored liquid-glass files unchanged. No new dependency. No migration, no server change.
- Words searched, prices and dates stay in component state: never in the URL, logs or browser storage, `autocomplete="off"`.

## Data for filters and pages

Comptes already loads every operation of the current month (`budget.operations`), with no limit: the count is whatever the month holds, about 100 in the test fixture. The owner's real count was not read. Filtering and pages of 20 run in the browser. No server change.

## Rows

Sequential, chart first: both change `src/styles.css` and the screen tests. They run in this workspace, committed locally on `Azurioh/chart-operations`; the Branch field is the name to use if a row is split out. No push, no pull request. No Docker, database or real bank API; screen tests run in CI only.

**Captures**, for both rows: the real components with invented data through a temporary route that is never committed (`src/routeTree.gen.ts` restored), on loopback; headless, at 360, 390 and 1440 px, light and dark, into `.pipeline-reports/`, compared with the mock-up.

### Row 1: chart

1. **Objective**: the "Rythme" chart says what it shows and can be read day by day.
2. **Limits**: the chart only; it stays where it is on the Mois page. First row.
3. **Files**:
   - `src/features/budget/domain/calculate-budget.ts`, `calculate-budget.test.ts`
   - `src/features/budget/presentation/month-chart.tsx`
   - `src/features/budget/presentation/month-chart-geometry.ts` and `month-chart-geometry.test.ts` (new)
   - `src/styles.css`
   - `tests/screens/chart.spec.mjs` (new), `mois.spec.mjs`, `layout.spec.mjs`
4. **Branch**: `feat/readable-pace-chart`
5. **Verify**: **V**, **P**, captures. `pnpm test:screens` in CI.
6. **Acceptance**:
   - One calculation: `calculateBudget` returns the daily points in every case (`evenPaceCents` null when nothing is left at the start), and `actualPoints` in the chart is removed. Existing totals do not change.
   - Title, large current value, verdict pill (ahead or late against the regular pace), euro axis with gridlines, date axis, dashed pace with legend, "Aujourd'hui" marker.
   - A day's date, remaining amount and spending of that day, by mouse, finger and arrow keys (Home and End too). The page still scrolls vertically under a finger.
   - The curve is monotone between points: it goes through every daily value and never overshoots it, tested on flat days, refunds, negative values and a single day.
   - No sure income: rising total spent, average per day in the pill, no pace, never a negative curve. Sure income exceeded: negative remaining, no pace.
   - Current value and last point equal the page header's remaining amount, or the spending total in the no-income case. Empty month: the message of today.
   - Drawn at its measured size: no stretched text or strokes. At 360 and 390 px no axis labels overlap and the bubble does not cover the curve. No sideways overflow at 360, 390 and 1440 px.
   - The slider role, its value text (now with the day's spending) and the screen reader summary remain.
7. **Size**: standard (display and one calculation output, no new input of stored data).

### Row 2: operations

1. **Objective**: transfers are classified one at a time, and the month's operations can be browsed and filtered.
2. **Limits**: after row 1. "Historique des opérations" (all months) is unchanged. Existing commands and dialog only.
3. **Files**:
   - `src/features/budget/presentation/account-sections.tsx` (keeps savings)
   - `src/features/budget/presentation/account-classify-card.tsx`, `account-operations.tsx`, `account-operation-filters.tsx` (new)
   - `src/features/budget/presentation/month-operations.ts` and `month-operations.test.ts` (new: filter, group by day, paginate)
   - `src/features/budget/presentation/account-operation-display.ts`, `budget-review.test.ts`
   - `src/features/bank-sync/presentation/bank-dashboard-page.tsx` (a slot for the card)
   - `src/routes/comptes.tsx`, `src/styles.css`
   - `tests/screens/operations.spec.mjs` (new), `comptes.spec.mjs`, `layout.spec.mjs`, `fixtures.mjs`
4. **Branch**: `feat/usable-operations`
5. **Verify**: **V**, **P**, captures. `pnpm test:screens` in CI.
6. **Acceptance**:
   - "À classer": one question, "n sur m" progress, suggestion first, then "Une dépense", "De l'épargne" (opens the existing dialog, so any savings account or a new one), "Entre mes comptes". "Annuler la dernière réponse" uses the existing undo. Nothing left: "Tout est classé". The `#virements-a-classer` link still lands on it.
   - List: grouped by day, newest first; a future-dated debit goes under today, as in the calculation. Day total is spending net of refunds, hidden when not positive, over the filtered results.
   - One line per operation: label, tag only when it is not an ordinary expense (including "À classer", "En attente", "Lien à confirmer", foreign currency), signed amount.
   - A tap opens the detail: account, bank date, how it counts and why it cannot change, full label, and the button to the existing dialog. Every change possible today remains possible.
   - 20 per page, "Précédent", "Page 1 sur 5", "Suivant". A split day has its heading on both pages with the same total. A filter change returns to page 1; classifying or undoing keeps the page (clamped to the last one).
   - Filters combine: name (ignores case and accents), minimum and maximum absolute amount (comma accepted), from and to within the month, and Tout / Dépenses / Entrées / Hors dépenses in an equal-size switch. Price and date sit behind "Prix et date". Active filters are removable one by one or all together.
   - Invalid price or reversed range: a clear message, and that bound is not applied. No result: a clear message.
   - Screen tests with about 100 invented operations: each filter alone and combined, pages, classification with undo, detail and change, 360, 390 and 1440 px without sideways overflow.
7. **Size**: sensitive (personal data and input handling).
   - Threat check: a search word, price or date leaks through URL, log, storage, history or server call. Proof: a screen test types every filter and finds the URL and storage unchanged and no request sent.
   - A hostile bank label is shown as text only (React escaping, no HTML injection): tested with markup in a label.
   - A crafted or stale classification is still refused by the existing server validation and version check, which do not change.
