import type { ReactNode, MouseEventHandler } from 'react'

/** @param props Text, amount and optional whole-row action.
 * @returns A plain amount list item.
 */
export function AmountRow({ name, note, value, onClick }: {
  name: ReactNode
  note?: ReactNode
  value: string
  onClick?: MouseEventHandler<HTMLButtonElement>
}) {
  const content = <><span className="amount-who"><b>{name}</b>{note && <small>{note}</small>}</span><span className="amount-number">{value}</span></>
  return (
    <li>{onClick
      ? <button type="button" className="amount-row" onClick={onClick}>{content}</button>
      : <div className="amount-row">{content}</div>}</li>
  )
}
