/** Supplies wall-clock dates and a monotonic time source for elapsed time. */
export interface DateProvider {
  /** @returns The current wall-clock time. */
  now(): Date
  /** @returns A monotonic timestamp in milliseconds. */
  monotonicMs(): number
}
