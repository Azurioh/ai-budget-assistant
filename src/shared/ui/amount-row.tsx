import { ArrowRight01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import type { ReactNode, MouseEventHandler } from 'react'

/** @param props Text, amount and optional whole-row action.
 * @returns A plain amount list item.
 */
export function AmountRow({ name, note, value, onClick, wideNote, actionLabel }: {
  name: ReactNode
  note?: ReactNode
  value: string
  wideNote?: boolean
  actionLabel?: string
  onClick?: MouseEventHandler<HTMLButtonElement>
}) {
  const content = <><span className="amount-who"><b>{name}</b>{note && <small>{note}</small>}</span><span className="amount-number">{value}</span></>
  const className = wideNote ? 'amount-row amount-row-with-wide-note' : 'amount-row'
  return (
    <li>{onClick
      ? <button type="button" className={className} onClick={onClick} aria-label={actionLabel}>{content}
        {actionLabel && <HugeiconsIcon icon={ArrowRight01Icon} size={20} aria-hidden="true" />}
      </button>
      : <div className={className}>{content}</div>}</li>
  )
}
