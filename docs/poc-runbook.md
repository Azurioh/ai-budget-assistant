# Bank sync POC runbook

Use the POC on the owner's Mac with FileVault enabled and a user-owned device on the tailnet. The exact fish commands and real values are in the ignored `.pipeline-reports/owner-steps.md`. These steps are for the owner to run by hand.

## Set up local access

1. Install Node.js 26 and pnpm 12, then run `pnpm install --frozen-lockfile`.
2. Fill in `.env` from `.env.example`. Use a loopback host and the database name in `DATABASE_URL`. Use the owner's Tailscale login, the Enable Banking application ID, the absolute path to the signing key, the bank name, and the same database password in both database settings. URL-encode the password in `DATABASE_URL`. The registered redirect must end at exactly `/api/bank/callback`, with no query or fragment, as in `https://app.example.test/api/bank/callback`. Restrict `.env` and the signing key to the owner with mode `600`.
3. Start the database with `docker compose --project-name budget-poc up -d postgres`. Run `docker compose --project-name budget-poc exec -T postgres pg_isready -h 127.0.0.1 -U budget_poc -d budget_poc` until it reports that PostgreSQL is accepting connections. Run `pnpm db:migrate` to apply the checked-in migration, then run `pnpm build` and `pnpm start`.
4. Check whether port 443 is available and record any existing Tailscale Serve rules. Publish the loopback app at port 443 with Tailscale Serve, preserving those rules. The owner should receive HTTP 200 on the tailnet URL and HTTP 403 when requesting `http://127.0.0.1:3200` directly. If either check fails, stop before connecting the bank.
5. Open the dashboard through Tailscale on the laptop and phone. Verify that it loads without a storage error before connecting a bank.

## Connect and verify

1. Connect the personal account. Wait for its first sync before connecting the professional account. Full history is typically available for about an hour after authorization. Retry a failed first sync promptly. If the first full fetch does not succeed within that window, record history depth as inconclusive and authorize again.
2. If the dashboard says the accounts share a bank connection, record the two-accesses-at-once result as inconclusive. Otherwise, sync the personal account again to check that CIC accepts both accesses at once. Sync both accounts again. Expect zero additions on each except genuinely new operations.
3. Compare about ten operations against the bank's app, including a pair of identical operations if present. Sync again a few days later and check that each formerly pending operation that has booked appears once. Each successful sync replaces the whole pending list. An operation pending beyond the 89-day fetch limit is no longer shown if the bank leaves it out of the response. Check its status in the bank app.
4. Save a copy of the [observation template](poc-observations.md) at the ignored `.pipeline-reports/observations.md` and fill in the copy, including the cost. Keep the committed template empty.

If the bank rate-limits the connection, wait six hours. If this delays the first full fetch past the history window, authorize again after the wait. To raise the limit, set `BANK_PSU_IP` to the owner's public IP in the ignored `.env` and restart the app. If the bank returns HTTP 422 with `PSU_HEADER_NOT_PROVIDED`, remove `BANK_PSU_IP` from `.env` and restart the app so it sends neither PSU header.

## Try the monthly budget branch

By hand, after row 5. Commands work in zsh and fish. Run them in this branch's folder unless stated otherwise.

1. Open a draft pull request and wait for both CI jobs to pass. Stop here if the `database` job fails.
2. Stop the running app with Ctrl+C in its terminal. Leave the database running.
3. Copy the settings file from the folder of the current app, replacing the placeholder:

   ```sh
   cp '/path/to/current/app/.env' .env
   chmod 600 .env
   pnpm install --frozen-lockfile
   ```

4. Back up the database, read the whole archive and compare operation counts before and after the migration. Paste the block as one command in zsh or fish. Stop here if it fails or the counts differ. The unique archive stays in the git-ignored `dumps/` directory and contains bank data.

   ```sh
   sh -c '
     set -eu
     trap "echo Stop here and keep the backup. >&2" EXIT
     umask 077
     mkdir -p dumps
     chmod 700 dumps
     archive=$(mktemp dumps/before-budget.XXXXXXXX)
     echo "Backup: $archive"
     db() { docker compose --project-name budget-poc exec -T postgres "$@"; }
     count() { db psql -X -At -v ON_ERROR_STOP=1 -U budget_poc -d budget_poc -c "select count(*) from transactions"; }
     db pg_dump -U budget_poc -Fc budget_poc > "$archive"
     test -s "$archive"
     db pg_restore --file=/dev/null < "$archive"
     before=$(count)
     case "$before" in ""|*[!0-9]*) exit 1 ;; esac
     pnpm db:migrate
     after=$(count)
     echo "Operations before: $before; after: $after"
     test "$before" = "$after"
     trap - EXIT
   '
   ```

5. Build and start. The existing Tailscale Serve rule still applies, since the port is the same.

   ```sh
   pnpm build
   pnpm start
   ```

6. Open the app on the phone and the laptop. Type the month's income, charges and savings, and confirm the suggested matches. In Comptes, answer the questions about transfers, type both current account balances, and check how each operation is counted. Compare the remaining amount with a calculation by hand.
7. To go back, stop the app and start the previous version from its folder. The new tables do not disturb it. **Do not run the previous version's `pnpm poc:wipe`: it deletes the whole volume, typed data included.**
9. When satisfied, move the archive at the exact path printed in step 4 to the Trash.

## Remove POC data

Stop the app, keep the POC database running, and run `pnpm poc:wipe`.

- Type `WIPE` to close access and remove bank operations, accounts, authorization and sync history, transfer answers, and typed current account balances. Income, charges, monthly settings and typed savings balances are kept. Linked records keep their amounts and dates. After reconnecting, confirm links and answer transfers again, and re-enter current account balances. If access closure cannot be confirmed or the database is unreachable, the command exits with an error without deleting the data.
- Type `WIPE ALL` when you intend to permanently delete the entire `budget-poc` database volume, including typed budget data. Volume removal proceeds even if the command cannot contact the database or close every access.
- Any other answer cancels the command.

If any access remains open or the command cannot determine the count, revoke the access from the bank or Enable Banking. Open access lasts until it expires or is revoked.

Remove the POC's Tailscale Serve rule using the ignored owner steps. Machine backups may still contain prior copies of the Docker data.

Before hosting, design encryption for stored bank data, encryption for bank session IDs, and encrypted backups. See the [hosting requirements in the plan](plans/poc-bank-sync.md#before-hosting-the-app).
