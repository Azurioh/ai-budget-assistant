import type { ComponentProps } from 'react'
import { Outlet } from '@tanstack/react-router'
import { GlassTabBar, GlassTabBarPanel } from '@/components/liquid-glass/glass-tab-bar'
import { SectionTabBar } from '@/shared/ui/section-tab-bar'

/** @returns The application's route content and liquid-glass navigation. */
export function BudgetNavigation() {
  return (
    <SectionTabBar render={renderTabs}>
      <Outlet />
    </SectionTabBar>
  )
}

const renderTabs: ComponentProps<typeof SectionTabBar>['render'] = ({ items, value, navigateTo, children }) => (
  <GlassTabBar items={items} value={value} aria-label="Rubriques" className="section-tab-bar" onValueChange={navigateTo}>
    <GlassTabBarPanel value={value}>{children}</GlassTabBarPanel>
  </GlassTabBar>
)
