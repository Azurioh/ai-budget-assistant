# Plan: bank sync proof of concept

Status: decisions confirmed by the owner on 2026-12-27, nothing implemented.

Goal: connect the owner's CIC personal and professional accounts through Enable Banking (read-only), fetch the longest history available, show it on one page, sync again without duplicates, and collect the observations that decide whether the V1 can rely on this source.

Out of scope: AI, categories, budget calculation, polished design, payments, CSV import, balances, scheduled sync, Dokploy.

## Decisions

All confirmed by the owner on 2026-12-27. D2 holds for the POC only: see "Before hosting the app".

| # | Decision |
|---|---|
| D1 | Only the Tailscale login set in the env file can use the app, read from the `Tailscale-User-Login` header added by Tailscale Serve. The app listens on `127.0.0.1` only. Everything else gets a 403. No password. |
| D2 | For the POC on the owner's Mac: disk encryption (FileVault) and a database reachable from that Mac only, no encryption inside the app. Storage stays behind its interface so encryption can be added later. |
| D3 | Kept per transaction: dates, amount, currency, direction, status, label, counterparty name, bank operation code, bank reference, source. IBANs are masked in every text field. The raw bank response is never stored. |
| D4 | Kept of the bank access: session id, account ids, account fingerprint (`identification_hash`), last 4 IBAN characters, expiry date. Never the authorization code or a signed token. |
| D5 | Access requested for the maximum the bank allows (`maximum_consent_validity`), because the POC must observe it. |
| D6 | PostgreSQL through a compose file, bound to `127.0.0.1:55450`, data in a named Docker volume outside the repository. |
| D7 | `pnpm poc:wipe` asks for confirmation, closes the accesses at Enable Banking, then deletes the volume even if closing failed, and says so. |
| D8 | Pending operations within the fetch window are replaced as a whole at each successful sync, never matched to booked ones. Pending operations before the lower bound remain marked as unverified. How long a replaced operation stayed pending is lost. |
| D9 | Two buttons, personal and professional. The mark comes from the account's `usage`, else from the button. The owner can correct it, and later syncs keep the correction. |
| D10 | No PSU header is sent by default. Setting `BANK_PSU_IP` turns on `Psu-Ip-Address` (that value) and `Psu-User-Agent` (the browser's). |

### Before hosting the app

Hosting is **blocked** until all three are designed: encryption of the stored bank data, encryption of the bank session ids, and encrypted backups. None is built in the POC. Use cases reach storage only through the repository interfaces, so the change stays inside the database adapters.

## Public repository rules

The GitHub repository is public. Every committed file, commit message, commit author address, CI log and pull request text is public, from the first commit of row 1. These rules apply to every row.

- **P1.** No committed file contains a secret, real bank data, a Tailscale hostname or login, an IP address of the owner, an email address, the Enable Banking application id, an absolute home path, or the name of another program on the owner's machine. Real values go in the ignored `.env`. `.env.example` and the docs use neutral placeholders such as `app.example.test`. Loopback addresses (`127.0.0.1`) are allowed.
- **P2.** The owner's real values and exact commands live in `.pipeline-reports/owner-steps.md`, which is ignored by git. The list of real values to search for lives in `.pipeline-reports/private-values.txt`, one per line, also ignored. Neither is copied, quoted or committed.
- **P3.** Fixtures are invented. They are never derived from a real bank response, even anonymized.
- **P4.** CI uses no secret and never prints environment values. Test failures show fictional data only.
- **P5.** Commits use the owner's GitHub `noreply` address, the one already in the public history, not another address from the git configuration. Command: `git -c user.email="$(git log --max-parents=0 -1 --format=%ae)" commit …`. Tool attribution lines with a `noreply` address are allowed.

## Technical choices

Drizzle for the schema and migrations, `jose` for the token, `zod` for bank responses, `oxlint` for lint, plain CSS, and no client data library.

## Facts the plan relies on

Read on 2026-12-27 in the Enable Banking reference, linked-accounts, FAQ and France pages, and the TanStack Start, Nitro and Tailscale Serve docs.

- Token: RS256, `kid` = application id, `iss` `enablebanking.com`, `aud` `api.enablebanking.com`, at most 24 hours. One can be made per request.
- Linking accounts does not authorize the app: `POST /auth`, redirect, then `POST /sessions` with the `code`. Accounts that are not linked are stripped from the response, possibly leaving an empty list.
- Session ids and account `uid`s change at every authorization. `identification_hash` is the stable account identifier.
- `strategy=longest` is advised for the first fetch, `default` afterwards. Full history is available for about one hour after authorization, then often 90 days only.
- Pagination: continue while `continuation_key` is not null, even after an empty page, with the other parameters unchanged.
- `transaction_id` is not stable. `entry_reference` should be unique per account, but some banks repeat it, omit it, or have none for pending operations.
- PSU headers: all those the bank requires, or none. With none, many banks allow about 4 fetches a day.
- Some banks allow only one session per user: connecting the professional account could end the personal access.
- TanStack Start installs its CSRF protection by itself only when `src/start.ts` does not exist. This plan creates that file, so it must add the protection explicitly.
- Tailscale Serve removes client-supplied copies of its identity headers. This holds only if the app cannot be reached except through Serve.

Not stated by the docs, so handled as unknown: the exact ASPSP name for CIC, whether CIC returns both accounts in one authorization, card and pending operations at CIC, whether an amount can be negative, and the price of restricted mode.

Registry versions on 2026-12-27 (recheck at install, use `pnpm add`): `@tanstack/react-start` 1.170.3, `@tanstack/react-router` 1.172.1, `nitro` 3.0.26122300, `vite` 8.4.6, `@vitejs/plugin-react` 6.4.0, `react` and `react-dom` 19.3.1, `typescript` 7.1.2, `zod` 4.6.7, `jose` 6.3.1, `drizzle-orm` 0.45.4, `drizzle-kit` 0.31.11, `pg` 8.23.1, `vitest` 5.1.2, `oxlint` 1.99.0. `typescript-eslint` does not support TypeScript 7, hence `oxlint`. Use Node 26 and pnpm 12. This combination has not been built yet: row 1 proves it. If TypeScript 7 blocks the build, ask before pinning an older version.

## Design

```
src/
  start.ts                       access guard + CSRF protection
  router.tsx  routeTree.gen.ts (generated, committed)
  routes/  __root.tsx  index.tsx  api/bank/callback.ts
  shared/  access/  config/  logging/  providers/
  features/bank-sync/  domain/  application/  infrastructure/  presentation/
```

Domain and application import no framework, database or bank SDK. Server-only files end in `.server.ts`, so Start's import protection keeps them out of the browser bundle.

### Tables

- `auth_attempts`: `state_hash` (unique), `requested_kind`, `created_at`, `expires_at`, `consumed_at`.
- `connections`: `session_id`, `requested_kind`, `valid_until`, `status` (`active`, `expired`, `closed`), `created_at`.
- `accounts`: `identification_hash` (unique), `connection_id`, `uid`, `kind` (`personal`, `professional`), `kind_set_by_owner`, `iban_last4`, `currency`, `product`, `cash_account_type`, `last_booked_sync_at`, `needs_full_history`.
- `transactions`: `account_id`, `source` (`bank` for the POC), `status` (`booked`, `pending`), `pending_unverified`, `dedup_key`, `entry_reference`, `amount_cents` (positive integer), `currency`, `direction` (`credit`, `debit`), `booking_date`, `transaction_date`, `value_date`, `effective_date`, `label`, `counterparty`, `bank_code`, `first_seen_at`. Unique on (`account_id`, `dedup_key`) for booked rows.
- `sync_runs`: `account_id`, `status` (`running`, `succeeded`, `failed`, `interrupted`), `strategy`, `started_at`, `finished_at`, `pages`, `received`, `inserted`, `already_known`, `repeated_in_fetch`, `pending`, `ignored_by_status`, `unreadable`, `error_code`. At most one `running` per account, enforced by a partial unique index.

### Connection and callback

1. A button posts to a server function. It finds CIC in `GET /aspsps?country=FR` by exact name (`BANK_ASPSP_NAME`), and checks that it supports the requested `psu_type`. With no exact match, it stops and lists the names containing "CIC".
2. It creates a random 256-bit `state`, stores only its SHA-256 with a 30-minute expiry, calls `POST /auth` (transactions only, balances off, extended history on), and sends the browser to the returned HTTPS address.
3. The callback marks the attempt as used in one atomic update (`consumed_at is null and expires_at > now`). No match means a 400, and no bank call. This covers a missing, unknown, expired and reused state. A bank error or a cancel also uses up the attempt.
4. The state is not tied to a cookie, because the bank may return the owner to another browser. The access guard still applies to the callback.
5. It exchanges the code, saves the connection and accounts, starts the first sync in the background, and answers 303 to `/`. The code, state and bank error text never appear in the page or the logs. If a new session cannot be saved and the database commit was never attempted, or there are no usable accounts, the callback closes the session. If the access might still be open, it tells the owner to revoke it from the bank or Enable Banking.

### Sync

- Accounts are synced one after another, each with its own run. A failure on one does not touch the others.
- First sync after any authorization: `strategy=longest`, no dates. Later ones: `strategy=default` with `date_from` = the earlier of (newest booked date minus 30 days) and (oldest pending date, when present), clamped to no earlier than today minus 89 days. After a gap of more than 89 days, reconnect to get the full history.
- All pages of an account are read into memory, then written in one database transaction. If any page fails, nothing is written for that account, `needs_full_history` keeps its value, and the page shows the error with a retry button.
- Safeguards: a repeated `continuation_key` stops the sync with an error, as does passing 500 pages or 10 minutes. Each request has a 60-second timeout and an 8 MiB response limit. A sync aborts before storing transactions if all response bodies combined exceed 16 MiB, including retries. A GET is retried once after a timeout, a network error or a 5xx, never after a 429.
- A `running` run older than 15 minutes becomes `interrupted` when the next sync starts, so a restart cannot block an account.
- `EXPIRED_SESSION`, `CLOSED_SESSION` and `REVOKED_SESSION` mark the connection `expired`, and the page offers to reconnect.

### Mapping and duplicates

- `BOOK` is booked. `PDNG` and `HOLD` are pending. `SCHD`, `CNCL`, `RJCT`, `OTHR` are counted per status and not stored.
- Amounts are parsed from the decimal string without floating point, always in hundredths, and stored as an absolute value; the direction comes from `credit_debit_indicator`. More than 2 significant decimals, or a value beyond the safe integer range, is unreadable.
- `effective_date` is the booking date, else the transaction date, else the value date. An operation with none, or an invalid one, is counted as `unreadable` without failing the sync.
- IBANs matching their national format and checksum are replaced by `[IBAN …1234]` in labels, counterparties, bank references and operation codes before storage or display. Whitespace is allowed throughout a candidate.
- A booked identity includes the effective date, amount, currency, direction, and normalized original reference, label and counterparty. The original text is normalized and hashed in memory before masking. Only the final 64-character SHA-256 key, which includes the rank within that identity, is stored with the masked transaction text. Distinct purchases sharing a reference get separate keys. Identical operations in one fetch each keep a rank, including operations with a reference. The same operations in a later fetch add nothing. Extra identical occurrences with a reference are counted in `repeated_in_fetch`.
- Known limits: if the bank rewrites a label or counterparty, or starts giving a reference it did not give before, an operation can appear twice. The page shows the share of operations with a reference.
- Pending rows in the fetch window are deleted and replaced in the same database transaction. Pending rows older than the bounded window stay marked as unverified. A pending operation in the window that gets booked disappears from pending and enters as booked, once.

### Logs

One logger accepts only a fixed list of fields: event name, internal ids, counts, durations, HTTP status, error code. It never receives an error object, a message, a URL or a bank text. Database errors are caught at the repository boundary, because Drizzle puts query parameters in its messages. Unexpected errors are replaced by a generic error before they reach the framework's own console output.

## Rows

The rows run one after another in this workspace, committed locally on `Azurioh/poc-bank-sync`; the Branch field is the name to use if a row is ever split out. No push, no pull request. No worker starts Docker or a database, reads the `.pem` file, calls the real bank API, or changes Tailscale. The public repository rules P1 to P5 apply to each row.

Common Verify, called **V** below. Row 1 creates these scripts:

```sh
pnpm install --frozen-lockfile && pnpm lint && pnpm typecheck && pnpm build && pnpm test && pnpm scan:secrets
```

Every row also runs the public check **P**, after its commits. It is local only, because its list holds the real values:

```sh
test -s .pipeline-reports/private-values.txt
git grep -lFi -f .pipeline-reports/private-values.txt HEAD                             # must find nothing
git log --format='%an %ae %cn %ce %B' origin/main..HEAD | grep -cFi -f .pipeline-reports/private-values.txt   # must print 0
git log -p --format= origin/main..HEAD | grep -cFi -f .pipeline-reports/private-values.txt                    # must print 0
```

### Row 1: app foundation, closed by default

1. **Objective**: a TanStack Start app that builds, runs on `127.0.0.1` only, and answers only the owner's Tailscale login.
2. **Limits**: no bank code, no database. The first commit contains only `.gitignore`, before any other file; the secret scan comes next, before application code.
3. **Files** (all new unless marked): `.gitignore`, `.env.example`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` (only if pnpm needs it for build approvals), `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `.oxlintrc.json`, `.gitleaks.toml`, `scripts/scan-secrets.sh`, `.github/workflows/ci.yml`, `src/start.ts`, `src/router.tsx`, `src/routeTree.gen.ts`, `src/routes/__root.tsx`, `src/routes/index.tsx`, `src/styles.css`, `src/shared/access/**`, `src/shared/config/**`, `src/shared/logging/**`, `README.md` (modified).
4. **Branch**: `feat/app-foundation`
5. **Verify**: **V** and **P**, then `git check-ignore --no-index secrets/a.txt a.pem a.key .env .env.local a.dump a.sql.gz .pipeline-reports/a` lists all eight, `git check-ignore --no-index .env.example drizzle/0000_a.sql` lists nothing, and `shellcheck scripts/scan-secrets.sh` is clean.
6. **Acceptance**:
   - `.gitignore` covers `/secrets/`, `*.pem`, `*.key`, `.env`, `.env.*` (except `.env.example`), database dumps (`*.dump`, `*.sql.gz`, `*.backup`, `/dumps/`) but not the migrations, `.pipeline-reports/`, `node_modules`, `.output` and other build outputs.
   - `pnpm start` sets `HOST=127.0.0.1` and `PORT=3200` in the command itself, so the env file cannot widen them, and loads `.env` with `--env-file`.
   - Tests: the right login passes. A missing, different or empty login gets a 403 with no app content, on the page, on a server function and on `/api/*`. An empty `OWNER_TAILSCALE_LOGIN` prevents startup; it never means "everyone".
   - The login comparison ignores case and is exact otherwise.
   - `createCsrfMiddleware` is registered in `src/start.ts` for server functions; a test shows a cross-site call is refused.
   - Every response has `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. HTML responses also forbid framing.
   - The logger drops any field outside its list (test).
   - The app refuses to start when a required variable is missing, empty or invalid. The message lists the variable names and never prints a value, including an invalid one (test). Later rows extend this to their own variables.
   - `pnpm scan:secrets` runs gitleaks (8.30.1 on 2026-12-27) over the whole history of the branch and the working tree's tracked files, with values redacted in its output. The script downloads the pinned version into an ignored folder and checks a SHA-256 written in the script. The same script runs locally and in CI.
   - `.gitleaks.toml` keeps the default rules and adds generic patterns for P1: private keys, `*.ts.net` names, addresses in 100.64.0.0/10, home paths, email addresses, IBANs. The patterns contain no real value. Exceptions are narrow and limited to placeholders and invented fixtures.
   - The scan is proven to work: in a temporary repository, an invented key and an invented `ts.net` name each make it fail. They are never committed here.
   - CI runs **V** on `pull_request` and on pushes to `main`, never on `pull_request_target`. It has `permissions: contents: read`, uses no secret, fetches the full history for the scan, does not keep checkout credentials, and pins every action by full commit SHA with its version in a comment.
7. **Size**: sensitive (access control, new dependencies).
   **Threat check**: another tailnet user, a tagged device or Funnel has no matching header, so 403. A stranger's pull request runs CI without any secret and with read-only rights. A device on the local network cannot reach a loopback port. A web page open in the owner's browser cannot call server functions (CSRF). Accepted: a program already running on this Mac can forge the header; it could read the `.env` file too.

### Row 2: bank rules and Enable Banking client

1. **Objective**: tested domain rules and a client that signs requests, reads all pages and returns clean operations, with no database.
2. **Limits**: after row 1. HTTP is always faked in tests; the signing key is generated in the test. No route, no page.
3. **Files**: `package.json` and `pnpm-lock.yaml` (modified, `jose`), `.env.example` (modified), `src/shared/config/**` (modified), `src/shared/providers/**` (new), `src/features/bank-sync/domain/**` (new), `src/features/bank-sync/application/ports/**` (new), `src/features/bank-sync/infrastructure/enable-banking/**` (new).
4. **Branch**: `feat/enable-banking-client`
5. **Verify**: **V** and **P**
6. **Acceptance**:
   - The application id, key path, redirect address and bank name come from the env file only, and are required at startup. `.env.example` gives placeholders.
   - Tests use an invented application id, invented accounts and invented operations (P3).
   - Token test, verified with the generated public key: right header and claims, lifetime of 5 minutes.
   - The key is read from the absolute path in `ENABLE_BANKING_PRIVATE_KEY_PATH`. A missing, unreadable or invalid file gives an error that contains neither the path's content nor key material.
   - Pages: three pages, an empty page with a key in the middle, a failing third page, a repeated key, the page cap and the time cap. Parameters stay the same on every page.
   - Retry: once for a timeout, network error or 5xx on a GET; none for a 429 or any POST.
   - Bank errors become typed errors carrying only the HTTP status and a known code; an unknown code becomes `UNKNOWN`. A response with an unexpected shape becomes `INVALID_RESPONSE`, without its content.
   - Amounts: `12.3`, `12.30`, `0.01`, `-12.30`, a large value, `12.345` and `abc`.
   - Keys: a reused reference with different amounts, labels or counterparties gives separate keys; two identical operations in one fetch get two keys with or without a reference; reordered and overlapping fetches add no keys for those operations.
   - IBANs with and without spaces are masked; a long number that is not an IBAN is unchanged.
   - Each status is mapped as described; one unreadable operation does not lose the others.
   - PSU headers: none without `BANK_PSU_IP`, both with it.
   - A label containing HTML or instructions stays plain text.
7. **Size**: sensitive (private key, untrusted input, new dependency).
   **Threat check**: a malformed or hostile bank response must not crash the sync, loop forever or reach the logs. Key leakage through an error message is covered by a test that searches the error's message, stack and cause.

### Row 3: storage, connection and sync

1. **Objective**: connect an account, handle the callback, and sync without duplicates, up to the database.
2. **Limits**: after row 2. No page beyond what row 1 made. The migration is generated and reviewed (`db-migration-safety` skill), never applied by the worker. If `drizzle-kit generate` turns out to need a database, stop and ask.
3. **Files**: `package.json` and `pnpm-lock.yaml` (modified: `drizzle-orm`, `pg`, `drizzle-kit`, `@types/pg`), `.env.example` (modified), `.github/workflows/ci.yml` (modified), `vitest.config.ts` (modified), `vitest.db.config.ts` (new), `compose.yaml` (new), `drizzle.config.ts` (new), `drizzle/**` (new, generated), `src/shared/config/**` (modified), `src/shared/database/**` (new), `src/features/bank-sync/application/**` (new, and ports modified), `src/features/bank-sync/infrastructure/**` (new and modified), `src/features/bank-sync/presentation/server/**` (new), `src/routes/api/bank/callback.ts` (new), `src/routeTree.gen.ts` (regenerated).
4. **Branch**: `feat/bank-sync-storage`
5. **Verify**: **V** and **P**, plus `pnpm db:generate` leaves `drizzle/` unchanged. `pnpm test:db` runs in CI only, against a PostgreSQL service.
6. **Acceptance**:
   - Callback tests with in-memory adapters: valid; missing, unknown, expired and reused state; bank cancel; expired code; no linked account returned. Refused states make no bank call. Two simultaneous callbacks with one state give one connection.
   - The callback answers 303 before the first sync ends.
   - Second sync of the same data: 0 inserted. Reconnecting the same account with a new `uid`: same account, 0 inserted, the owner's kind kept.
   - An operation pending in sync 1 and booked in sync 2 appears once, booked. A failed sync leaves the previous pending rows in place.
   - Account A failing on page 3: nothing written for A, a failed run with its code, and account B synced.
   - Two simultaneous syncs of one account: the second is refused. A stale run becomes `interrupted`.
   - The first sync after authorization uses `longest`, and still does if the previous attempt failed.
   - A server function returns only a success or a known error code. A test provokes a database error and a bank error containing a fictional label, and finds it neither in the captured console output nor in the response.
   - `compose.yaml`: fixed project name `budget-poc`, port `127.0.0.1:55450`, named volume, password from the env file.
   - `pnpm test:db` refuses to run unless `TEST_DATABASE_URL` names a database ending in `_test`. It covers migration, unique indexes, all-or-nothing writing, pending replacement and single use of a state. The CI job provides that database.
   - Use cases depend only on repository interfaces; no Drizzle type leaves the database adapters. The CI database uses a throwaway password written in the workflow, not a secret.
   - No column is meant to hold a full IBAN, a code, a token or a raw response.
7. **Size**: sensitive (personal data, authorization flow, dependencies, migration).
   **Threat check**: a forged or replayed callback is stopped by the state check, and a login CSRF needs both a valid state and the owner's tailnet identity. Someone reading the database gets session ids, unusable without the private key, but also gets the transactions: accepted under D2 for the POC on the owner's Mac only.

### Row 4: page, observations, wipe and runbook

1. **Objective**: one page to connect, sync, read transactions and see the observations, plus the wipe command and the owner's runbook.
2. **Limits**: after row 3. Simple styling only. No chart, search or export. The worker tests rendering with fictional data and does not open the real app.
3. **Files**: `package.json` (modified, scripts), `README.md` (modified), `docs/poc-runbook.md` (new), `docs/poc-observations.md` (new, empty template), `scripts/poc-wipe.ts` (new), `src/routes/index.tsx` (modified), `src/routeTree.gen.ts` (regenerated if needed), `src/styles.css` (modified), `src/features/bank-sync/presentation/**` (new and modified), `src/features/bank-sync/application/**` and `src/features/bank-sync/infrastructure/**` (new and modified: read queries, kind correction, closing accesses).
4. **Branch**: `feat/bank-sync-page`
5. **Verify**: **V** and **P**, then `grep -rlE 'api\.enablebanking\.com|PRIVATE KEY|DATABASE_URL' .output/public` finds nothing.
6. **Acceptance**:
   - Per account: kind with its correction, last 4 characters, access expiry, and last sync result with its counts or a plain-language error and a retry button.
   - Observations per account: oldest and newest booked dates and depth in days; number booked and pending; ignored statuses; share with a label, with a counterparty and with a bank reference; repeated references; card operations found or not, with their count and how they were recognized (bank code, else label), and the account type; expiry date.
   - Card recognition by label is presented as a guess. With no operation at all, the page says "not known yet", not "no".
   - Transactions: newest first, 50 per page, filter by account, both kept in the URL. Pending ones are marked. The amount shows its sign and currency.
   - While a sync runs, the page refreshes every 3 seconds, and stops when it ends.
   - Usable at 360 px and at 1280 px wide: no sideways scrolling, targets of at least 44 px, nothing that needs hover, spacing from the Fibonacci scale.
   - Bank text is rendered as text (a test uses a label containing a `<script>` tag).
   - `pnpm poc:wipe`: asks to type `WIPE`, then closes each access still open, then runs `docker compose down -v` for project `budget-poc` only. If an access fails to close, or the database is unreachable, it still deletes the volume, prints the number of accesses not closed, and says they last until they expire or are revoked. Any other answer changes nothing. Tests use a fake command runner.
   - The runbook contains the owner steps below with placeholders only, and points to the ignored file for real values; the observation template has a place for the cost, noted by hand. The template is committed empty; the owner fills in a copy at `.pipeline-reports/observations.md`, never the committed file.
7. **Size**: sensitive (shows personal data, destructive command).
   **Threat check**: script injection through a label is stopped by rendering as text. An accidental wipe is stopped by the typed confirmation, and the fixed project name protects other containers.

## Owner steps, by hand

Run them after row 4. Workers never run them. The exact fish commands with real values are in `.pipeline-reports/owner-steps.md` (ignored by git).

1. Fill in `.env` from `.env.example`, and restrict the rights of `.env` and of the private key to the owner.
2. Start the database, wait for PostgreSQL to accept connections, run `pnpm db:migrate`, then build and start the app.
3. Publish the app on the tailnet with Tailscale Serve on port 443, required by the registered redirect address. First check that nothing else answers on that port, and that existing Serve rules are kept. Expected: 200 through Tailscale, 403 on the loopback address. Otherwise stop, and do not connect the bank.
4. Open the dashboard on the laptop and on the phone. Confirm that it loads without a storage error before connecting a bank.
5. Connect the personal account, wait for the end of the sync, then connect the professional one. Full history is typically available for about an hour. Retry a failure promptly. If the first full fetch misses the window, record history depth as inconclusive and authorize again.
6. If the page shows that the accounts share a bank connection, record the simultaneous-access result as inconclusive. Otherwise, check that the personal account still syncs after the second authorization.
7. Sync again: each account must show 0 added, apart from operations that are really new. Compare about ten operations with the bank's app, including two identical ones if there are any.
8. Sync again a few days later and check that operations that were pending and have since booked appear once. Check any unverified older pending operations in the bank app.
9. Fill in the ignored copy of the observation template, and note the cost.
10. When finished, run `pnpm poc:wipe`, which deletes all POC transactions for good, then remove the Serve rule. Backups of the machine may still contain an older copy of the Docker data.

If the bank answers `ASPSP_RATE_LIMIT_EXCEEDED`, wait 6 hours and authorize again if this delays the first full fetch past the history window. To raise the limit, set `BANK_PSU_IP` to the public IP address and restart the app. On HTTP 422 with `PSU_HEADER_NOT_PROVIDED`, remove the setting and restart the app.

## The POC succeeds if

Both accounts connect, the history depth is known for each, the second sync adds nothing, and the observation template is complete. If one account cannot connect or gives no card operations, that is also a valid result, and it must be settled before the V1.
