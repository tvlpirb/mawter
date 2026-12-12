import { describe, expect, it } from 'vitest'

import { formatDateShort, localDateFromInstant } from '../src/dates'

function localDate(value: Date): string {
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${value.getFullYear()}-${month}-${day}`
}

describe('instant date formatting', () => {
  it('uses the local calendar date for an RFC 3339 instant', () => {
    const instant = '2026-12-12T02:00:00Z'
    const date = new Date(instant)

    expect(localDateFromInstant(instant)).toBe(localDate(date))
    expect(formatDateShort(instant)).toBe(
      new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
      }).format(date),
    )
  })

  it('keeps date-only values on their literal calendar date', () => {
    expect(localDateFromInstant('2026-12-12')).toBe('2026-12-12')
    expect(formatDateShort('2026-12-12')).toBe('Dec 12')
  })
})
