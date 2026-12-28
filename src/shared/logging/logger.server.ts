import { z } from 'zod'

const LOG_CODE = /^[a-z][a-z0-9_]*$/i
const logEntry = z.object({
  event: z.string().regex(LOG_CODE),
  internalId: z.uuid().optional(),
  count: z.int().nonnegative().optional(),
  durationMs: z.number().nonnegative().optional(),
  httpStatus: z.int().min(100).max(599).optional(),
  errorCode: z.string().regex(LOG_CODE).optional(),
})

/**
 * Writes a structured event after picking and validating its public fields.
 * @param entry The event and optional diagnostic metadata.
 * @returns Nothing.
 */
export function logEvent(entry: Readonly<Record<string, unknown>>): void {
  const result = logEntry.safeParse(entry)
  if (result.success) {
    console.info(JSON.stringify(result.data))
  }
}
