import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { AppRoutes } from '../App'
import { setToken } from '../api'
import { AuthProvider } from '../auth'

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname}</output>
}

/** Renders the whole app at `path`, signed in unless `signedIn` is false. */
export function renderApp(path: string, { signedIn = true } = {}) {
  if (signedIn) setToken('test-token')
  const user = userEvent.setup()
  const utils = render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppRoutes />
        <LocationProbe />
      </AuthProvider>
    </MemoryRouter>,
  )
  return { user, ...utils }
}

export function currentPath() {
  return screen.getByTestId('location').textContent
}
