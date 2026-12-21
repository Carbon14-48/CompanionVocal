import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest'
import i18n from '../i18n'
import { server } from './server'
import { FakeWebSocket } from './fakeWebSocket'

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))

beforeEach(async () => {
  localStorage.clear()
  FakeWebSocket.reset()
  vi.stubGlobal('WebSocket', FakeWebSocket)
  await i18n.changeLanguage('fr')
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

afterAll(() => server.close())
