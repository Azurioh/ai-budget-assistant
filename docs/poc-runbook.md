# Bank sync POC runbook

Use the POC on the owner's Mac with FileVault enabled and a user-owned device on the tailnet. The exact fish commands and real values are in the ignored `.pipeline-reports/owner-steps.md`. These steps are for the owner to run by hand.

## Set up local access

1. Install Node.js 26 and pnpm 12, then run `pnpm install --frozen-lockfile`.
2. Fill in `.env` from `.env.example`. Use the owner's Tailscale login, the Enable Banking application ID, the absolute path to the signing key, the bank name, and the same database password in both database settings. URL-encode the password in `DATABASE_URL`. The registered redirect has the form `https://app.example.test/api/bank/callback`. Restrict `.env` and the signing key to the owner with mode `600`.
3. Start the database with `docker compose --project-name budget-poc up -d postgres` and apply the checked-in migration using the commands in the ignored owner steps. Run `pnpm build` and `pnpm start`.
4. Check whether port 443 is available and record any existing Tailscale Serve rules. Publish the loopback app at port 443 with Tailscale Serve, preserving those rules. The owner should receive HTTP 200 on the tailnet URL and HTTP 403 when requesting `http://127.0.0.1:3200` directly. If either check fails, stop before connecting the bank.
5. Open the page through Tailscale on the laptop and phone.

## Connect and verify

1. Connect the personal account. Wait for its first sync before connecting the professional account. Full history is available for about an hour, so retry a failed first sync promptly.
2. Sync the personal account again to check that CIC accepts both accesses at once. Sync both again. Expect zero additions on each except genuinely new operations.
3. Compare about ten operations against the bank's app, including a pair of identical operations if present. Sync again a few days later and check that each formerly pending operation appears once.
4. Save a copy of the [observation template](poc-observations.md) at the ignored `.pipeline-reports/observations.md` and fill in the copy, including the cost. Keep the committed template empty.

If the bank rate-limits the connection, wait six hours. To raise the limit, set `BANK_PSU_IP` to the owner's public IP in the ignored `.env` and restart the app.

## Remove POC data

Stop the app, keep the POC database running, and run `pnpm poc:wipe`. Type `WIPE` to close bank access and permanently delete the `budget-poc` database volume. If any access remains open or the command cannot determine the count, revoke the access from the bank or Enable Banking. Open access lasts until it expires or is revoked.

Remove the POC's Tailscale Serve rule using the ignored owner steps. Machine backups may still contain prior copies of the Docker data.

Before hosting, design encryption for stored bank data, encryption for bank session IDs, and encrypted backups. See the [hosting requirements in the plan](plans/poc-bank-sync.md#before-hosting-the-app).
