import { createContext, useContext } from 'react'

import type { CurrencySymbol } from './currency'

export type CurrencyContextValue = {
  symbol: CurrencySymbol
  setSymbol: (symbol: CurrencySymbol) => void
}

export const CurrencyContext = createContext<CurrencyContextValue>({
  symbol: '$',
  setSymbol: () => {},
})

export function useCurrency(): CurrencyContextValue {
  return useContext(CurrencyContext)
}
