import { ArrowRight01Icon } from '@hugeicons/core-free-icons'
import { Link, type LinkOptions } from '@tanstack/react-router'
import { HugeiconsIcon } from '@hugeicons/react'
import type { ReactNode, MouseEventHandler } from 'react'

/** @param props Text, amount and optional whole-row action.
 * @returns A plain amount list item.
 */
export function AmountRow({ name, note, value, onClick, link, actionLabel }: {
  name: ReactNode
  note?: ReactNode
  value: string
  link?: LinkOptions
  actionLabel?: string
  onClick?: MouseEventHandler<HTMLButtonElement>
}) {
  const content = <><span className="amount-who"><b>{name}</b>{note && <small>{note}</small>}</span><span className="amount-number">{value}</span></>
  if (link) {
    return <li><Link {...link} className="amount-row">{content}</Link></li>
  }
  return (
    <li>{onClick
      ? <button type="button" className="amount-row" onClick={onClick} aria-label={actionLabel}>{content}
        {actionLabel && <HugeiconsIcon icon={ArrowRight01Icon} size={20} aria-hidden="true" />}
      </button>
      : <div className="amount-row">{content}</div>}</li>
  )
}
