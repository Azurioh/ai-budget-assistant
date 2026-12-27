# Budget assistant

This private-by-default application is the foundation for the [bank sync proof of concept](docs/plans/poc-bank-sync.md).

## Run locally

1. Install Node.js 26 and pnpm 12.
2. Run `pnpm install --frozen-lockfile`.
3. Copy `.env.example` to `.env` and set `OWNER_TAILSCALE_LOGIN` to your Tailscale login.
4. Run `pnpm build` and `pnpm start`.

The production server listens at `http://127.0.0.1:3200`. Access it through Tailscale Serve from the owner's account. Direct loopback requests without the trusted identity header receive a 403. Use a user-owned device on the tailnet.

## Verify

Run `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test`, and `pnpm scan:secrets`. The HTTP tests run against the production build with fictional configuration. The secret scanner checks the current branch's full history and the current contents of tracked files.
