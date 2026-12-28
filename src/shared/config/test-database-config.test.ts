import { afterEach, expect, it, vi } from 'vitest'
import { requireTestDatabaseUrl } from '@/shared/config/test-database-config'

afterEach(() => vi.unstubAllEnvs())

it.each([
  undefined,
  '',
  'postgresql://127.0.0.1/budget_poc',
  'postgresql://127.0.0.1/budget_poc_test?dbname=budget_poc',
  'postgresql:///budget_poc_test',
  'https://127.0.0.1/budget_poc_test',
])('refuses an unsafe database configuration (%s)', (url) => {
  vi.stubEnv('TEST_DATABASE_URL', url)
  expect(requireTestDatabaseUrl).toThrow('TEST_DATABASE_URL must name a PostgreSQL database ending in _test')
})

it('allows a PostgreSQL test database', () => {
  const url = 'postgresql://127.0.0.1/budget_poc_test'
  expect(requireTestDatabaseUrl(url)).toBe(url)
})
