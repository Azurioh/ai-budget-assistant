import { z } from 'zod'

const testDatabaseUrl = z.url({ protocol: /^postgres(?:ql)?$/, hostname: /.+/ })
  .refine((value) => {
    const url = URL.parse(value)
    return url !== null && /^\/[a-zA-Z0-9_]+_test$/.test(url.pathname) && url.search === '' && url.hash === ''
  })

class TestDatabaseConfigError extends Error {
  constructor() {
    super('TEST_DATABASE_URL must name a PostgreSQL database ending in _test, without URL options.')
    this.name = 'TestDatabaseConfigError'
  }
}

/** Validates the test database URL before any database connection is created.
 * @param value Candidate URL, defaulting to the current process setting.
 * @returns The validated connection string.
 * @throws TestDatabaseConfigError if the target is missing or unsafe.
 */
export function requireTestDatabaseUrl(value = process.env.TEST_DATABASE_URL): string {
  const result = testDatabaseUrl.safeParse(value)
  if (!result.success) {
    throw new TestDatabaseConfigError()
  }
  return result.data
}
