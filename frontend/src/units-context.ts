import { createContext, useContext } from 'react'

import type { UnitSystem } from './units'

export type UnitsContextValue = {
  units: UnitSystem
  setUnits: (units: UnitSystem) => void
}

export const UnitsContext = createContext<UnitsContextValue>({
  units: 'metric',
  setUnits: () => {},
})

export function useUnits(): UnitsContextValue {
  return useContext(UnitsContext)
}
