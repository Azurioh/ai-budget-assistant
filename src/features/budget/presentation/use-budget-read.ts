import { useState } from 'react'
import { getBudgetMonth } from '@/features/budget/presentation/server/budget.functions'

/** @returns The budget read, with a missing snapshot for either kind of read failure. */
export async function readBudgetSnapshot() {
  try {
    const result = await getBudgetMonth()
    return result.ok ? result.budget : null
  } catch {
    return null
  }
}

/** @param snapshot The latest loader snapshot, or null if the read failed.
 * @returns The last usable snapshot and whether writes must wait for a read.
 */
export function useBudgetRead<Snapshot>(snapshot: Snapshot | null) {
  const [lastGood, setLastGood] = useState(snapshot)
  if (snapshot !== null && snapshot !== lastGood) {
    setLastGood(snapshot)
  }
  return { snapshot: snapshot ?? lastGood, unavailable: snapshot === null }
}
