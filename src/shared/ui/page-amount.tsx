import type { ReactNode } from 'react'

/** @param props The page title, primary amount and its supporting content.
 * @returns The same amount and heading hierarchy on each page.
 */
export function PageAmount({ title, amount, children }: { title: string; amount?: string; children?: ReactNode }) {
  return (
    <header className="page-amount">
      <h1>{title}</h1>
      {amount !== undefined && <strong className="amount-number">{amount}</strong>}
      {children}
    </header>
  )
}
