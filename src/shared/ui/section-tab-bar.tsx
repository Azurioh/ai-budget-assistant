import type { ReactNode } from 'react'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { Calendar03Icon, Invoice01Icon, MoneyReceive01Icon, Wallet01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'

const MONTH = '/'
const INCOMES = '/revenus'
const CHARGES = '/charges'
const ACCOUNTS = '/comptes'
const SECTIONS = [
  { value: MONTH, label: 'Mois', icon: <HugeiconsIcon icon={Calendar03Icon} /> },
  { value: INCOMES, label: 'Revenus', icon: <HugeiconsIcon icon={MoneyReceive01Icon} /> },
  { value: CHARGES, label: 'Charges', icon: <HugeiconsIcon icon={Invoice01Icon} /> },
  { value: ACCOUNTS, label: 'Comptes', icon: <HugeiconsIcon icon={Wallet01Icon} /> },
] as const

type Section = (typeof SECTIONS)[number]['value']

/** @param props Route content and the tab presentation.
 * @returns The tab bar with selection and navigation driven by the current URL.
 */
export function SectionTabBar({ children, render }: {
  children: ReactNode
  render: (params: { items: typeof SECTIONS; value: Section; navigateTo: (to: Section) => void; children: ReactNode }) => ReactNode
}) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const navigate = useNavigate()
  const section = SECTIONS.find(({ value }) => value === pathname) ?? SECTIONS[0]
  return render({
    items: SECTIONS,
    value: section.value,
    navigateTo: (to) => { void navigate({ to }) },
    children,
  })
}
