import type { ReactNode } from 'react'

/** @param props A field's label, control and optional validation message.
 * @returns A labelled field that keeps its feedback next to its control.
 */
export function DialogField({ label, children }: { label: string; children: ReactNode }) {
  return <label className="dialog-field"><span>{label}</span>{children}</label>
}
