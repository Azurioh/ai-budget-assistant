/** @returns A random identifier for a browser request. */
export function newBrowserRequestId(): string {
  return globalThis.crypto.randomUUID()
}
