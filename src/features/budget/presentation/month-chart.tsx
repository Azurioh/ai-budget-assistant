import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { GlassCard } from '@/components/liquid-glass/glass-card'
import { dayOf, shiftDay } from '@/features/budget/domain/budget-calendar'
import { dailyNote, dayLabel, euros, type BudgetDisplay } from '@/features/budget/presentation/budget-display'

const WIDTH = 390
const HEIGHT = 340
const TOP = 34
const FLOOR = 300
const FIRST_DAY = 1

/** @param props The server curve and the month it describes.
 * @returns The spending pace chart with equivalent text and keyboard controls.
 */
export function MonthChart({ budget }: { budget: BudgetDisplay }) {
  const today = dayOf(budget.today)
  const { calculation, settings } = budget
  const [picked, setPicked] = useState<number | null>(null)
  const curve = calculation.curve
  if (curve === null) {
    return (
      <section className="month-chart month-chart-empty">
        <h1>{calculation.startCents < 0 ? 'Le budget du mois est dépassé' : 'Le budget du mois est à zéro'}</h1>
        <p>{calculation.startCents === 0 ? 'Ajoute un revenu sûr pour voir le rythme du mois.' : dailyNote(calculation)}</p>
        <GlassCard className="chart-amount" live={false}>
          <span>Reste à dépenser</span><strong className="amount-number">{euros(calculation.remainingCents)}</strong>
          <small>{dailyNote(calculation)}</small>
        </GlassCard>
      </section>
    )
  }
  const lastDay = curve.length - 1
  const day = Math.min(picked ?? today, today)
  const point = curve[day]
  const current = curve[today]
  const balance = point.balanceCents ?? calculation.remainingCents
  const ahead = calculation.remainingCents - current.evenPaceCents
  const values = curve.flatMap(({ balanceCents }) => balanceCents === null ? [] : [balanceCents])
  const low = Math.min(0, ...values)
  const high = Math.max(calculation.startCents, ...values)
  const x = (n: number) => n / lastDay * WIDTH
  const y = (cents: number) => FLOOR - (cents - low) / (high - low) * (FLOOR - TOP)
  const baseline = y(0)
  const path = curve.slice(FIRST_DAY, today + 1).reduce((line, dayPoint) =>
    `${line} H${x(dayPoint.day)} V${y(dayPoint.balanceCents ?? calculation.remainingCents)}`, `M0 ${y(calculation.startCents)}`)
  const lead = ahead >= 0 ? `Tu as ${euros(ahead)} d’avance` : `Tu as ${euros(-ahead)} de retard`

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
      <h1>{calculation.remainingCents < 0 ? 'Le budget du mois est dépassé' : lead}</h1>
      <p>{calculation.remainingCents < 0 ? lead : 'par rapport à un mois dépensé à rythme régulier.'}</p>
      <div className="chart-plot" role="slider" tabIndex={0} aria-label="Jour du mois, rythme des dépenses"
        aria-valuemin={FIRST_DAY} aria-valuemax={today} aria-valuenow={day}
        aria-valuetext={`${dayLabel(shiftDay({ date: settings.month, days: day - 1 }))} : il reste ${euros(balance)}, rythme régulier ${euros(point.evenPaceCents)}`}
        onKeyDown={browse} onBlur={() => { setPicked(null) }}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true"
          onPointerDown={pick} onPointerMove={pick} onPointerLeave={() => { setPicked(null) }}>
          <path d={`${path} V${baseline} H0 Z`} fill="var(--chart-area)" />
          <path d={`M0 ${y(calculation.startCents)} L${WIDTH} ${baseline}`} stroke="var(--chart-pace)" strokeWidth="2" strokeDasharray="5 5" fill="none" vectorEffect="non-scaling-stroke" />
          <path d={path} stroke="var(--chart-line)" strokeWidth="3" fill="none" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          <path d={`M0 ${baseline} H${WIDTH}`} stroke="var(--line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <path d={`M${x(day)} ${TOP} V${FLOOR}`} stroke="var(--ink)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
        <span aria-hidden className="chart-dot" style={{ left: `${day / lastDay * 100}%`, top: `${y(balance) / HEIGHT * 100}%` }} />
        <span aria-hidden className="chart-tick">1er</span>
        {today < lastDay && <span aria-hidden className="chart-tick chart-today" style={{ left: `clamp(89px, ${today / lastDay * 100}%, 100% - 89px)` }}>Aujourd’hui</span>}
        <span aria-hidden className="chart-tick chart-end">{lastDay}</span>
        <span aria-hidden className="chart-pace">Rythme régulier</span>
      </div>
      <p className="sr-only">Budget au départ {euros(calculation.startCents)}. Aujourd’hui {euros(calculation.remainingCents)}.
        Rythme régulier aujourd’hui {euros(current.evenPaceCents)}. {lead}.</p>
      <GlassCard className="chart-amount" live={false} role="group" aria-label="Reste à dépenser">
        <span>{day === today ? 'Reste à dépenser' : `Il restait le ${dayLabel(shiftDay({ date: settings.month, days: day - 1 }))}`}</span>
        <strong className="amount-number">{euros(balance)}</strong>
        <small>{day === today ? dailyNote(calculation) : `Rythme régulier : ${euros(point.evenPaceCents)}`}</small>
      </GlassCard>
    </section>
  )
}
