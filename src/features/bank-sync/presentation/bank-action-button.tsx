import type { ComponentProps } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'

type BankActionButtonProps = Pick<ComponentProps<typeof GlassButton>, 'type' | 'disabled' | 'onClick' | 'children'>
  & { primary?: boolean }

/** @param props The native action and its label, with an optional primary treatment.
 * @returns A glass button with a readable native fallback.
 */
export function BankActionButton({ primary, children, ...props }: BankActionButtonProps) {
  return (
    <GlassButton
      {...props}
      className={primary ? 'bank-action primary' : 'bank-action'}
      material={primary ? 'tinted' : 'clear'}
      size="lg"
      pull={false}
      tempo="quick"
    >
      <span>{children}</span>
    </GlassButton>
  )
}
