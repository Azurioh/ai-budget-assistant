import { useLaptopLayout } from '@/shared/ui/use-laptop-layout'
import { PageAmount } from '@/shared/ui/page-amount'
import { AddIncomeButton } from '@/features/budget/presentation/add-income-button'
import { BudgetNotices, BudgetReadNotice, BudgetTasks } from '@/features/budget/presentation/budget-notices'
import { useParisDayRefresh } from '@/features/budget/presentation/use-paris-day-refresh'
import { useState, type MouseEvent } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { IncomeDialog } from '@/features/budget/presentation/income-dialog'
import { IncomePage } from '@/features/budget/presentation/income-page'
import { dailyNote, dayLabel, euros, monthLabel, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import { MonthReleve } from '@/features/budget/presentation/month-releve'
import { MonthRythme } from '@/features/budget/presentation/month-rythme'
import { saveBudget } from '@/features/budget/presentation/server/budget.functions'
import { saveMonthView, type MonthView } from '@/features/budget/presentation/server/month-view.functions'
import { useIncomeActions } from '@/features/budget/presentation/use-income-actions'

const VIEW_OPTIONS = [
  { value: 'releve', label: 'Relevé' },
  { value: 'rythme', label: 'Rythme' },
] as const

type BudgetScreenProps = {
  budget: BudgetDisplay
  refresh: () => Promise<void>
  unavailable?: boolean
  write?: typeof saveBudget
} & ({ page: 'month'; initialView: MonthView } | { page: 'income' })

/** @param props Current server snapshot, write action and view choice.
 * @returns A budget screen and its shared income dialog and feedback.
 */
export function BudgetScreen(props: BudgetScreenProps) {
  const { budget, refresh, unavailable = false, write = saveBudget } = props
  useParisDayRefresh({ nextDay: budget.nextDay, refresh })
  const model = useIncomeActions({ budget, refresh, unavailable, write })
  const readNotice = unavailable ? <BudgetReadNotice refresh={refresh} /> : null
  const { editing, notice, pending, error, open, screen, change, undo } = model
  const initialView = props.page === 'month' ? props.initialView : 'releve'
  const [view, setView] = useState<MonthView>(initialView)
  const [loadedView, setLoadedView] = useState(initialView)
  if (loadedView !== initialView) {
    setLoadedView(initialView)
    setView(initialView)
  }
  const [savingView, setSavingView] = useState(false)
  const [viewError, setViewError] = useState(false)

  async function switchView(next: MonthView) {
    if (savingView || view === next) {
      return
    }
    setViewError(false)
    setSavingView(true)
    try {
      if (await saveMonthView({ data: next })) {
        setView(next)
      } else {
        setViewError(true)
      }
    } catch {
      setViewError(true)
    } finally {
      setSavingView(false)
    }
  }

  function add(event: MouseEvent<HTMLElement>) {
    open({ event, income: 'new' })
  }

  function report(id: string) {
    void change({ command: { action: 'report-income', id }, message: 'Revenu reporté à aujourd’hui' })
  }

  const laptop = useLaptopLayout()
  const tasks = <BudgetTasks budget={budget} />
  const overview = (
    <PageAmount title="Reste à dépenser" amount={euros(budget.calculation.remainingCents)} actions={<>
      <AddIncomeButton onClick={add} />
      <div className="month-bar">
        <span>{monthLabel(budget.settings.month)} · {dayLabel(budget.today)}</span>
        <GlassTabs aria-label="Vue du mois" className="budget-switch" size="lg" options={VIEW_OPTIONS} value={view}
          onValueChange={(next) => { void switchView(next) }} />
      </div>
    </>}>
      <p>{dailyNote(budget.calculation)}</p>
      <BudgetNotices budget={budget} />
    </PageAmount>
  )

  return (
    <main className="budget-screen" ref={screen} tabIndex={-1}>
      {!editing && readNotice}
      {(notice || (!editing && error) || viewError) && (
        <div className="budget-feedback">
          {notice && <div className="budget-feedback-row">
            <p role="status">{notice.text}</p>
            {notice.undo && <GlassButton type="button" className="budget-action" onClick={undo} disabled={pending || unavailable}>Annuler</GlassButton>}
          </div>}
          {!editing && error && <p className="income-error" role="alert">{error}</p>}
          {viewError && <p role="alert">Impossible de mémoriser cette vue. Réessaie.</p>}
        </div>
      )}
      {props.page === 'income'
        ? <IncomePage budget={budget} add={add} open={open} report={report} pending={pending || unavailable} />
        : <div className="budget-page">
          {overview}
          {!laptop && tasks}
          {view === 'releve'
            ? <MonthReleve budget={budget} tasks={laptop ? tasks : null} open={open} />
            : <MonthRythme laptop={laptop === true} budget={budget} tasks={laptop ? tasks : null} open={open} />}
        </div>}
      {editing && <IncomeDialog
        key={editing === 'new' ? editing : editing.id}
        budget={budget}
        income={typeof editing === 'object' ? editing : null}
        model={model} readNotice={readNotice}
      />}
    </main>
  )
}
