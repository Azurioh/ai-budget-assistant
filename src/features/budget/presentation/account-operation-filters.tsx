import { useId, useRef, useState } from 'react'
import { dayLabel, euros } from '@/features/budget/presentation/budget-display'
import { EMPTY_OPERATION_FILTERS, type monthOperations, type OperationFilters, type OperationKind } from '@/features/budget/presentation/month-operations'

const KINDS: ReadonlyArray<{ value: OperationKind; label: string }> = [
  { value: 'all', label: 'Tout' },
  { value: 'spending', label: 'Dépenses' },
  { value: 'income', label: 'Entrées' },
  { value: 'other', label: 'Hors dépenses' },
]

const EXTRA_FIELDS = [
  { key: 'minimum', label: 'Prix minimum (€)', type: 'text', placeholder: '0' },
  { key: 'maximum', label: 'Prix maximum (€)', type: 'text', placeholder: 'Sans limite' },
  { key: 'from', label: 'Du', type: 'date', placeholder: undefined },
  { key: 'to', label: 'Au', type: 'date', placeholder: undefined },
] as const

/** @param props Local filters and the validated result for their bounds.
 * @returns The search, category switch, optional bounds and removable active filters.
 */
export function AccountOperationFilters({ filters, result, month, onChange }: {
  filters: OperationFilters
  result: ReturnType<typeof monthOperations>
  month: string
  onChange: (filters: OperationFilters) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const extraId = useId()
  const kindLabel = KINDS.find(({ value }) => value === filters.kind)?.label
  const chips = [
    { key: 'name', label: filters.name.trim() ? `Nom : ${filters.name.trim()}` : null },
    { key: 'kind', label: filters.kind === 'all' ? null : kindLabel },
    { key: 'minimum', label: result.prices.from === null ? null : `À partir de ${euros(result.prices.from)}` },
    { key: 'maximum', label: result.prices.to === null ? null : `Jusqu’à ${euros(result.prices.to)}` },
    { key: 'from', label: result.dates.from === null ? null : `Depuis le ${dayLabel(result.dates.from)}` },
    { key: 'to', label: result.dates.to === null ? null : `Jusqu’au ${dayLabel(result.dates.to)}` },
  ] as const
  const hasFilters = Object.entries(filters).some(([key, value]) => key === 'kind' ? value !== 'all' : value !== '')

  function clear(next: OperationFilters) {
    onChange(next)
    search.current?.focus()
  }

  return (
    <div className="account-operation-filters">
      <div className="account-operation-search">
        <label>Nom<input ref={search} type="search" autoComplete="off" placeholder="Boulangerie, loyer…"
          value={filters.name} onChange={(event) => { onChange({ ...filters, name: event.currentTarget.value }) }} /></label>
        <button type="button" className="account-operation-button" aria-expanded={expanded} aria-controls={extraId}
          onClick={() => { setExpanded(!expanded) }}>Prix et date</button>
      </div>
      <div className="account-operation-bounds" id={extraId} hidden={!expanded}>
        {EXTRA_FIELDS.map(({ key, label, type, placeholder }) => {
          const isDate = type === 'date'
          const error = result.errors[key]
          const errorId = `${extraId}-${key}`
          return <label key={key} className={isDate ? 'account-operation-date' : undefined}>
            {label}
            <input type={type} autoComplete="off" inputMode={isDate ? undefined : 'decimal'} placeholder={placeholder}
              min={isDate ? month : undefined} max={isDate ? result.end : undefined}
              aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}
              value={filters[key]} onChange={(event) => { onChange({ ...filters, [key]: event.currentTarget.value }) }} />
            {error && <span id={errorId} className="income-error" role="alert">{error}</span>}
          </label>
        })}
      </div>
      <div className="account-operation-switch" role="group" aria-label="Type d’opérations">
        {KINDS.map(({ value, label }) => <button key={value} type="button" aria-pressed={filters.kind === value}
          onClick={() => { onChange({ ...filters, kind: value }) }}>{label}</button>)}
      </div>
      {hasFilters && <div className="account-operation-chips" role="group" aria-label="Filtres actifs">
        {chips.map(({ key, label }) => label && <button key={key} type="button" className="account-operation-button"
          aria-label={`Retirer le filtre ${label}`} onClick={() => { clear({ ...filters, [key]: EMPTY_OPERATION_FILTERS[key] }) }}>
          {label} <span aria-hidden="true">×</span>
        </button>)}
        <button type="button" className="account-operation-button" onClick={() => { clear(EMPTY_OPERATION_FILTERS) }}>Tout effacer</button>
      </div>}
    </div>
  )
}
