import { defineConfig } from 'drizzle-kit'
import { getRuntimeConfig } from '@/shared/config/runtime-config.server'

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/features/bank-sync/infrastructure/database/bank-sync-schema.server.ts',
  out: './drizzle',
  ...(process.env.DATABASE_URL === undefined ? {} : { dbCredentials: { url: getRuntimeConfig().DATABASE_URL } }),
})
