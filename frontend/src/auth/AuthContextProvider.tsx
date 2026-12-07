import type { ReactNode } from 'react'

import { AuthContext, type AppAuth } from './auth-context'

/** Provides sign-out to the app when authentication is configured. */
export function AuthContextProvider({
  value,
  children,
}: {
  value: AppAuth
  children: ReactNode
}) {
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
