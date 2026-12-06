export type LinkedField = 'volume' | 'price' | 'total'

export type LinkedValues = Record<LinkedField, string>

function round(value: number, decimals: number): string {
  const factor = 10 ** decimals
  return String(Math.round(value * factor) / factor)
}

/**
 * Derive linked volume / price-per-unit / total-cost values after the user
 * typed ``editedValue`` into ``edited``.
 *
 * Rules:
 * - Clearing volume or price clears total; clearing total clears price.
 * - When exactly one other field is empty and the two filled values are
 *   numeric, the empty field is computed (total = volume × price, and its
 *   inverses). Otherwise values are left as typed.
 */
export function deriveLinkedValues(
  values: LinkedValues,
  edited: LinkedField,
  editedValue: string,
): LinkedValues {
  const next: LinkedValues = { ...values, [edited]: editedValue }
  const trimmed = editedValue.trim()

  if (trimmed === '') {
    if (edited === 'volume' || edited === 'price') {
      next.total = ''
    } else {
      next.price = ''
    }
    return next
  }

  const others: LinkedField[] = (
    ['volume', 'price', 'total'] as LinkedField[]
  ).filter((field) => field !== edited)
  const empty = others.filter((field) => next[field].trim() === '')

  if (empty.length !== 1) {
    return next
  }

  const target = empty[0]
  const source = others.find((field) => field !== target) as LinkedField
  const a = Number(trimmed)
  const b = Number(next[source].trim())
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    return next
  }

  let computed: number
  if (target === 'total') {
    computed = a * b
  } else if (target === 'price') {
    const volumeValue = edited === 'volume' ? a : b
    const totalValue = edited === 'total' ? a : b
    if (volumeValue === 0) {
      return next
    }
    computed = totalValue / volumeValue
  } else {
    const priceValue = edited === 'price' ? a : b
    const totalValue = edited === 'total' ? a : b
    if (priceValue === 0) {
      return next
    }
    computed = totalValue / priceValue
  }

  next[target] = round(computed, target === 'price' ? 3 : 2)
  return next
}
