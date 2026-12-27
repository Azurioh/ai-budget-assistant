# Budget assistant

This private-by-default application connects personal and professional bank accounts for the [bank sync proof of concept](docs/plans/poc-bank-sync.md). The page shows sync results, observations and transactions.

Follow the [owner runbook](docs/poc-runbook.md) to set up the local database and Tailscale Serve, connect the bank, record observations and remove POC data. The production server listens at `http://127.0.0.1:3200` and accepts requests from the owner's Tailscale identity. A direct loopback request without the trusted identity header receives a 403.

## Verify

Run `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test`, and `pnpm scan:secrets`. The HTTP tests run against the production build with fictional configuration. The secret scanner checks the current branch's full history and the current contents of tracked files.
