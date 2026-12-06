import { useCallback, useMemo, useState, type ReactNode } from 'react'

import { loadCurrency, saveCurrency, type CurrencySymbol } from './currency'
import { CurrencyContext } from './currency-context'

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [symbol, setSymbolState] = useState<CurrencySymbol>(loadCurrency)

  const setSymbol = useCallback((next: CurrencySymbol) => {
    setSymbolState(next)
    saveCurrency(next)
  }, [])

  const value = useMemo(() => ({ symbol, setSymbol }), [symbol, setSymbol])

  return (
    <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>
  )
}
