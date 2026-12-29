import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { dayOf, shiftDay } from '@/features/budget/domain/budget-calendar'
import { dayLabel, euros, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import { chartEuros, chartGeometry, monotonePath } from '@/features/budget/presentation/month-chart-geometry'
import { dateFromIso } from '@/shared/providers/real-date.provider'

const FIRST_DAY = 1
const FIRST_DAY_LABEL = '1er'
const DESKTOP_PLOT_WIDTH = 500
const TIP_GAP = 13
const MARKER_GAP = 8
const LABEL_BASELINE = 4
const MARKER_RADIUS = 6
const PLOT_LABEL_SPACE = 89
const PLOT_SPACE_BELOW_TIP = 144
const MONTH_FORMAT = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', month: 'short' })

/** @param props The monthly snapshot.
 * @returns The spending pace chart with equivalent text and keyboard controls.
 */
export function MonthChart({ budget }: { budget: BudgetDisplay }) {
  const hasEntries = budget.operations.length > 0 || budget.incomes.length > 0 || budget.charges.length > 0
  return (
    <section className="panel panel-main month-chart">
      {hasEntries ? <ChartContents budget={budget} /> : <>
        <h2>Le rythme du mois</h2>
        <p>Ton mois est vide. Ajoute un revenu pour commencer.</p>
      </>}
    </section>
  )
}

function ChartContents({ budget }: { budget: BudgetDisplay }) {
  const { calculation, settings } = budget
  const { curve, startCents, remainingCents, spendingCents, sureCents } = calculation
  const today = dayOf(budget.today)
  const [picked, setPicked] = useState<number | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [tipHeight, setTipHeight] = useState(0)
  const plotRef = useRef<HTMLDivElement>(null)
  const tipsRef = useRef<HTMLDivElement>(null)
  const tipVisible = picked !== null

  useEffect(() => {
    const plot = plotRef.current
    if (!plot) {
      return
    }
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize({ width, height })
    })
    observer.observe(plot)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const tips = tipsRef.current
    if (!tips) {
      return
    }
    // Hidden bubbles share the visible bubble's layout so selecting a day never changes the scale.
    const bubbles = Array.from(tips.children)
    const measure = () => {
      const tallest = Math.max(...bubbles.map((bubble) => bubble.getBoundingClientRect().height))
      setTipHeight(Math.ceil(tallest))
    }
    measure()
    const observer = new ResizeObserver(measure)
    for (const bubble of bubbles) {
      observer.observe(bubble)
    }
    return () => observer.disconnect()
  }, [today])

  const showSpending = sureCents === 0
  const ideal = showSpending || remainingCents < 0 ? null : curve[today].evenPaceCents
  const current = displayedValue({ showSpending, startCents, balanceCents: remainingCents })
  const day = Math.min(picked ?? today, today)
  const verdict = paceVerdict({ showSpending, current, ideal, today })
  const seriesLabel = showSpending ? 'Total dépensé' : 'Ce qu’il te reste'
  const monthStart = dayLabel(settings.month)
  const refundSurplus = showSpending ? surplusText(spendingCents) : null
  const monthDays = curve.length - 1
  const elapsed = curve.slice(0, today + 1)
  const values = elapsed.map(({ balanceCents }) =>
    displayedValue({ showSpending, startCents, balanceCents: balanceCents ?? remainingCents }))
  const tips = elapsed.slice(FIRST_DAY).map((point, index) => {
    const tipDay = index + FIRST_DAY
    const date = dayLabel(shiftDay({ date: settings.month, days: index }))
    const amountText = showSpending ? `Déjà dépensé ${euros(values[tipDay])}` : `Il restait ${euros(values[tipDay])}`
    const spendingText = point.spendingCents < 0
      ? `Ce jour-là : ${euros(-point.spendingCents)} remboursés nets`
      : `Ce jour-là : ${euros(point.spendingCents)} dépensés`
    const netSpending = startCents - (point.balanceCents ?? remainingCents)
    return { tipDay, date, amountText, spendingText, netSpending }
  })
  const { date, amountText, spendingText, netSpending } = tips[day - FIRST_DAY]
  const pointPace = curve[day].evenPaceCents
  const paceText = ideal !== null && pointPace !== null ? `. Rythme régulier : ${euros(pointPace)}` : ''
  const daySurplus = showSpending ? surplusText(netSpending) : null
  const minimumTop = tipHeight + TIP_GAP
  const minimumHeight = minimumTop + PLOT_SPACE_BELOW_TIP
  const height = Math.max(size.height, minimumHeight)
  const geometry = chartGeometry({ width: size.width, height, monthDays, values, minimumTop })
  const { x, y, left, right, top, floor, axisGap, ticks, dateTicks } = geometry
  const month = MONTH_FORMAT.format(dateFromIso(settings.month))
  const path = monotonePath(values.map((cents, index) => ({ x: x(index), y: y(cents) })))
  const baseline = y(0)
  const wide = size.width >= DESKTOP_PLOT_WIDTH
  const todayX = x(today)
  const labelFitsLeft = todayX >= left + PLOT_LABEL_SPACE

  return (
    <>
      <h2>{showSpending ? 'Ce que tu as dépensé, jour après jour' : 'Ce qu’il te reste, jour après jour'}</h2>
      <div className="chart-lead">
        <div>
          <strong className="chart-current amount-number">{euros(current)}</strong>
          <small>{showSpending ? `dépensé depuis le ${monthStart}` : `aujourd’hui, sur ${chartEuros(startCents)} au départ`}</small>
        </div>
        <span className="chart-verdict">{verdict}</span>
      </div>
      {refundSurplus && <p className="budget-subtle">{refundSurplus}</p>}
      <div ref={plotRef} className="chart-plot" role="slider" tabIndex={0} aria-label="Jour du mois, rythme des dépenses"
        style={{ minBlockSize: minimumHeight }}
        aria-valuemin={FIRST_DAY} aria-valuemax={today} aria-valuenow={day}
        aria-valuetext={`${date} : ${amountText}. ${spendingText}${paceText}.${daySurplus ? ` ${daySurplus}` : ''}`}
        onKeyDown={(event) => {
          const next = dayForKey({ key: event.key, day, today })
          if (next !== null) {
            event.preventDefault()
            setPicked(next)
          }
        }}
        onBlur={() => { setPicked(null) }}
        onPointerDown={(event) => { setPicked(pickDay({ event, geometry, today })) }}
        onPointerMove={(event) => { setPicked(pickDay({ event, geometry, today })) }}
        onPointerLeave={(event) => {
          if (event.pointerType !== 'touch') {
            setPicked(null)
          }
        }}
        onPointerCancel={() => { setPicked(null) }}>
        {size.width > 0 && <svg aria-hidden="true">
          {ticks.map(({ cents, label }) => (
            <g key={cents} className="chart-euro-tick">
              <line className={cents === 0 ? 'chart-zero-line' : undefined}
                x1={left} x2={right} y1={y(cents)} y2={y(cents)} />
              <text x={left - axisGap} y={y(cents) + LABEL_BASELINE} textAnchor="end">{label}</text>
            </g>
          ))}
          {dateTicks.map((dateDay) => (
            <text key={dateDay} className="chart-date-tick" x={x(dateDay)} y={height - axisGap}
              textAnchor={dateDay === monthDays ? 'end' : 'middle'}>
              {dateDay === FIRST_DAY ? FIRST_DAY_LABEL : dateDay}{(wide || dateDay === monthDays) && ` ${month}`}
            </text>
          ))}
          <path d={`${path} L${todayX},${baseline} L${left},${baseline} Z`} fill="var(--chart-area)" />
          {ideal !== null && <line className="chart-pace-line" x1={left} y1={y(startCents)} x2={right} y2={baseline} />}
          <path className="chart-actual-line" d={path} />
          <line className="chart-today-line" x1={todayX} x2={todayX} y1={top} y2={floor} />
          {day !== today && <line className="chart-picked-line" x1={x(day)} x2={x(day)} y1={top} y2={floor} />}
          <circle className="chart-dot" cx={x(day)} cy={y(values[day])} r={MARKER_RADIUS} />
          {picked === null && <text className="chart-today-label" y={top - TIP_GAP}
            x={todayX + (labelFitsLeft ? -MARKER_GAP : MARKER_GAP)} textAnchor={labelFitsLeft ? 'end' : 'start'}>Aujourd’hui</text>}
        </svg>}
        <div ref={tipsRef} aria-hidden="true">
          {tips.map((tip) => {
            const tipX = x(tip.tipDay)
            const leftHalf = tipX <= size.width / 2
            const tipInset = wide ? (leftHalf ? tipX : size.width - tipX) + TIP_GAP : 0
            const position = leftHalf ? { left: tipInset } : { right: tipInset }
            return <div key={tip.tipDay} className={tipVisible && tip.tipDay === day ? 'chart-tip' : 'chart-tip-measuring'} style={position}>
              {tip.date}
              <strong>{tip.amountText}</strong>
              {tip.spendingText}
              {showSpending && tip.netSpending < 0 && <div>Excédent de remboursements : {euros(-tip.netSpending)}</div>}
            </div>
          })}
        </div>
      </div>
      <div className="chart-legend" aria-hidden="true">
        <span className="chart-series">{seriesLabel}</span>
        {ideal !== null && <span className="chart-pace">Si tu dépensais pareil chaque jour</span>}
        {showSpending && <span>Ajoute un revenu pour voir ce qu’il te reste.</span>}
      </div>
      <p className="sr-only">
        {showSpending ? `Total dépensé depuis le ${monthStart} : ${euros(current)}.`
          : `Budget au départ ${euros(startCents)}. Aujourd’hui ${euros(current)}.`}
        {ideal !== null && <> Rythme régulier aujourd’hui {euros(ideal)}. {verdict}.</>}
      </p>
    </>
  )
}

