import type { BudgetVersion } from '@/features/budget/application/budget-version'
import { useId, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { dailyNote, euros, monthLabel, type BudgetDisplay } from '@/features/budget/presentation/budget-display'
import { editableEuros, typedEuros } from '@/features/budget/presentation/typed-euros'
import type { useChargeActions } from '@/features/budget/presentation/use-charge-actions'
import { DialogField } from '@/shared/ui/dialog-field'

const VERT_TINT = '#2e8a70'
const CENTS_PER_EURO = 100
const SLIDER_MAX = 500
const SLIDER_STEP = 10
const RANGE_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])
type Gesture = { pointerId: number } | { key: string }
type ExactAmount = { text: string; version: BudgetVersion }
type Refusal = { cents: number; version: BudgetVersion; phase: 'refreshing' | 'review' }

/** @param props Current totals, the settings write action and responsive layout readiness.
 * @returns Planned savings with a release-to-save slider and an exact amount field.
 */
export function PlannedSavings({ calculation, version, model, layoutReady }: {
  layoutReady: boolean
  version: BudgetVersion
  calculation: BudgetDisplay['calculation']
  model: Pick<ReturnType<typeof useChargeActions>, 'pending' | 'unavailable' | 'saveSettings'>
}) {
  const { plannedSavingsCents, movedSavingsCents, savingsCents, remainingCents, daysLeft } = calculation
  const [draft, setDraft] = useState<number | null>(null)
  const [exact, setExact] = useState<ExactAmount | null>(null)
  const [invalid, setInvalid] = useState(false)
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef<number | null>(null)
  const gesture = useRef<(Gesture & { version: BudgetVersion }) | null>(null)
  const errorId = useId()
  const disabled = !layoutReady || model.pending || model.unavailable
  const blocked = disabled || refusal !== null

  // Resolve the submitted amount on the first usable refresh. Later reads cannot dismiss a review.
  if (refusal?.phase === 'refreshing' && !disabled
    && (version.month !== refusal.version.month || version.revision > refusal.version.revision)) {
    if (version.month === refusal.version.month && refusal.cents === plannedSavingsCents) {
      clearExact()
    } else {
      setRefusal({ ...refusal, phase: 'review' })
    }
  }

  function clearExact() {
    setExact(null)
    setInvalid(false)
    setRefusal(null)
    setError(null)
  }

  async function saveAmount({ cents, expected }: { cents: number; expected: BudgetVersion }) {
    if (cents === plannedSavingsCents && expected.month === version.month) {
      clearExact()
      return
    }
    const ok = await model.saveSettings({
      values: { plannedSavingsCents: cents },
      message: 'Épargne prévue enregistrée',
      expected,
      onStale: () => { setRefusal({ cents, version: expected, phase: 'refreshing' }) },
      onError: setError,
    })
    if (ok) {
      clearExact()
    }
  }

  async function saveSlider({ cents, expected }: { cents: number; expected: BudgetVersion }) {
    setExact({ text: editableEuros(cents), version: expected })
    setInvalid(false)
    await saveAmount({ cents, expected })
    setDraft(null)
  }

  function updateSlider(value: number) {
    if (blocked) {
      return
    }
    const cents = Math.round(value * CENTS_PER_EURO)
    latest.current = cents
    setDraft(cents)
    if (!gesture.current) {
      latest.current = null
      void saveSlider({ cents, expected: exact?.version ?? version })
    }
  }

  function finishGesture(save: boolean) {
    const expected = gesture.current?.version ?? version
    gesture.current = null
    const cents = latest.current
    latest.current = null
    if (save && !blocked && cents !== null) {
      void saveSlider({ cents, expected })
    } else {
      setDraft(null)
    }
  }

  function beginPointer(event: PointerEvent<HTMLFieldSetElement>) {
    if (blocked) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (event.button === 0 && !gesture.current && event.target instanceof Element
      && event.target.closest('[data-slot="slider-track"]')) {
      gesture.current = { pointerId: event.pointerId, version: exact?.version ?? version }
    }
  }

  function finishPointer(event: PointerEvent<HTMLFieldSetElement>) {
    const active = gesture.current
    if (active && 'pointerId' in active && active.pointerId === event.pointerId) {
      finishGesture(event.type === 'pointerup')
    }
  }

  function beginKey(event: KeyboardEvent<HTMLFieldSetElement>) {
    if (!RANGE_KEYS.has(event.key)) {
      return
    }
    if (blocked) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (!gesture.current) {
      gesture.current = { key: event.key, version: exact?.version ?? version }
    }
  }

  function finishKey(event: KeyboardEvent<HTMLFieldSetElement>) {
    const active = gesture.current
    if (active && 'key' in active && active.key === event.key) {
      finishGesture(true)
    }
  }

  async function saveExact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (blocked || exact === null) {
      return
    }
    const result = typedEuros.safeParse(exact.text)
    setInvalid(!result.success)
    if (result.success) {
      await saveAmount({ cents: result.data, expected: exact.version })
    }
  }

  return (
    <section className="budget-block">
      <h2>Épargne prévue<span className="amount-number">{euros(draft ?? plannedSavingsCents)}</span></h2>
      <div className="charges-panel">
        <fieldset className="charges-slider" disabled={blocked} onPointerDownCapture={beginPointer} onPointerUp={finishPointer}
          onPointerCancel={finishPointer} onLostPointerCapture={finishPointer} onKeyDownCapture={beginKey} onKeyUp={finishKey}
          onBlur={() => { if (gesture.current && 'key' in gesture.current) { finishGesture(true) } }}>
          <RangeSlider label="Par mois, en euros" color={VERT_TINT} min={0} max={SLIDER_MAX} step={SLIDER_STEP} size="sm" lensScale={0.57} motionStretch={0} restFrost={0.85}
            value={Math.min((draft ?? plannedSavingsCents) / CENTS_PER_EURO, SLIDER_MAX)} onChange={updateSlider} />
        </fieldset>
        <form method="post" className="savings-exact" noValidate onSubmit={(event) => { void saveExact(event) }}>
          <DialogField label="Montant exact en euros">
            <input inputMode="decimal" required disabled={disabled} readOnly={refusal !== null}
              value={exact?.text ?? editableEuros(plannedSavingsCents)} aria-invalid={invalid || undefined}
              aria-describedby={invalid ? errorId : undefined}
              onChange={(event) => {
                setExact({ text: event.currentTarget.value, version: exact?.version ?? version })
                setInvalid(false)
              }} />
          </DialogField>
          <GlassButton type="submit" className="budget-action" disabled={blocked}>Enregistrer</GlassButton>
          {error && <p className="income-error" role="alert">{error}</p>}
          {refusal?.phase === 'review' && <div className="dialog-field">
            <p role="status">Informations actuelles · {monthLabel(version.month)} · Épargne prévue · {euros(plannedSavingsCents)}</p>
            <GlassButton type="button" className="budget-action" disabled={disabled} onClick={clearExact}>Garder le montant actuel</GlassButton>
            <GlassButton type="button" className="budget-action" disabled={disabled}
              onClick={() => { void saveAmount({ cents: refusal.cents, expected: version }) }}>Enregistrer mon montant</GlassButton>
          </div>}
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
