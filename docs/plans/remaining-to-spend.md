# Plan: remaining to spend, first V1 step

Status: scope, design and every decision confirmed by the owner on 2026-12-28. Nothing is implemented.

Goal: one French screen that says how much can still be spent this month, computed by code from hand-typed income, charges and savings, and from the synced bank operations.

Out of scope: AI, categories, automatic detection of recurring charges, agent, demo mode, hosting, encryption, month navigation, balances read from the bank, reduced contribution rates such as ACRE.

The [public repository rules P1 to P5](poc-bank-sync.md#public-repository-rules) of the previous plan apply to every row, file, commit and screenshot. All examples here are invented.

## Decisions

Agreed with the owner:

- remaining = sure income − fixed charges − contributions on professional income already received − savings of the month − current spending, in integer cents. A payment to URSSAF is not part of this sum;
- probable and uncertain income is shown apart and never counted; sure income not yet received counts, and its unreceived part is shown;
- default activity "prestations libérales (BNC)" with versement libératoire: 27.8 % + 0.2 % training = 28 %;
- transfers between the owner's accounts are detected, not counted, and correctable; a transfer to savings is not an expense;
- only the Vert theme, light by default, with an explicit dark option remembered on the device and applied on the server; the liquid-glass library, installed unchanged.

All confirmed by the owner. The last column says what each decision touches.

| # | Decision | Touches |
|---|---|---|
| D1 | Contributions are deducted only on professional income already received. Sure income not yet received still counts in full, so its "pas encore reçu" line says that its contributions are not deducted yet, with the estimated amount. | rows 1 and 3 |
| D2 | When professional income is received, a percentage of it is dedicated to URSSAF: that is the whole rule. A payment to URSSAF seen in the bank is recognised, shown as a mandatory payment made with the money already dedicated, and never deducted again. No reserve is tracked and no starting amount is typed. The owner can correct a wrong detection. | rows 1, 3 and 5 |
| D3 | Savings of the month are the larger of planned savings and savings actually moved. | rows 1, 3 and 4 |
| D4 | Bank credits never raise the total by themselves; only typed income does. An unlinked credit can be marked as a refund, which lowers current spending. | rows 1 and 5 |
| D5 | Current spending is every EUR debit of both current accounts, pending ones included, except those linked to a charge or treated as a transfer, savings or a contribution payment. Other currencies are shown but not counted, with a notice. | row 1, one rule |
| D6 | Links are suggested, then confirmed with one tap. One operation per income or charge. The bank amount then replaces the typed one. | rows 1, 3 and 4 |
| D7 | Transfers between the two synced accounts are detected automatically. For any other operation that looks like a transfer, the app asks what it is. The owner answers with a savings account (existing or new), another own account, or a real expense. The number awaiting an answer is visible. | rows 1 and 5 |
| D8 | A new month copies activity, versement libératoire, planned savings and charges from the latest month. Past months do not change. | row 1 |
| D9 | Last month's unreceived income is never moved silently. Revenus lists it with a "Reporter" action. | rows 1 and 3 |
| D10 | Only the current month is shown. Older data is kept. | rows 3 to 5 |
| D11 | Rates are dated constants in the code. With no rates for a year, the latest known ones apply and the screen says so. The owner cannot type a rate. | rows 1 and 4 |
| D12 | `pnpm poc:wipe` takes two answers: `WIPE` deletes bank data only, `WIPE ALL` deletes the whole volume. | row 1 |
| D13 | Each current account has a balance typed by the owner, with the moment it was typed. The app updates it with the operations synced since, and the owner can correct it at any time. It is information in Comptes, never part of the remaining amount. No balance is requested from the bank. | rows 1 and 5 |
| D14 | Additions to the mock-up: expected date and "reçu" in the income dialog; the same add, edit, delete and undo for charges and savings accounts; an exact amount field beside the 0 to 500 € savings slider. The bank page moves to Comptes. The chosen view is kept per device in a cookie, so the server renders the right one. | rows 2 to 5 |
| D15 | liquid-glass is excluded from lint, and `noUncheckedIndexedAccess` is off for screens only. See "UI library". | row 2 |
| N1 | An answer about a transfer is reused as a suggestion: the next operation with the same label shows the previous answer, confirmed with one tap. | rows 1 and 5 |
| N2 | An operation awaiting an answer counts as spending, so the remaining amount can be too low but never too high. | row 1, one rule |
| N3 | Typing a current account balance syncs that account first. Operations that may already be in the typed balance are listed for checking. See "Current account balance". | rows 1 and 5 |
| N4 | Money moved back from savings reduces "savings actually moved", but never below the planned amount. | row 1, one rule |

## Calculation

Pure functions in `src/features/budget/domain/`, with no clock, database or framework.

**Month.** "Today" and the month come from the server clock in `Europe/Paris`, never from the browser. An income belongs to the month of its expected date, even if received later. An operation belongs to the month of its `effective_date`. A charge belongs to the month it is stored in; day 31 becomes the last day of a shorter month.

**Contributions.** `round(received professional income × rate / 10 000)`, computed once on the total, with the rate in hundredths of a percent, half a cent rounded up. Received means marked received, by a link or by hand. The estimate shown for unreceived income is the same calculation on all sure professional income, minus the amount already deducted, so the two always add up. Marking an income received therefore lowers the remaining amount; the confirmation message says how much was set aside.

The rate is the activity's rate (with or without versement libératoire) plus training. Rates valid from 2026-01-01, checked on 2026-12-28:

| Activity | Rate | With versement libératoire | Training |
|---|---|---|---|
| Libérale (BNC) | 25.6 % | 27.8 % | 0.2 % |
| Libérale, Cipav | 23.2 % | 25.4 % | 0.2 % |
| Services artisanaux (BIC) | 21.2 % | 22.9 % | 0.3 % |
| Vente | 12.3 % | 13.3 % | 0.1 % |

Sources: service-public.gouv.fr, pages [F36232](https://entreprendre.service-public.gouv.fr/vosdroits/F36232) and [F23459](https://entreprendre.service-public.gouv.fr/vosdroits/F23459). For a 2027 month the screen shows "Taux 2026, à confirmer pour 2027".

**Payment to URSSAF (D2).** It has no effect on the remaining amount, whatever its size and whatever was deducted this month. It is not current spending and is not on the curve. The screens list it with its date and amount under the contributions, outside the running total.

**Savings of the month.** `max(planned, moved)`, where moved is the month's debits answered as savings minus the credits answered as savings. The line shows both amounts when more than planned was moved.

**Treatment of each operation.** The first matching rule wins:

1. linked to a charge or an income: not in current spending, whatever the month of the operation;
2. answered or corrected by the owner: the chosen treatment;
3. debit whose label contains the word `URSSAF`: contribution payment, not counted;
4. debit on one synced account and credit of the same EUR amount on another, at most 3 days apart: internal transfer. Card payments, recognised by the words `CB`, `CARTE` or `CARD`, are excluded. Each operation pairs at most once, nearest date first, then by id, so the result is stable;
5. debit that looks like a transfer: awaiting an answer, and counted as spending meanwhile (N2). It looks like a transfer when it is not a card payment and its label contains the word `VIR`, `VIRT`, `VIREMENT`, `LIVRET`, `LDD`, `LDDS`, `LEP`, `PEL`, `CEL` or `EPARGNE`, or the whole name of a savings account of at least 3 letters. Case and accents are ignored and words must match whole;
6. any other debit: spending. Any other credit: not counted, and no question is asked.

The owner can set a debit to spending, own account, savings or contribution payment, and a credit to refund, own account, savings or not counted. Savings always names a savings account. "Automatic" removes the choice. An operation the owner has set leaves pairing, so its former partner is evaluated again. A refund is subtracted from current spending. A linked operation must be unlinked before it can be changed. A contribution payment cannot be linked to a charge, which would deduct it again; if the detection is wrong, the owner corrects it first.

The bank's exact label wording is not known. A transfer whose label has none of these words is counted as spending without a question; the owner can still correct it.

**Questions.** "À quoi correspond ce virement ?" offers the existing savings accounts, "Nouveau compte épargne", "Un autre de mes comptes" and "Une vraie dépense". Creating an account asks for its name and balance, then saves the account and the answer together. An operation with a suggested charge appears only as that suggestion. A pending operation is asked about once booked. The visible number counts the month's operations awaiting an answer.

**Reusing an answer (N1).** The key is the account, the direction and the simplified label: capitals, no accents, no word containing a digit, single spaces. The suggestion is the most recent answer with the same key. It is found by reading past answers, so there is nothing more to store. If the simplified label holds only words from the list in rule 5 or `SEPA`, it is too general and nothing is suggested. Without a past answer, a savings account whose whole name is in the label is suggested. A deleted savings account is never suggested.

**Links.** A suggestion needs an unlinked, booked EUR operation in the right direction with the same amount: for an income, on the same kind of account and within 10 days of the expected date; for a charge, within 5 days of its day. Operations set by the owner, contribution payments and paired transfers are not suggested; those awaiting an answer are. Each operation is suggested at most once, nearest date first. By hand, the owner can pick any unlinked booked EUR operation in the right direction, contribution payments excepted, from 10 days before the month to today; an income also requires the same kind of account.

- Linking sets the amount to the bank amount and the received or paid date to the operation date. An income also becomes sure. The amount stays locked until unlinking.
- "Reçu" or "payée" can be set by hand, without a link, for money that does not pass through the synced accounts.
- Until a paid charge is linked, its debit also counts as spending. The remaining amount is then too low, never too high, and the screen shows the number of matches to confirm. An income is never counted twice, because credits do not count.
- A pending operation cannot be linked or corrected: each sync replaces the pending rows.

**Per day.** Remaining divided by the days left, today included, rounded down to the euro, never below 0. The mock-up excludes today, which would divide by zero on the last day.

**Curve.** The starting budget is remaining + current spending. Each day subtracts that day's net spending, so today's point equals the remaining amount to the cent. The dashed line goes evenly from the budget to zero. A budget of zero or less shows the message, without a curve.

**Current account balance (D13, N3).** The bank gives dates without times, so a date cannot tell whether an operation came before or after the typed balance. The app compares what it already knew instead:

1. "Saisir le solde" syncs the account first, unless its last successful sync is less than 15 minutes old. The dialog then asks for the booked balance shown by the bank, without pending operations.
2. The saved balance keeps three things: the amount (which can be negative), the moment it was typed, and its reference sync, which is the last successful sync when the dialog opened. The server checks that this sync exists for that account.
3. Displayed balance = typed balance + credits − debits, over the account's **booked** EUR operations first seen in a sync **after** the reference sync. How an operation is treated in the budget does not matter here.

Consequences:

- An operation known at the reference sync is never applied again, even with the same date as the typed balance.
- An operation dated the same day or earlier but received later is applied once.
- A pending operation is not applied; it is shown beside the balance as "en attente". Once booked it is a new row, so it is applied once.
- An operation first seen after the reference sync but dated more than 30 days before the typed day is not applied. It comes from a longer history after a reconnection.

One doubt cannot be removed: an operation booked between the reference sync and the reading of the bank's balance, or a bank feed that lags behind the bank's own screen. So any operation received later but dated on or before the typed day is listed under the balance: "Vérifie ton solde", with each amount and whether it was applied. Correcting the balance sets a new reference and clears the list. If the sync fails, the balance can still be typed, with a notice that later operations may need checking. An account that has never synced has no balance yet.

### Worked examples

Invented figures, to be used as tests. The month is October 2026, today is the 14th, and the rate is 28 %.

Typed: professional income of 1 500.00 € received and 600.00 € sure but not received; personal income of 200.00 € received; probable income of 480.00 €; charges of 640.00 € (paid and linked) and 35.98 € (upcoming); planned savings of 200.00 €.

Bank operations of the month:

| Operation | Amount | Treatment | In spending |
|---|---|---|---|
| Card purchase | −45.60 € | spending | 45.60 € |
| Card purchase, pending | −12.40 € | spending | 12.40 € |
| Transfer, not yet answered | −80.00 € | awaiting an answer | 80.00 € |
| Refund, marked by the owner | +15.60 € | refund | −15.60 € |
| Rent | −640.00 € | linked to the charge | 0 |
| Payment to URSSAF | −310.00 € | contribution payment | 0 |
| Professional to personal, both sides | −900.00 € and +900.00 € | internal transfer | 0 |
| Transfer answered as savings | −150.00 € | savings | 0 |
| Three income credits | +1 500.00 €, +200.00 €, +75.00 € | two linked, one not counted | 0 |

| Line | Calculation | Amount | Left |
|---|---|---|---|
| Sure income | 1 500.00 + 600.00 + 200.00 | 2 300.00 € | 2 300.00 € |
| Fixed charges | 640.00 + 35.98 | −675.98 € | 1 624.02 € |
| Contributions | 28 % of 1 500.00 | −420.00 € | 1 204.02 € |
| Savings | larger of 200.00 and 150.00 | −200.00 € | 1 004.02 € |
| Current spending | 45.60 + 12.40 + 80.00 − 15.60 | −122.40 € | **881.62 €** |

Also shown: 600.00 € not yet received, with an estimated 168.00 € of contributions not deducted yet; 480.00 € probable, not counted; 310.00 € paid to URSSAF, outside the total. Per day: 881.62 / 18 days, so 48 €. The curve starts at 1 004.02 € and ends today at 881.62 €.

One change at a time, starting from this example:

| Change | Effect | Remaining |
|---|---|---|
| The 600.00 € arrives | contributions become 588.00 € | 713.62 € |
| No payment to URSSAF, or one of 900.00 € | none | 881.62 € |
| The 310.00 € is corrected to a real expense | spending becomes 432.40 € | 571.62 € |
| The 80.00 € is answered as savings | moved 230.00 €, spending 42.40 € | 931.62 € |
| The same, then 100.00 € comes back from savings | moved 130.00 €, so 200.00 € is deducted | 961.62 € |

Rounding: 333.35 € at 28 % gives 93.34 €. 2.50 € at 25.8 % is 64.5 cents, so 0.65 €.

Current account balance: 1 000.00 € is typed on the 14th. The next sync brings, for the first time, a booked card purchase of 45.60 € dated the 14th, a booked credit of 200.00 € dated the 15th and a pending purchase of 12.40 €. The balance shown is 1 154.40 €, with 12.40 € pending beside it and the 45.60 € purchase listed for checking.

## Storage

The bank tables and the storage error helper move from the bank-sync feature to `src/shared/database/`, because two features now read them and features may not import each other. This changes no table.

New tables, in one additive migration:

- `budget_months`: `month` (primary key, first day), `activity`, `income_tax_included`, `planned_savings_cents`, `created_at`.
- `incomes`: `id`, `source`, `amount_cents`, `account_kind`, `certainty` (`sure`, `probable`, `uncertain`), `expected_on`, `received_on`, `transaction_id`, `created_at`. A received income must be sure.
- `fixed_charges`: `id`, `month` (references `budget_months`), `name`, `amount_cents`, `day` (1 to 31), `paid_on`, `transaction_id`.
- `savings_accounts`: `id`, `name`, `balance_cents`, `balance_updated_on`, `deleted_at`. Deleting hides the account and keeps past answers; undo clears `deleted_at`. An answer never changes the typed savings balance.
- `operation_corrections`: `transaction_id` (primary key), `treatment`, `savings_account_id` (set only for savings, and then required), `answered_at`.
- `account_balances`: `account_id` (primary key), `balance_cents`, `typed_at`, `reference_sync_at`.

`transaction_id` is unique in `incomes` and in `fixed_charges`, and becomes null if the operation is deleted. Answers and corrections are deleted with their operation, and a typed current account balance with its bank account: without the known operations it means nothing. Everything else that is typed survives a bank wipe.

**Opening a month.** Reading the current month first inserts its `budget_months` row if it is missing. Only the request that inserted it copies the latest earlier month's settings and charges, unpaid and unlinked, in the same database transaction. The very first month starts with BNC, versement libératoire, and no savings. The server alone chooses the month, so a prefetched page is harmless.

**Undo.** Each save or delete returns the previous record. "Annuler" sends it back under the same id, through the same validation, link included. Undo lasts as long as its message.

**Wipe.**

- `WIPE` closes the bank accesses, then deletes answers and corrections, typed current account balances, operations, sync runs, accounts, connections and authorization attempts in one transaction, then runs `VACUUM FULL` on those tables. Typed income, charges, settings and savings accounts with their balances stay, including amounts and dates taken from a link. If the database is unreachable, it deletes nothing, says so and exits with an error.
- `WIPE ALL` closes the accesses and deletes the volume even if closing failed or the database is unreachable, as today.
- The prompt states what each answer deletes. Any other answer changes nothing.
- After `WIPE` and a new connection, charges are paid but no longer linked, so the app suggests the links again. Transfers must be answered again, and current account balances typed again.

## UI library

`bilalgursen/liquid-glass`, commit `64e81488d06060c6e5d3a4625a25d8fcf31afc0b` (v4.0.7), MIT. On 2026-12-28 these versions were tested in a throwaway copy of this repository: production build, server rendering, and light and dark in a headless browser without console errors.

Copy these files unchanged from that commit into `src/components/liquid-glass/`:

- `engine.ts`, `dom-snapshot.ts`, `glass-adapt.ts`, `glass-surface.tsx`, `glass-layer.tsx`, `glass-lens.tsx`, `glass-gather.ts`, `glass-popup.tsx`, `glass-counter.tsx`, `glass-tab-bar-motion.ts`;
- `glass-button.tsx`, `glass-card.tsx`, `glass-tabs.tsx`, `glass-tab-bar.tsx`, `glass-dialog.tsx`, `glass-toast.tsx`, `glass-select.tsx`;
- `controls/`: `Switch.tsx`, `RangeSlider.tsx`, `Icon.tsx`, `shared.ts`, and `glass/` with `draw.ts`, `physics.ts`, `runtime.ts`, `tokens.ts`, `useGlassCanvas.ts`.

`index.ts` is left out because it pulls in unused components: import each component from its own file. `three` and `radix-ui` are not needed, whatever the documentation says.

Exact versions: `@ui-sdk/core` and `@ui-sdk/react` 0.1.0-beta.13 (declared by that commit; do not take a later beta), `@hugeicons/react` 1.1.11, `@hugeicons/core-free-icons` 4.5.2, `@fontsource-variable/figtree` 6.0.0 (served by the app, no outside request), and for development `tailwindcss` and `@tailwindcss/vite` 4.3.5.

Facts found in the test:

- The unchanged files give 176 type errors with `noUncheckedIndexedAccess`, and none without it. A TypeScript project reference does not work, because `glass-dialog.tsx` cannot emit declarations. The tested solution is `tsconfig.json` with the option off, and `tsconfig.strict.json` with it on for `domain`, `application`, `infrastructure`, `presentation/server` and `src/shared`. `pnpm typecheck` runs both.
- The current global `button` rules in `src/styles.css` draw borders on the glass buttons. They must be scoped to plain buttons or removed.
- `GlassTabs` at `lg` has 40 px options inside a 48 px bar. Extend their touch area to at least 44 px from the app's CSS, without editing the library.

The main amount sits on the page background. Each page has at most one yellow action. Each section has its own opaque card with 21 px of padding and 21 px between cards. The calculation or chart, sure income, fixed charges, and current accounts lead their pages with a larger heading and stronger shadow. Contribution settings open on demand, and account access and history follow the operations. On laptops, a full-width header holds the main amount and actions, with both content columns aligned 55 px below it. The main card leads on phones, after À faire on Mois. The shared layout reserves space for a classic scrollbar so navigation and content stay aligned across pages.

## Rows

One after another, in this workspace, committed locally on the task branch. The Branch field is the name to use if a row is split out. No push, no pull request.

For every row: no worker starts Docker or a database, reads a `.env` or `.pem` file, calls the bank API, or touches the owner's running app. Spacing comes from the scale 0 1 2 3 5 8 13 21 34 55 89 144 px. Commits use the address and command of rule P5.

**V**, the common Verify:

```sh
pnpm install --frozen-lockfile && pnpm lint && pnpm typecheck && pnpm build && pnpm test && pnpm scan:secrets
```

**P**, the public check of the previous plan, after the row's commits:

```sh
test -s .pipeline-reports/private-values.txt
git grep -lFi -f .pipeline-reports/private-values.txt HEAD                             # must find nothing
git log --format='%an %ae %cn %ce %B' origin/main..HEAD | grep -cFi -f .pipeline-reports/private-values.txt   # must print 0
git log -p --format= origin/main..HEAD | grep -cFi -f .pipeline-reports/private-values.txt                    # must print 0
```

**Visual check** for rows 2 to 5: render the real components with invented data through a temporary route that is never committed, on the loopback address with invented settings. Take headless screenshots at 360, 390 and 1280 px, light and dark, into `.pipeline-reports/`. Remove the route before the row's last commit.

### Row 1: calculation, storage and wipe

1. **Objective**: the month can be read and every typed value saved through tested server functions, and the wipe command no longer deletes typed data silently.
2. **Limits**: first row. No screen. The migration is generated and reviewed with the `db-migration-safety` skill, never applied by the worker. No new dependency.
3. **Files**: `src/features/budget/domain/**`, `src/features/budget/application/**`, `src/features/budget/infrastructure/**`, `src/features/budget/presentation/server/**` (all new); `src/shared/database/**` (modified, receives the bank tables, the new tables and the storage error helper); `src/shared/domain/account-kind.ts` (new); `src/shared/providers/**` (modified, Paris date); `src/features/bank-sync/**` (modified: moved imports, wipe use case, bank data deletion); `drizzle.config.ts`, `vitest.db.config.ts`, `scripts/poc-wipe.ts`, `docs/poc-runbook.md` (modified); `drizzle/**` (new migration, `0000` files unchanged).
4. **Branch**: `feat/budget-calculation`
5. **Verify**: **V** and **P**. `pnpm db:generate` leaves `drizzle/` unchanged. `git diff origin/main -- drizzle/0000_amazing_kree.sql drizzle/meta/0000_snapshot.json` is empty. `git grep -nE 'features/bank-sync' -- src/features/budget` and `git grep -nE 'features/budget' -- src/features/bank-sync` find nothing. `pnpm test:db` runs in CI only.
6. **Acceptance**:
   - Migration: only new types, tables, indexes and constraints. No `DROP`, no `ALTER` of an existing table, no change to an existing row.
   - Calculation: every figure of "Worked examples" is a test; no data; a negative result; probable and uncertain income ignored; unreceived sure income counted and reported; contributions for each activity with and without versement libératoire, on received income only; amount deducted plus estimate equal to the calculation on all sure professional income; half-cent rounding.
   - Months: 31 December at 23:30 UTC is January in Paris; the two daylight saving changes; February with a charge on day 31; the last day of the month.
   - Savings: planned above moved, moved above planned, money moved back, more moved back than out.
   - Payments to URSSAF: the remaining amount, spending and curve are the same with none, one or several, larger or smaller than the contributions deducted, pending or booked; a corrected one counts as spending; `VIR URSSAF` raises no question; linking one to a charge is refused.
   - Treatments: each rule and its order; two identical transfers; a pair across a month boundary; 3 and 4 days apart; a card payment equal to a credit on the other account; a pair where one side was corrected; a label containing a listed word inside another word; another currency.
   - A charge linked to a debit is counted once. A debit linked to next month's charge leaves this month's spending. A refund lowers spending.
   - Suggestions: same amount with two candidates, one operation wanted by two charges, and none for pending, linked or non-EUR operations.
   - Questions: a transfer awaiting an answer counts as spending and in the number shown; each answer; the same label with another date or reference gives the previous answer as a suggestion; a general label such as `VIR SEPA` gives none; the latest of two different answers wins; a deleted savings account is not suggested.
   - Current account balance: same-day operations before and after the reference sync; a late operation; a pending one that books; an old one found by a longer history; a debit and a credit; another currency; a correction; a negative balance; the list to check. A sync that ends while the dialog is open does not hide its operations.
   - The sum of the curve's days equals current spending, and today's point equals the remaining amount.
   - Server functions validate everything: whole cents from 1 to 1 000 000 000 (0 allowed for savings balances and planned savings, and negative values for current account balances), real dates, names of 1 to 120 characters, known values only. An answer naming an unknown or deleted savings account is refused, as is a balance with a reference sync that is not a successful sync of that account. Linking is refused for an unknown, pending, non-EUR, wrong-direction, already linked or contribution payment operation, and for an income on the wrong account. Refusals are known codes and write nothing.
   - Writes are `POST` under the existing owner and CSRF checks. Logs contain no name, label or amount: a test provokes a database error with an invented label and finds it neither in the console nor in the response.
   - Database tests, in CI: applying `0000`, adding invented bank rows, then applying the new migration keeps every row unchanged; two simultaneous first reads of a month copy the charges once; a skipped month copies from the latest one; undoing a delete restores the same id and link; creating a savings account with its answer saves both or neither; a sync replacing pending rows leaves links and answers intact; the bank wipe empties the bank tables and keeps typed data with its amounts and dates. Database test files run one at a time.
   - Wipe: `WIPE`, `WIPE ALL`, any other answer, a failed closing, and an unreachable database behave as described in "Storage". Tests use fake runners. The runbook says when to use each answer.
7. **Size**: sensitive (personal data, migration, input handling, destructive command).
   **Threat check**: a malicious page cannot write or wipe: owner check, CSRF check, and the wipe is a local command with typed confirmation. A crafted request cannot link someone's credit to a charge or store an out-of-range amount: the server re-reads the operation and validates. A hostile bank label is only compared as text. A mistaken wipe keeps typed data unless `WIPE ALL` is typed in full.

### Row 2: liquid-glass, Vert theme and Comptes

1. **Objective**: the app builds with the unchanged library and the Vert theme, and the existing bank page works in French at `/comptes`.
2. **Limits**: after row 1. No budget data on screen and no tab bar yet. `/` redirects to `/comptes`. Library files are never edited.
3. **Files**: `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` (if a build approval is needed), `vite.config.ts`, `tsconfig.json`, `.oxlintrc.json` (modified); `tsconfig.strict.json`, `THIRD_PARTY_NOTICES.md`, `src/components/liquid-glass/**` (new, with `LICENSE` and `SHA256SUMS`); `src/shared/format/**` (new, French money and dates); `src/styles.css`, `src/routes/__root.tsx`, `src/routes/index.tsx` (modified); `src/routes/comptes.tsx` (new); `src/routeTree.gen.ts` (regenerated); `src/features/bank-sync/presentation/**` (modified, tests included).
4. **Branch**: `feat/glass-theme`
5. **Verify**: **V** and **P**; `(cd src/components/liquid-glass && shasum -a 256 -c SHA256SUMS)`; `pnpm audit --prod`; visual check.
6. **Acceptance**:
   - `SHA256SUMS` was made from the upstream commit named above, and the row's report shows the comparison with it. Every dependency has an exact version. `pnpm audit --prod` shows no high or critical finding; otherwise stop and ask.
   - `THIRD_PARTY_NOTICES.md` keeps the copyright and licence text of liquid-glass and of the MIT work its copied files say they port (`unzoid/liquid-glass`, GlimmScope from glimm), and names the licences of ui-sdk, Hugeicons and Figtree.
   - `pnpm typecheck` runs both configurations, and an unchecked array access added temporarily to the calculation code makes it fail.
   - Colours are those of `look-vert` in the mock-up, light by default, with dark available from the saved appearance choice. Text contrast is at least 4.5:1 in both.
   - The page is in French, `lang="fr"`, including bank errors, the bank callback error page, dates and amounts (`1 234,56 €`).
   - Connecting, syncing, automatic refresh, account kind correction, observations, filter and paging work as before, with account and page still in the URL. After the bank's approval the callback answers 303 to `/comptes`. Its registered address does not change.
   - The hostile label test still passes. Nothing is requested from another host.
   - No sideways scrolling at 360 px, targets of at least 44 px, visible keyboard focus, no motion with reduced motion on.
   - Without WebGL2 the controls remain readable and usable.
7. **Size**: sensitive (new dependencies, page showing personal data).
   **Threat check**: a tampered library file is caught by its checksum, and exact versions with the lockfile block a silent update. The library draws copies of the page in the browser: its image copier can assign a URL to a new image. The document’s Content Security Policy limits images to the app’s origin, data URLs and blob URLs. The visual check records no request to another host.

### Row 3: Mois and Revenus

1. **Objective**: the owner sees the remaining amount in both views and manages the month's income.
2. **Limits**: after row 2. The tab bar shows Mois, Revenus and Comptes; row 4 adds Charges. No question or correction of operations yet.
3. **Files**: `src/features/budget/presentation/**` (new and modified), `src/features/budget/application/**` (modified only if a read is missing), `src/shared/ui/**` (new: tab bar, dialog fields, lists), `src/routes/__root.tsx`, `src/routes/index.tsx`, `src/routes/comptes.tsx`, `src/styles.css` (modified), `src/routes/revenus.tsx` (new), `src/routeTree.gen.ts` (regenerated).
4. **Branch**: `feat/month-and-income`
5. **Verify**: **V** and **P**; visual check, compared with the mock-up.
6. **Acceptance**:
   - Relevé, Rythme and Revenus match the mock-up's Vert look in layout, order and wording, apart from the effects of D1 to D3 and D14, and the per-day rule. The preview strip and invented month are absent.
   - Relevé lists each part with its running total, and its last line equals the headline to the cent. Rythme shows the curve, the even pace and the lead or delay; a text alternative gives the same figures.
   - The sure income line gives the part not yet received and says that its contributions, with the estimated amount, are not deducted yet. The note is absent when nothing is missing or the missing part is personal income. Marking an income received tells how much was set aside.
   - A payment to URSSAF appears under the contributions as "Payé à l'URSSAF, avec l'argent déjà mis de côté", with its date and amount. The running total does not include it. The line is absent when there is none.
   - The switch remembers the last view after a reload, with no flash of the other one. An invalid cookie value gives Relevé.
   - Income can be added, edited, marked received, linked, unlinked and deleted, each with "Annuler". The remaining amount is refreshed from the server after each action.
   - Amounts accept `450`, `450,5`, `450.50` and `1 450,50`; `12,345`, `-5`, `abc` and an empty field show a message and save nothing. A failed save keeps the dialog open with what was typed.
   - Suggested matches appear on Mois as "À confirmer" with their number. An unreceived income of the previous month appears in Revenus with "Reporter", which sets its expected date to today and is undoable.
   - Rate notice for 2027 shown. Empty month, negative remaining, zero budget, last day of the month, non-EUR notice and unavailable database each have a clear French message.
   - Tab changes work with the browser's back button and a direct address. Everything works with the keyboard, and dialogs return the focus.
   - Row 2's display requirements at 360 and 1280 px hold on the new pages. Names and labels are rendered as text (test with a `<script>` tag).
7. **Size**: sensitive (shows personal data, input handling).
   **Threat check**: script in a typed name or bank label stays text. The view cookie carries only `releve` or `rythme`, and is validated on the server. Error messages show no database or bank text.

### Row 4: Charges

1. **Objective**: the owner manages charges, contributions and planned savings.
2. **Limits**: after row 3. Nothing changes in Comptes.
3. **Files**: `src/features/budget/presentation/**`, `src/features/budget/application/**` (modified only if a read is missing), `src/shared/ui/**`, `src/routes/__root.tsx`, `src/styles.css` (modified), `src/routes/charges.tsx` (new), `src/routeTree.gen.ts` (regenerated).
4. **Branch**: `feat/charges`
5. **Verify**: **V** and **P**; visual check, compared with the mock-up.
6. **Acceptance**:
   - Charges can be added, edited, marked paid, linked, unlinked and deleted, each with "Annuler". An unpaid charge whose day has passed reads "À confirmer", never "Payée".
   - Activity and versement libératoire change the rate, its detail and the remaining amount. The screen shows the received income the rate applies to, the rate's year and its source, with the 2027 notice.
   - The savings slider saves when released, not at each step. The exact field accepts amounts above 500 €. When more than planned was moved, both amounts are shown and the larger one is the one deducted.
   - The tab bar has the four sections and fits at 360 px. Row 3's display and safety requirements hold on the new page.
7. **Size**: sensitive (shows personal data, input handling).
   **Threat check**: script in a typed charge name stays text. Typed values pass the server checks of row 1, whatever the page sends.

### Row 5: Comptes, transfers and balances

1. **Objective**: the owner says what each unknown transfer is, corrects how an operation is counted, and follows the balances. The guide lets them try the branch.
2. **Limits**: after row 4. The budget feature does not import the bank-sync feature: the route passes it the sync action.
3. **Files**: `src/features/budget/presentation/**`, `src/features/budget/application/**` (modified only if a read is missing), `src/features/bank-sync/presentation/**` (modified: place for the balance on the account card), `src/shared/ui/**`, `src/routes/index.tsx`, `src/routes/comptes.tsx`, `src/styles.css`, `README.md`, `docs/poc-runbook.md` (modified).
4. **Branch**: `feat/accounts-and-transfers`
5. **Verify**: **V** and **P**; visual check, compared with the mock-up; `grep -rlE 'api\.enablebanking\.com|PRIVATE KEY|DATABASE_URL' .output/public` finds nothing.
6. **Acceptance**:
   - Comptes shows, in order: current accounts with their balance and last sync, savings accounts with "Saisi le" and their total, this month's operations with how each is counted, then the existing full history with its filter and pages.
   - The number of operations awaiting an answer is visible on Mois and in Comptes, and leads to them. It disappears at zero.
   - Each question can be answered with an existing savings account, a new one, another own account or a real expense, with "Annuler". A reused answer is shown as a suggestion and confirmed with one tap; another answer stays possible. The remaining amount follows.
   - Every other booked, unlinked operation of the month can be corrected in two taps, with "Annuler" and a way back to automatic. Pending and linked operations say why they cannot be changed. A payment to URSSAF is labelled "Cotisations, déjà mises de côté" and can be corrected the same way.
   - A current account balance can be typed and corrected at any time, negative included, with "Annuler". The screen shows the updated balance, the typed amount and its date and time, pending operations apart, and the operations to check. It never changes the remaining amount.
   - Typing a balance starts the sync first and shows its progress. A failed sync does not prevent typing.
   - Savings accounts can be added, edited and deleted with "Annuler", and their balances are never part of the remaining amount.
   - Row 3's display and safety requirements hold on the page.
   - The README describes the app as it now is. The runbook contains the owner steps below, with placeholders only.
7. **Size**: sensitive (shows personal data, input handling).
   **Threat check**: a wrong answer changes only the calculation, never the bank row, and is reversible. The server refuses an answer on a pending, linked or unknown operation. A misleading label cannot hide an expense by itself, because a suggestion needs the owner's tap; the exceptions are a label containing `URSSAF` and a detected transfer, both shown as such in Comptes.

## Known limits

- No worker can run the database tests. They first run in CI, on a pull request. The real database must not be migrated before they pass.
- Two unrelated operations of the same amount on both accounts within 3 days can look like a transfer. That hides a real expense until corrected, so Comptes labels each detected transfer.
- A displayed current account balance is as good as the last typed one: if the bank rewrites a label, an operation can appear twice and be applied twice. Correcting the balance fixes it.
- Savings balances do not follow the transfers answered as savings; the owner updates them.
- A payment to URSSAF must not also be typed as a fixed charge: that would deduct it again.
- An income paid in several parts must be entered as several incomes.
- Unspent money is not carried over to the next month.

## Owner steps to try the branch

By hand, after row 5. Commands work in zsh and fish. Run them in this branch's folder unless stated otherwise.

1. Open a draft pull request and wait for both CI jobs to pass. Stop here if the `database` job fails.
2. Stop the running app with Ctrl+C in its terminal. Leave the database running.
3. Copy the settings file from the folder of the current app, replacing the placeholder:

   ```sh
   cp '/path/to/current/app/.env' .env
   chmod 600 .env
   pnpm install --frozen-lockfile
   ```

4. Save the database, then check that the copy can be read. It contains bank data; `dumps/` is ignored by git.

   ```sh
   mkdir -p dumps
   chmod 700 dumps
   docker compose --project-name budget-poc exec -T postgres pg_dump -U budget_poc -Fc budget_poc > dumps/before-budget.dump
   docker compose --project-name budget-poc exec -T postgres pg_restore --list < dumps/before-budget.dump
   ```

5. Count the operations, migrate, and count again. The two numbers must be equal.

   ```sh
   docker compose --project-name budget-poc exec -T postgres psql -U budget_poc -d budget_poc -c 'select count(*) from transactions'
   pnpm db:migrate
   docker compose --project-name budget-poc exec -T postgres psql -U budget_poc -d budget_poc -c 'select count(*) from transactions'
   ```

6. Build and start. The existing Tailscale Serve rule still applies, since the port is the same.

   ```sh
   pnpm build
   pnpm start
   ```

7. Open the app on the phone and the laptop. Type the month's income, charges and savings, and confirm the suggested matches. In Comptes, answer the questions about transfers, type both current account balances, and check how each operation is counted. Compare the remaining amount with a calculation by hand.
8. To go back, stop the app and start the previous version from its folder. The new tables do not disturb it. **Do not run the previous version's `pnpm poc:wipe`: it deletes the whole volume, typed data included.**
9. When satisfied, move `dumps/before-budget.dump` to the Trash.
