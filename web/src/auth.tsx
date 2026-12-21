import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { api, getToken, SESSION_EXPIRED_EVENT, setToken, type TokenResponse, type User } from './api'

interface AuthState {
  user: User | null
  token: string | null
  /** True while a saved session is being checked on page load. */
  checking: boolean
  /** Error code shown on the login page after the session expired. */
  expired: string | null
  login: (email: string, password: string) => Promise<void>
  register: (email: string, password: string, displayName: string) => Promise<void>
  logout: (reason?: string) => void
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() => getToken())
  const [user, setUser] = useState<User | null>(null)
  const [checking, setChecking] = useState<boolean>(() => getToken() !== null)
  const [expired, setExpired] = useState<string | null>(null)

  const logout = useCallback((reason?: string) => {
    setToken(null)
    setTokenState(null)
    setUser(null)
    setChecking(false)
    setExpired(reason ?? null)
  }, [])

  const accept = useCallback((res: TokenResponse) => {
    setToken(res.access_token)
    setTokenState(res.access_token)
    setUser(res.user)
    setExpired(null)
  }, [])

  useEffect(() => {
    if (!token || user) return
    let cancelled = false
    api
      .me()
      .then((me) => !cancelled && setUser(me))
      .catch(() => !cancelled && logout())
      .finally(() => !cancelled && setChecking(false))
    return () => {
      cancelled = true
    }
  }, [token, user, logout])

  useEffect(() => {
    const onExpired = (e: Event) => logout((e as CustomEvent<string>).detail)
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired)
  }, [logout])

  const value = useMemo<AuthState>(
    () => ({
      user,
      token,
      checking,
      expired,
      logout,
      login: async (email, password) => accept(await api.login(email, password)),
      register: async (email, password, displayName) =>
        accept(await api.register(email, password, displayName)),
    }),
    [user, token, checking, expired, logout, accept],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
