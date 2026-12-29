/** @param params Draft fields and the expected serialized values of the last saved record.
 * @returns Whether saving is required before a separate link action.
 */
export function hasUnsavedFields({ form, saved }: { form: FormData; saved: Record<string, string | boolean> }): boolean {
  return Object.entries(saved).some(([field, value]) => typeof value === 'boolean'
    ? form.has(field) !== value
    : form.get(field) !== value)
}

/** The instruction shared by both bank-link editors. */
export const SAVE_BEFORE_LINK = 'Enregistre d’abord tes modifications pour changer le lien.'