function surplusText(netSpendingCents: number) {
  return netSpendingCents < 0
    ? `Tu as reçu ${euros(-netSpendingCents)} de plus en remboursements que tu n’as dépensé.`
    : null
}

function displayedValue(params: { showSpending: boolean; startCents: number; balanceCents: number }) {
  const { showSpending, startCents, balanceCents } = params
  return showSpending ? Math.max(0, startCents - balanceCents) : balanceCents
}

function paceVerdict(params: { showSpending: boolean; current: number; ideal: number | null; today: number }) {
  const { showSpending, current, ideal, today } = params
  if (showSpending) {
    return `${chartEuros(current / today)} par jour en moyenne`
  }
  if (ideal === null) {
    return current < 0 ? 'Budget dépassé' : 'Aucun budget au départ'
  }
  const difference = current - ideal
  const direction = difference >= 0 ? 'd’avance' : 'de retard'
  return `${chartEuros(Math.abs(difference))} ${direction} sur un rythme régulier`
}

function dayForKey(params: { key: KeyboardEvent<HTMLDivElement>['key']; day: number; today: number }) {
  const { key, day, today } = params
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return Math.max(FIRST_DAY, day - 1)
    case 'ArrowRight':
    case 'ArrowUp':
      return Math.min(today, day + 1)
    case 'Home':
      return FIRST_DAY
    case 'End':
      return today
    default:
      return null
  }
}

function pickDay(params: { event: PointerEvent<HTMLDivElement>; geometry: ReturnType<typeof chartGeometry>; today: number }) {
  const { event, geometry, today } = params
  const offset = event.clientX - event.currentTarget.getBoundingClientRect().left
  return Math.min(today, Math.max(FIRST_DAY, geometry.dayAt(offset)))
}
