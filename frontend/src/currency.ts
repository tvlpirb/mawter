export type CurrencySymbol = '$' | '€' | '£' | '﷼'

const STORAGE_KEY = 'odojournal.currency'

export const CURRENCY_OPTIONS: { symbol: CurrencySymbol; label: string }[] = [
  { symbol: '﷼', label: 'QAR (﷼)' },
  { symbol: '$', label: 'USD ($)' },
  { symbol: '€', label: 'EUR (€)' },
  { symbol: '£', label: 'GBP (£)' },
]

export function loadCurrency(): CurrencySymbol {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === '$' || stored === '€' || stored === '£' || stored === '﷼') {
      return stored
    }
  } catch {
    // Fall through to the default.
  }
  return '﷼'
}

export function saveCurrency(symbol: CurrencySymbol): void {
  try {
    localStorage.setItem(STORAGE_KEY, symbol)
  } catch {
    // A blocked storage API should not break the app.
  }
}

/** Keep an RTL currency sign on the left of an LTR amount. */
export function currencyPrefix(symbol: string): string {
  return symbol === '﷼' ? `${symbol}‎` : symbol
}

/** Format a monetary amount with the selected currency symbol. */
export function formatMoney(amount: number, symbol: CurrencySymbol): string {
  const formatted = new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
  return `${currencyPrefix(symbol)}${formatted}`
}

/** Format a price per unit (per L or gal) with up to three decimals. */
export function formatPricePerUnit(
  amount: number,
  symbol: CurrencySymbol,
): string {
  const formatted = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 3,
  }).format(amount)
  return `${currencyPrefix(symbol)}${formatted}`
}
