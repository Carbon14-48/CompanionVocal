import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { currentPath, renderApp } from '../test/render'
import { apiError, device, server, url } from '../test/server'

describe('link a box', () => {
  it('goes to the link page when no box is linked', async () => {
    server.use(http.get(url('/devices'), () => HttpResponse.json([])))
    renderApp('/')
    expect(await screen.findByRole('heading', { name: 'Associer un boîtier' })).toBeInTheDocument()
    expect(screen.getByText(/jamais accès aux conversations/)).toBeInTheDocument()
  })

  it('checks the code length locally', async () => {
    server.use(http.get(url('/devices'), () => HttpResponse.json([])))
    const { user } = renderApp('/link')
    await user.type(await screen.findByLabelText('Code d’association'), 'abc')
    await user.click(screen.getByRole('button', { name: 'Associer' }))
    expect(screen.getByText('Le code doit faire 6 caractères.')).toBeInTheDocument()
  })

  it('shows the server error for an unknown code', async () => {
    server.use(
      http.get(url('/devices'), () => HttpResponse.json([])),
      http.post(url('/devices/link'), () => apiError(404, 'invalid_pairing_code')),
    )
    const { user } = renderApp('/link')
    await user.type(await screen.findByLabelText('Code d’association'), 'zzzzzz')
    await user.click(screen.getByRole('button', { name: 'Associer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ce code d’association n’existe pas.')
  })

  it('links with an upper-cased code and opens the box', async () => {
    let sent: unknown
    let linked = false
    server.use(
      http.get(url('/devices'), () => HttpResponse.json(linked ? [device] : [])),
      http.post(url('/devices/link'), async ({ request }) => {
        sent = await request.json()
        linked = true
        return HttpResponse.json(device, { status: 201 })
      }),
    )
    const { user } = renderApp('/link')
    await user.type(await screen.findByLabelText('Code d’association'), 'k7pm 2q')
    await user.click(screen.getByRole('button', { name: 'Associer' }))
    expect(await screen.findByRole('heading', { name: 'Messages à Jeanne' })).toBeInTheDocument()
    expect(sent).toEqual({ pairing_code: 'K7PM2Q' })
    expect(currentPath()).toBe('/boxes/d-jeanne/messages')
  })

  it('redirects home when the box in the URL is not one of mine', async () => {
    renderApp('/boxes/someone-else/messages')
    expect(await screen.findByRole('heading', { name: 'Messages à Jeanne' })).toBeInTheDocument()
    expect(currentPath()).toBe('/boxes/d-jeanne/messages')
  })
})
