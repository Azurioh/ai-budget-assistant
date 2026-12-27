import { createHash, randomBytes } from 'node:crypto'
import type { AuthorizationStateProvider } from '@/features/bank-sync/application/ports/authorization-state.provider'

const STATE_BYTES = 32

/** Creates a random state and stores its SHA-256 digest separately. */
export const authorizationStateProvider: AuthorizationStateProvider = {
  generate: () => randomBytes(STATE_BYTES).toString('base64url'),
  digest: (state) => createHash('sha256').update(state).digest('hex'),
}
