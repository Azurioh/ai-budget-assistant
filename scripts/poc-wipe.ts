import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { runnerImport } from 'vite'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const WIPE_ENTRY = fileURLToPath(new URL('../src/features/bank-sync/application/wipe-bank-poc.ts', import.meta.url))
const CLOSE_ENTRY = fileURLToPath(new URL('../src/features/bank-sync/infrastructure/di/close-poc-accesses.server.ts', import.meta.url))
const RUNNER_OPTIONS = { resolve: { tsconfigPaths: true } }
const PROMPT = 'Type WIPE to close bank access and permanently delete the budget-poc database volume: '

async function confirm(): Promise<string> {
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  const closed = new AbortController()
  prompt.once('close', () => closed.abort())
  try {
    return await prompt.question(PROMPT, { signal: closed.signal })
  } finally {
    prompt.close()
  }
}

async function closeAccesses(): Promise<number> {
  process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)))
  const { module } = await runnerImport<typeof import('../src/features/bank-sync/infrastructure/di/close-poc-accesses.server')>(CLOSE_ENTRY, RUNNER_OPTIONS)
  return module.closePocAccesses()
}

async function runCommand(params: { command: string; args: readonly string[] }): Promise<void> {
  const child = spawn(params.command, params.args, {
    cwd: ROOT,
    // Compose requires a password to parse the file. The down command only needs the project and volume names.
    env: { ...process.env, POSTGRES_PASSWORD: 'unused-for-volume-removal' },
    stdio: 'ignore',
  })
  const [code] = await once(child, 'close')
  if (code !== 0) {
    throw new WipeCommandError()
  }
}

class WipeCommandError extends Error {
  constructor() {
    super('Docker could not delete the POC volume.')
  }
}

const { module } = await runnerImport<typeof import('../src/features/bank-sync/application/wipe-bank-poc')>(WIPE_ENTRY, RUNNER_OPTIONS)
process.exitCode = await module.wipeBankPoc({ confirm, closeAccesses, runCommand, write: console.log })
