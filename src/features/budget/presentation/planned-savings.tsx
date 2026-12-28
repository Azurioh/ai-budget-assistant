import type { BudgetVersion } from '@/features/budget/application/budget-version'
import { useId, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { dailyNote, euros, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import { editableEuros, typedEuros } from '@/features/budget/presentation/typed-euros'
import type { useChargeActions } from '@/features/budget/presentation/use-charge-actions'
import { DialogField } from '@/shared/ui/dialog-field'

const VERT_TINT = '#2e8a70'
const CENTS_PER_EURO = 100
const SLIDER_MAX = 500
const SLIDER_STEP = 10
const RANGE_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])
type Gesture = { pointerId: number } | { key: string }

/** @param props Current totals and the settings write action.
 * @returns Planned savings with a release-to-save slider and an exact amount field.
 */
export function PlannedSavings({ calculation, version, model }: {
  version: BudgetVersion
  calculation: BudgetDisplay['calculation']
  model: Pick<ReturnType<typeof useChargeActions>, 'pending' | 'saveSettings'>
}) {
  const { plannedSavingsCents, movedSavingsCents, savingsCents, remainingCents, daysLeft } = calculation
  const [draft, setDraft] = useState<number | null>(null)
  const [exact, setExact] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)
  const latest = useRef<number | null>(null)
  const gesture = useRef<(Gesture & { version: BudgetVersion }) | null>(null)
  const exactVersion = useRef<BudgetVersion | null>(null)
  const errorId = useId()

  async function saveSlider({ cents, expected }: { cents: number; expected: BudgetVersion }) {
    if (cents !== plannedSavingsCents) {
      const ok = await model.saveSettings({ values: { plannedSavingsCents: cents }, message: 'Épargne prévue enregistrée', expected })
      if (ok) {
        exactVersion.current = null
        setExact(null)
        setInvalid(false)
      }
    }
    setDraft(null)
  }

  function updateSlider(value: number) {
    const cents = Math.round(value * CENTS_PER_EURO)
    latest.current = cents
    setDraft(cents)
    if (!gesture.current) {
      latest.current = null
      void saveSlider({ cents, expected: version })
    }
  }

  function finishGesture(save: boolean) {
    const expected = gesture.current?.version ?? version
    gesture.current = null
    const cents = latest.current
    latest.current = null
    if (save && cents !== null) {
      void saveSlider({ cents, expected })
    } else {
      setDraft(null)
    }
  }

  function beginPointer(event: PointerEvent<HTMLDivElement>) {
    if (model.pending) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (event.button === 0 && !gesture.current && event.target instanceof Element
      && event.target.closest('[data-slot="slider-track"]')) {
      gesture.current = { pointerId: event.pointerId, version }
    }
  }

  function finishPointer(event: PointerEvent<HTMLDivElement>) {
    const active = gesture.current
    if (active && 'pointerId' in active && active.pointerId === event.pointerId) {
      finishGesture(event.type === 'pointerup')
    }
  }

  function beginKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!RANGE_KEYS.has(event.key)) {
      return
    }
    if (model.pending) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (!gesture.current) {
      gesture.current = { key: event.key, version }
    }
  }

  function finishKey(event: KeyboardEvent<HTMLDivElement>) {
    const active = gesture.current
    if (active && 'key' in active && active.key === event.key) {
      finishGesture(true)
    }
  }

  async function saveExact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = typedEuros.safeParse(exact ?? editableEuros(plannedSavingsCents))
    setInvalid(!result.success)
    if (!result.success) {
      return
    }
    if (result.data === plannedSavingsCents) {
      exactVersion.current = null
      setExact(null)
      return
    }
    const ok = await model.saveSettings({ values: { plannedSavingsCents: result.data }, message: 'Épargne prévue enregistrée', expected: exactVersion.current ?? version })
    exactVersion.current = null
    if (ok) {
      setExact(null)
    }
  }

  return (
    <section className="budget-block">
      <h2>Épargne prévue<span className="amount-number">{euros(draft ?? plannedSavingsCents)}</span></h2>
      <div className="charges-panel">
        <div className="charges-slider" onPointerDownCapture={beginPointer} onPointerUp={finishPointer}
          onPointerCancel={finishPointer} onLostPointerCapture={finishPointer} onKeyDownCapture={beginKey} onKeyUp={finishKey}
          onBlur={() => { if (gesture.current && 'key' in gesture.current) { finishGesture(true) } }}>
          <RangeSlider label="Par mois, en euros" color={VERT_TINT} min={0} max={SLIDER_MAX} step={SLIDER_STEP} size="lg"
            value={Math.min((draft ?? plannedSavingsCents) / CENTS_PER_EURO, SLIDER_MAX)} onChange={updateSlider} />
        </div>
        <form method="post" className="savings-exact" noValidate onSubmit={(event) => { void saveExact(event) }}>
          <DialogField label="Montant exact en euros">
            <input inputMode="decimal" required disabled={model.pending}
              value={exact ?? editableEuros(plannedSavingsCents)} aria-invalid={invalid || undefined}
              aria-describedby={invalid ? errorId : undefined}
              onChange={(event) => {
                exactVersion.current ??= version
                setExact(event.currentTarget.value)
                setInvalid(false)
              }} />
          </DialogField>
          <GlassButton type="submit" className="budget-action" disabled={model.pending}>Enregistrer</GlassButton>
          {invalid && <p className="income-error" id={errorId} role="alert">Saisis un montant à partir de 0 €, avec deux décimales au maximum.</p>}
        </form>
        {movedSavingsCents > plannedSavingsCents && <dl>
          <div><dt>Épargne prévue</dt><dd>{euros(plannedSavingsCents)}</dd></div>
          <div><dt>Déjà versée et déduite</dt><dd>{euros(savingsCents)}</dd></div>
        </dl>}
        <div>
          <p>Il te reste <b className="amount-number">{euros(remainingCents)}</b> à dépenser.</p>
          {(remainingCents <= 0 || daysLeft === 1) && <p className="budget-subtle">{dailyNote(calculation)}</p>}
        </div>
      </div>
    </section>
  )
}
