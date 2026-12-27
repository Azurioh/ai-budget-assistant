import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/features/bank-sync/infrastructure/database/bank-sync-schema.server.ts',
  out: './drizzle',
})
