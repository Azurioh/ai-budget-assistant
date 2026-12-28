import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { GlassCard } from '@/components/liquid-glass/glass-card'
import { dayOf, daysInMonth, shiftDay } from '@/features/budget/domain/budget-calendar'
import { dailyNote, dayLabel, euros, type BudgetDisplay } from '@/features/budget/presentation/budget-display'

const WIDTH = 390
const HEIGHT = 340
const TOP = 34
const FLOOR = 300
const FIRST_DAY = 1

/** @param props The monthly snapshot and the add-income action.
 * @returns The spending pace chart with equivalent text and keyboard controls.
 */
export function MonthChart({ budget, addIncome }: { budget: BudgetDisplay; addIncome: ReactNode }) {
  const today = dayOf(budget.today)
  const { calculation, settings } = budget
  const [picked, setPicked] = useState<number | null>(null)
  const hasEntries = budget.operations.length > 0 || budget.incomes.length > 0 || budget.charges.length > 0
  if (!hasEntries) {
    return (
      <section className="month-chart month-chart-empty">
        <h1>Le rythme du mois</h1>
        <p>Ton mois est vide. Ajoute un revenu pour commencer.</p>
        <div className="month-under-actions">{addIncome}</div>
      </section>
    )
  }
  const curve = calculation.curve ?? actualPoints(budget)
  const lastDay = curve.length - 1
  const day = Math.min(picked ?? today, today)
  const point = curve[day]
  const current = curve[today]
  const balance = point.balanceCents ?? calculation.remainingCents
  const ideal = current.evenPaceCents
  const ahead = ideal === null ? null : calculation.remainingCents - ideal
  const values = curve.flatMap(({ balanceCents }) => balanceCents === null ? [] : [balanceCents])
  const low = Math.min(0, ...values)
  const high = Math.max(0, ...values)
  const range = high - low || 1
  const x = (n: number) => n / lastDay * WIDTH
  const y = (cents: number) => FLOOR - (cents - low) / range * (FLOOR - TOP)
  const baseline = y(0)
  const path = curve.slice(FIRST_DAY, today + 1).reduce((line, dayPoint) =>
    `${line} H${x(dayPoint.day)} V${y(dayPoint.balanceCents ?? calculation.remainingCents)}`, `M0 ${y(calculation.startCents)}`)
  const lead = ahead === null ? null
    : ahead >= 0 ? `Tu as ${euros(ahead)} d’avance` : `Tu as ${euros(-ahead)} de retard`
  const inspectedPace = point.evenPaceCents === null ? null : euros(point.evenPaceCents)

  function pick(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    setPicked(Math.min(today, Math.max(FIRST_DAY, Math.round((event.clientX - rect.left) / rect.width * lastDay))))
  }

  function browse(event: KeyboardEvent<HTMLDivElement>) {
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        setPicked(Math.max(FIRST_DAY, day - 1))
        break
      case 'ArrowRight':
      case 'ArrowUp':
        setPicked(Math.min(today, day + 1))
        break
      case 'Home':
        setPicked(FIRST_DAY)
        break
      case 'End':
        setPicked(today)
        break
      default:
        return
    }
    event.preventDefault()
  }

  return (
    <section className="month-chart">
      <h1>{calculation.remainingCents < 0 ? 'Le budget du mois est dépassé' : (lead ?? 'Le rythme du mois')}</h1>
      <p>{lead === null ? 'Ajoute un revenu sûr pour définir un rythme régulier.'
        : calculation.remainingCents < 0 ? lead : 'par rapport à un mois dépensé à rythme régulier.'}</p>
      <GlassCard className="chart-amount" live={false} role="group" aria-label="Reste à dépenser">
        <span>{day === today ? 'Reste à dépenser' : `Il restait le ${dayLabel(shiftDay({ date: settings.month, days: day - 1 }))}`}</span>
        <strong className="amount-number">{euros(balance)}</strong>
        <small>{day === today ? dailyNote(calculation) : inspectedPace && `Rythme régulier : ${inspectedPace}`}</small>
      </GlassCard>
      {ideal === null && <div className="month-under-actions">{addIncome}</div>}
      <div className="chart-plot" role="slider" tabIndex={0} aria-label="Jour du mois, rythme des dépenses"
        aria-valuemin={FIRST_DAY} aria-valuemax={today} aria-valuenow={day}
        aria-valuetext={`${dayLabel(shiftDay({ date: settings.month, days: day - 1 }))} : il reste ${euros(balance)}${inspectedPace === null ? '' : `, rythme régulier ${inspectedPace}`}`}
        onKeyDown={browse} onBlur={() => { setPicked(null) }}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true"
          onPointerDown={pick} onPointerMove={pick} onPointerLeave={() => { setPicked(null) }}>
          <path d={`${path} V${baseline} H0 Z`} fill="var(--chart-area)" />
          {ideal !== null && <path d={`M0 ${y(calculation.startCents)} L${WIDTH} ${baseline}`} stroke="var(--chart-pace)" strokeWidth="2" strokeDasharray="5 5" fill="none" vectorEffect="non-scaling-stroke" />}
          <path className="chart-zero-line" d={`M0 ${baseline} H${WIDTH}`} stroke="var(--soft)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <path d={path} stroke="var(--chart-line)" strokeWidth="3" fill="none" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          <path className="chart-today-line" d={`M${Math.min(x(today), WIDTH - 1)} ${TOP} V${FLOOR}`} stroke="var(--ink)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          {day !== today && <path d={`M${x(day)} ${TOP} V${FLOOR}`} stroke="var(--soft)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
        </svg>
        <span aria-hidden className="chart-dot" style={{ left: `${day / lastDay * 100}%`, top: `${y(balance) / HEIGHT * 100}%` }} />
        <span aria-hidden className="chart-tick">1er</span>
        <span aria-hidden className="chart-tick chart-today" style={{ left: `clamp(89px, ${today / lastDay * 100}%, 100% - 89px)` }}>Aujourd’hui</span>
        <span aria-hidden className="chart-tick chart-end">{lastDay}</span>
        {ideal !== null && <span aria-hidden className="chart-pace">Rythme régulier</span>}
      </div>
      {ideal !== null && <div className="month-under-actions">{addIncome}</div>}
      <p className="sr-only">Budget au départ {euros(calculation.startCents)}. Aujourd’hui {euros(calculation.remainingCents)}.
        {ideal !== null && <> Rythme régulier aujourd’hui {euros(ideal)}. {lead}.</>}</p>
    </section>
  )
}

// The monthly snapshot already contains only this month's treated operations.
// With no ideal pace, project those debits and refunds onto the chart's day axis.
function actualPoints({ operations, today, calculation, settings }: BudgetDisplay) {
  const netByDay = new Map<number, number>()
  const todayDay = dayOf(today)
  for (const operation of operations) {
    if (operation.currency !== 'EUR') {
      continue
    }
    const { treatment, amountCents } = operation
    const day = Math.min(todayDay, dayOf(operation.effectiveOn))
    if (treatment === 'spending' || treatment === 'awaiting-answer') {
      netByDay.set(day, (netByDay.get(day) ?? 0) + amountCents)
    } else if (treatment === 'refund') {
      netByDay.set(day, (netByDay.get(day) ?? 0) - amountCents)
    }
  }
  let balance = calculation.startCents
  return Array.from({ length: daysInMonth(settings.month) + 1 }, (_, day) => {
    balance -= netByDay.get(day) ?? 0
    return { day, balanceCents: day > todayDay ? null : balance, evenPaceCents: null }
  })
}
