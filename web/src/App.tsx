import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth'
import { DeviceLayout, Home, Shell } from './components/Shell'
import { Loading } from './components/ui'
import { DevicesProvider } from './devices'
import { LiveProvider } from './live'
import { AlertsPage } from './pages/AlertsPage'
import { LoginPage, RegisterPage } from './pages/AuthPages'
import { LinkPage } from './pages/LinkPage'
import { MessagesPage } from './pages/MessagesPage'
import { RemindersPage } from './pages/RemindersPage'
import { SettingsPage } from './pages/SettingsPage'

function RequireAuth() {
  const { token, user, checking, logout } = useAuth()
  if (checking) return <Loading />
  if (!token || !user) return <Navigate to="/login" replace />
  return (
    <LiveProvider token={token} onUnauthorized={() => logout('invalid_token')}>
      <DevicesProvider>
        <Outlet />
      </DevicesProvider>
    </LiveProvider>
  )
}

function PublicOnly({ children }: { children: ReactNode }) {
  const { user, checking } = useAuth()
  if (checking) return <Loading />
  return user ? <Navigate to="/" replace /> : children
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
      <Route path="/register" element={<PublicOnly><RegisterPage /></PublicOnly>} />
      <Route element={<RequireAuth />}>
        <Route element={<Shell />}>
          <Route index element={<Home />} />
          <Route path="link" element={<LinkPage />} />
          <Route path="boxes/:deviceId" element={<DeviceLayout />}>
            <Route index element={<Navigate to="messages" replace />} />
            <Route path="messages" element={<MessagesPage />} />
            <Route path="reminders" element={<RemindersPage />} />
            <Route path="alerts" element={<AlertsPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  )
}
