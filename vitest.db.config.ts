import { defineConfig } from 'vitest/config'
import { requireTestDatabaseUrl } from './src/shared/config/test-database-config'

requireTestDatabaseUrl()

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: { include: ['src/**/*.db.test.ts'], fileParallelism: false },
})
