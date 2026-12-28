import type { MouseEventHandler } from 'react'
import { PlusSignIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { GlassButton } from '@/components/liquid-glass/glass-button'

/** @param props The handler that opens the income form.
 * @returns The primary income action.
 */
export function AddIncomeButton({ onClick }: { onClick: MouseEventHandler<HTMLElement> }) {
  return <GlassButton type="button" size="lg" material="tinted" className="budget-primary" iconPosition="start"
    icon={<HugeiconsIcon icon={PlusSignIcon} />} onClick={onClick}>Ajouter un revenu</GlassButton>
}
