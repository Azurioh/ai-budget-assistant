import type { ComponentProps } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'

type BankActionButtonProps = Pick<ComponentProps<typeof GlassButton>, 'type' | 'disabled' | 'onClick' | 'children'>
  & { primary?: boolean; quiet?: boolean }

/** @param props The native action and its label, with optional emphasis.
 * @returns A glass button with a readable native fallback.
 */
export function BankActionButton({ primary, quiet, children, ...props }: BankActionButtonProps) {
  return (
    <GlassButton
      {...props}
      className={['bank-action', primary && 'primary', quiet && 'quiet'].filter(Boolean).join(' ')}
      material={primary ? 'tinted' : 'clear'}
      size="lg"
      pull={false}
      tempo="quick"
    >
      <span>{children}</span>
    </GlassButton>
  )
}
