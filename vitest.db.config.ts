import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { requireTestDatabaseUrl } from './src/shared/config/test-database-config'

requireTestDatabaseUrl()

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src/', import.meta.url)) } },
  test: { include: ['src/**/*.db.test.ts'], fileParallelism: false },
})
