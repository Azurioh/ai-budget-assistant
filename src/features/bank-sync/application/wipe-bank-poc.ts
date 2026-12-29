const BANK_ONLY_CONFIRMATION = 'WIPE'
const FULL_CONFIRMATION = 'WIPE ALL'
const WIPE_WARNING = 'Any open access lasts until it expires or is revoked. You can revoke it from your bank or Enable Banking.'
const REMOVE_POC_VOLUME = {
  command: 'docker',
  args: ['compose', '--env-file', '/dev/null', '--file', 'compose.yaml', '--project-name', 'budget-poc', 'down', '-v'],
} as const

/** @param params Confirmation, access closer, command runner and output.
 * @returns The exit status for the wipe command.
 */
export async function wipeBankPoc(params: {
  confirm: () => Promise<string>
  closeAccesses: () => Promise<number>
  deleteBankData: () => Promise<'wiped' | 'vacuum-failed'>
  runCommand: (command: { command: string; args: readonly string[] }) => Promise<void>
  write: (message: string) => void
}): Promise<0 | 1> {
  const answer = await params.confirm().catch(() => undefined)
  if (answer !== BANK_ONLY_CONFIRMATION && answer !== FULL_CONFIRMATION) {
    params.write('Wipe cancelled.')
    return 0
  }

  const unclosed = await params.closeAccesses().catch(() => null)
  params.write(`Accesses not closed: ${unclosed ?? 'unknown'}.`)
  if (unclosed !== 0) {
    params.write(WIPE_WARNING)
  }
  if (answer === BANK_ONLY_CONFIRMATION) {
    if (unclosed !== 0) {
      params.write('Bank data deletion cancelled because bank access closure could not be confirmed. Check the database and retry.')
      return 1
    }
    try {
      const result = await params.deleteBankData()
      if (result === 'vacuum-failed') {
        params.write('Bank data was deleted and typed budget data was kept. Database compaction failed.')
        return 1
      }
      params.write('Bank data was deleted and typed budget data was kept.')
      return 0
    } catch {
      params.write('Could not delete bank data. Check the database and run the bank wipe again.')
      return 1
    }
  }
  try {
    await params.runCommand(REMOVE_POC_VOLUME)
    params.write('The budget-poc database volume was deleted.')
    return 0
  } catch {
    params.write('Could not delete the budget-poc database volume. Check Docker and run the wipe again.')
    return 1
  }
}
