import { useContext } from 'react'

import { AuthContext, type AppAuth } from './auth-context'

export function useAppAuth(): AppAuth {
  return useContext(AuthContext)
}
