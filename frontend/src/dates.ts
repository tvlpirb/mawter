/** Format an ISO timestamp as a short, locale-aware date. */
export function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
    new Date(value),
  )
}

/** Format a `YYYY-MM-DD` date without shifting a day across timezones. */
export function formatDateOnly(value: string): string {
  const parts = value.split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return value
  }
  const [year, month, day] = parts
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
    new Date(year, month - 1, day),
  )
}

/**
 * Calendar date in the user's timezone for an RFC 3339 instant. Date-only
 * values keep their literal date.
 */
export function localDateFromInstant(value: string): string {
  if (!value.includes('T')) {
    return value.slice(0, 10)
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value.slice(0, 10)
  }
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Return today's date as `YYYY-MM-DD` in local time. */
export function todayISO(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Split a `YYYY-MM-DDTHH:MM:SS` value into date and `HH:MM` time. */
export function splitFilledAt(value: string): { date: string; time: string } {
  const [date = '', rest = ''] = value.split('T')
  return { date, time: rest.slice(0, 5) }
}

/** Format a `YYYY-MM-DDTHH:MM:SS` value as a locale date and time. */
export function formatDateTime(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value)
  if (!match) {
    return value
  }
  const [, year, month, day, hour, minute] = match
  const date = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
  )
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

/** Format a `YYYY-MM-DD…` value as a short date, e.g. "Dec 1". */
export function formatDateShort(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!match) {
    return value
  }
  const [, year, month, day] = match
  if (value.includes('T')) {
    // An instant should use the user's calendar date, not its UTC prefix.
    const instant = new Date(value)
    if (!Number.isNaN(instant.getTime())) {
      return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
      }).format(instant)
    }
  }
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
  }).format(new Date(Number(year), Number(month) - 1, Number(day)))
}

/** Format a `YYYY-MM…` value as "December 2026". */
export function formatMonthYear(value: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(value)
  if (!match) {
    return value
  }
  const [, year, month] = match
  return new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric',
  }).format(new Date(Number(year), Number(month) - 1, 1))
}
