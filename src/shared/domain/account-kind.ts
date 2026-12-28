/** Account classifications chosen by the owner. */
export const ACCOUNT_KINDS = ['personal', 'professional'] as const

/** The kind of income or account. */
export type AccountKind = (typeof ACCOUNT_KINDS)[number]
