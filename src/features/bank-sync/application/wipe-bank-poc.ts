const CONFIRMATION = 'WIPE'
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
  runCommand: (command: { command: string; args: readonly string[] }) => Promise<void>
  write: (message: string) => void
}): Promise<0 | 1> {
  const answer = await params.confirm().catch(() => undefined)
  if (answer !== CONFIRMATION) {
    params.write('Wipe cancelled.')
    return 0
  }

  const unclosed = await params.closeAccesses().catch(() => null)
  params.write(`Accesses not closed: ${unclosed ?? 'unknown'}.`)
  if (unclosed !== 0) {
    params.write(WIPE_WARNING)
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
