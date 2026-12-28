import type { ReactNode, MouseEventHandler } from 'react'

/** @param props Text, amount and optional whole-row action.
 * @returns A plain amount list item.
 */
export function AmountRow({ name, note, value, onClick, wideNote }: {
  name: ReactNode
  note?: ReactNode
  value: string
  wideNote?: boolean
  onClick?: MouseEventHandler<HTMLButtonElement>
}) {
  const content = <><span className="amount-who"><b>{name}</b>{note && <small>{note}</small>}</span><span className="amount-number">{value}</span></>
  const className = wideNote ? 'amount-row amount-row-with-wide-note' : 'amount-row'
  return (
    <li>{onClick
      ? <button type="button" className={className} onClick={onClick}>{content}</button>
      : <div className={className}>{content}</div>}</li>
  )
}
