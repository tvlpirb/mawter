import { createContext } from 'react'

export type AppAuth = {
  /** Sign the user out; null when authentication is not configured. */
  signOut: (() => void | Promise<void>) | null
}

export const AuthContext = createContext<AppAuth>({ signOut: null })
