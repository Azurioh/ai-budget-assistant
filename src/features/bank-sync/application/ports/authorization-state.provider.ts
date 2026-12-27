/** Generates and digests a one-time state for the bank redirect. */
export interface AuthorizationStateProvider {
  /** @returns The random state to send to the bank. */
  generate(): string
  /** @param state The opaque state received from or sent to the bank.
   * @returns The digest used by the repository. */
  digest(state: string): string
}
