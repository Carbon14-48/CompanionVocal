import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { api, ApiError, getToken, SESSION_EXPIRED_EVENT, setToken } from './api'
import { liveUrl } from './live'
import { apiError, server, url } from './test/server'

describe('api client', () => {
  it('sends the token and JSON body', async () => {
    setToken('abc')
    let seen: { auth: string | null; body: unknown } | null = null
    server.use(
      http.post(url('/devices/d1/messages'), async ({ request }) => {
        seen = { auth: request.headers.get('authorization'), body: await request.json() }
        return HttpResponse.json({ id: 'm1' }, { status: 201 })
      }),
    )
    await api.sendMessage('d1', 'Bonjour')
    expect(seen).toEqual({ auth: 'Bearer abc', body: { text: 'Bonjour' } })
  })

  it('turns error responses into ApiError with the code and fields', async () => {
    server.use(
      http.post(url('/auth/register'), () =>
        HttpResponse.json(
          { code: 'validation_error', fields: [{ loc: ['email'], type: 'x', msg: 'bad' }] },
          { status: 422 },
        ),
      ),
    )
    const error = await api.register('x', 'y', 'z').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 422, code: 'validation_error' })
    expect((error as ApiError).fields[0].loc).toEqual(['email'])
  })

  it('reports network failures as code "network"', async () => {
    server.use(http.get(url('/devices'), () => HttpResponse.error()))
    await expect(api.devices()).rejects.toMatchObject({ status: 0, code: 'network' })
  })

  it('handles 204 No Content', async () => {
    server.use(http.delete(url('/devices/d1/link'), () => new HttpResponse(null, { status: 204 })))
    await expect(api.unlink('d1')).resolves.toBeUndefined()
  })

  it('signals an expired session on 401 when a token was used', async () => {
    setToken('old')
    const listener = vi.fn()
    window.addEventListener(SESSION_EXPIRED_EVENT, listener)
    server.use(http.get(url('/devices'), () => apiError(401, 'token_expired')))
    await expect(api.devices()).rejects.toMatchObject({ code: 'token_expired' })
    expect(listener).toHaveBeenCalledOnce()
    window.removeEventListener(SESSION_EXPIRED_EVENT, listener)
  })

  it('does not signal expiry for a failed login', async () => {
    setToken('old')
    const listener = vi.fn()
    window.addEventListener(SESSION_EXPIRED_EVENT, listener)
    server.use(http.post(url('/auth/login'), () => apiError(401, 'invalid_credentials')))
    await expect(api.login('a@b.c', 'x')).rejects.toMatchObject({ code: 'invalid_credentials' })
    expect(listener).not.toHaveBeenCalled()
    window.removeEventListener(SESSION_EXPIRED_EVENT, listener)
  })

  it('stores and clears the token', () => {
    setToken('t')
    expect(getToken()).toBe('t')
    setToken(null)
    expect(getToken()).toBeNull()
  })
})

describe('liveUrl', () => {
  it('uses wss on https and escapes the token', () => {
    const loc = { protocol: 'https:', host: 'proches.example.fr' } as Location
    expect(liveUrl('a+b/c', loc)).toBe('wss://proches.example.fr/ws/proche?token=a%2Bb%2Fc')
  })

  it('uses ws on http', () => {
    const loc = { protocol: 'http:', host: 'localhost:5173' } as Location
    expect(liveUrl('t', loc)).toBe('ws://localhost:5173/ws/proche?token=t')
  })
})
