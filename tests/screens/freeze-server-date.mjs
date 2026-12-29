import { mock } from 'node:test'
import { FIXTURE_INSTANT } from './fixture-instant.mjs'

// Preloaded by the screen fixture only. Timers, including request timeouts, still run.
mock.timers.enable({ apis: ['Date'], now: Date.parse(FIXTURE_INSTANT) })

// The mock reuses the native prototype. Seroval identifies dates through its constructor.
// oxlint-disable-next-line eslint/no-extend-native -- Restore the constructor identity in the isolated fixture process.
Object.defineProperty(Date.prototype, 'constructor', { value: Date })
