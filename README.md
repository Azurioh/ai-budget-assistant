# Budget assistant

This private-by-default application shows how much the owner has left to spend this month. It combines sure income, fixed charges, contributions set aside for URSSAF, savings and current spending. It syncs personal and professional accounts through Enable Banking.

- **Mois** shows the remaining amount, the calculation and any transfers that need an answer.
- **Revenus** tracks expected and received income. The owner can mark income as received and link it to a synced operation.
- **Charges** tracks upcoming and paid bills. The owner can confirm matches against synced operations.
- **Comptes** shows current and savings balances, transfer questions, how each operation is counted and the full bank history. The owner enters balances by hand and can correct operation treatments. Account balances stay outside the monthly calculation.

Follow the [owner runbook](docs/poc-runbook.md) to set up the local database and Tailscale Serve, connect the bank, record observations and remove POC data. The production server listens at `http://127.0.0.1:3200` and accepts requests from the owner's Tailscale identity. A direct loopback request without the trusted identity header receives a 403.

## Verify

Run `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test`, and `pnpm scan:secrets`. The HTTP tests run against the production build with fictional configuration. The secret scanner checks the current branch's full history and the current contents of tracked files.
