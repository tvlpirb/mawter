import { useCallback, useMemo, useState, type ReactNode } from 'react'

import { loadUnitSystem, saveUnitSystem, type UnitSystem } from './units'
import { UnitsContext } from './units-context'

export function UnitsProvider({ children }: { children: ReactNode }) {
  const [units, setUnitsState] = useState<UnitSystem>(loadUnitSystem)

  const setUnits = useCallback((next: UnitSystem) => {
    setUnitsState(next)
    saveUnitSystem(next)
  }, [])

  const value = useMemo(() => ({ units, setUnits }), [units, setUnits])

  return <UnitsContext.Provider value={value}>{children}</UnitsContext.Provider>
}
