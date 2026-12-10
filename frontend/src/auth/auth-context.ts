import { createContext } from 'react'

/** The signed-in account, shown in Settings. */
export type AppAccount = {
  id: string
  name: string | null
  email: string | null
}

export type AppAuth = {
  /** Sign the user out; null when authentication is not configured. */
  signOut: (() => void | Promise<void>) | null
  /** The signed-in account; null in local or anonymous mode. */
  account: AppAccount | null
}

export const AuthContext = createContext<AppAuth>({
  signOut: null,
  account: null,
})
