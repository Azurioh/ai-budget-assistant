import type { ReactNode } from 'react'

/** @param props The page title, primary amount, supporting content and actions.
 * @returns The same amount and heading hierarchy on each page.
 */
export function PageAmount({ title, amount, actions, children }: { title: string; amount?: string; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-amount">
      <div className="page-amount-copy">
        <h1>{title}</h1>
        {amount !== undefined && <strong className="amount-number">{amount}</strong>}
        {children}
      </div>
      {actions && <div className="page-amount-actions">{actions}</div>}
    </header>
  )
}
