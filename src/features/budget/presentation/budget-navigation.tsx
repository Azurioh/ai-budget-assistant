import { useState, type ComponentProps } from 'react'
import { Link, Outlet, useLoaderData, useRouter } from '@tanstack/react-router'
import { GlassTabBar } from '@/components/liquid-glass/glass-tab-bar'
import { GlassCard } from '@/components/liquid-glass/glass-card'
import { saveTheme, type Theme } from '@/features/budget/presentation/server/theme.functions'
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
  <div className="app-shell">
    <GlassCard className="app-rail" live={false}>
      <p className="app-name">Assistant budget</p>
      <nav aria-label="Rubriques">
        {items.map((item) => (
          <Link key={item.value} to={item.value} aria-current={value === item.value ? 'page' : undefined}
            activeOptions={{ exact: true }}>
            <span aria-hidden="true">{item.icon}</span>{item.label}
          </Link>
        ))}
      </nav>
      <ThemeChoice />
    </GlassCard>
    <div className="app-content">
      <div className="app-phone-theme"><ThemeChoice /></div>
      {children}
    </div>
    <GlassTabBar items={items} value={value} aria-label="Rubriques" className="section-tab-bar" onValueChange={navigateTo} />
  </div>
)

function ThemeChoice() {
  const theme = useLoaderData({ from: '__root__' }) ?? 'light'
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  async function change(next: Theme) {
    setSaving(true)
    setFailed(false)
    try {
      await saveTheme({ data: next })
      await router.invalidate({ filter: ({ routeId }) => routeId === '__root__', sync: true })
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="app-theme">
      <div role="group" aria-label="Apparence">
        <button type="button" aria-pressed={theme === 'light'} disabled={saving} onClick={() => { void change('light') }}>Clair</button>
        <button type="button" aria-pressed={theme === 'dark'} disabled={saving} onClick={() => { void change('dark') }}>Sombre</button>
      </div>
      {failed && <p role="alert">Impossible d’enregistrer l’apparence. Réessaie.</p>}
    </div>
  )
}
