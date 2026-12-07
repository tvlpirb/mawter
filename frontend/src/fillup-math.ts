export type LinkedField = 'volume' | 'price' | 'total'

export type LinkedValues = Record<LinkedField, string>

export type LinkedResult = {
  values: LinkedValues
  /** The field auto-computed by this edit, if any. */
  derivedField: LinkedField | null
}

const FIELDS: LinkedField[] = ['volume', 'price', 'total']

function round(value: number, decimals: number): string {
  const factor = 10 ** decimals
  return String(Math.round(value * factor) / factor)
}

function toNumber(value: string): number | null {
  const trimmed = value.trim()
  if (trimmed === '') {
    return null
  }
  const number = Number(trimmed)
  return Number.isFinite(number) ? number : null
}

/**
 * Derive linked volume / price-per-unit / total-cost values after the user
 * typed ``editedValue`` into ``edited``.
 *
 * ``derivedField`` tracks which field was auto-computed previously so that a
 * partial edit (e.g. typing "2" then "2.1" into price) keeps recomputing the
 * same derived field. When it is null, the single empty field is derived, if
 * any.
 *
 * Rules:
 * - Clearing volume or price clears total; clearing total clears price.
 * - total = volume × price, price = total ÷ volume, volume = total ÷ price.
 */
export function deriveLinkedValues(
  values: LinkedValues,
  edited: LinkedField,
  editedValue: string,
  derivedField: LinkedField | null = null,
): LinkedResult {
  const next: LinkedValues = { ...values, [edited]: editedValue }

  if (editedValue.trim() === '') {
    // Clearing a source invalidates the derived field; clearing the derived
    // field itself just empties it and leaves its sources alone.
    if (derivedField !== null && derivedField !== edited) {
      next[derivedField] = ''
    }
    return { values: next, derivedField: null }
  }

  const others = FIELDS.filter((field) => field !== edited)

  // Keep deriving the previously-derived field while the user edits one of its
  // sources; otherwise derive the single empty field, if there is one.
  let target: LinkedField | null =
    derivedField !== null && derivedField !== edited ? derivedField : null
  if (target === null) {
    const empty = others.filter((field) => next[field].trim() === '')
    target = empty.length === 1 ? empty[0] : null
  }

  if (target === null) {
    return { values: next, derivedField: null }
  }

  const sources = FIELDS.filter((field) => field !== target)
  const a = toNumber(next[sources[0]])
  const b = toNumber(next[sources[1]])
  if (a === null || b === null) {
    return { values: next, derivedField: target }
  }

  let computed: number
  if (target === 'total') {
    computed = a * b
  } else {
    // target is price (sources volume, total) or volume (sources price, total).
    if (a === 0) {
      return { values: next, derivedField: target }
    }
    computed = b / a
  }

  next[target] = round(computed, target === 'price' ? 3 : 2)
  return { values: next, derivedField: target }
}
