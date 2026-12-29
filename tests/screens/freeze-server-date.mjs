import { mock } from 'node:test'
import { FIXTURE_INSTANT } from './fixture-instant.mjs'

// Preloaded by the screen fixture only. Timers, including request timeouts, still run.
mock.timers.enable({ apis: ['Date'], now: Date.parse(FIXTURE_INSTANT) })
