import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { FakeWebSocket } from '../test/fakeWebSocket'
import { renderApp } from '../test/render'
import { apiError, device, message, server, url } from '../test/server'

describe('messages', () => {
  it('shows the empty state and the box status', async () => {
    renderApp('/boxes/d-jeanne/messages')
    expect(await screen.findByText('Aucun message pour l’instant. Écrivez le premier !')).toBeInTheDocument()
    expect(screen.getByTestId('box-status')).toHaveTextContent('Boîtier connecté')
  })

  it('lists messages with their status', async () => {
    server.use(
      http.get(url('/devices/:id/messages'), () =>
        HttpResponse.json([
          message({ id: 'a', text: 'Premier', status: 'delivered' }),
          message({ id: 'b', text: 'De Paul', author_id: 'u-paul', author_name: 'Paul' }),
        ]),
      ),
    )
    renderApp('/boxes/d-jeanne/messages')
    const [first, second] = await screen.findAllByTestId('message')
    expect(first).toHaveTextContent('Vous')
    expect(first).toHaveTextContent('Reçu par le boîtier')
    expect(second).toHaveTextContent('Paul')
    expect(second).toHaveTextContent('Envoyé')
  })

  it('sends a trimmed message and shows it right away', async () => {
    let body: unknown
    server.use(
      http.post(url('/devices/:id/messages'), async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(message({ id: 'new', text: 'Bisous' }), { status: 201 })
      }),
    )
    const { user } = renderApp('/boxes/d-jeanne/messages')
    const box = await screen.findByLabelText('Votre message')
    await user.type(box, '  Bisous  ')
    await user.click(screen.getByRole('button', { name: 'Envoyer' }))
    const bubble = await screen.findByTestId('message')
    expect(bubble).toHaveTextContent('Bisous')
    expect(bubble).toHaveTextContent('Envoyé')
    expect(body).toEqual({ text: 'Bisous' })
    expect(box).toHaveValue('')
  })

  it('sends with Ctrl+Enter', async () => {
    let calls = 0
    server.use(
      http.post(url('/devices/:id/messages'), () => {
        calls += 1
        return HttpResponse.json(message(), { status: 201 })
      }),
    )
    const { user } = renderApp('/boxes/d-jeanne/messages')
    await user.type(await screen.findByLabelText('Votre message'), 'Coucou{Control>}{Enter}{/Control}')
    await screen.findByTestId('message')
    expect(calls).toBe(1)
  })

  it('blocks empty and too-long messages', async () => {
    const { user } = renderApp('/boxes/d-jeanne/messages')
    const box = await screen.findByLabelText('Votre message')
    const send = screen.getByRole('button', { name: 'Envoyer' })
    expect(send).toBeDisabled()
    await user.type(box, '   ')
    expect(send).toBeDisabled()
    await user.click(box)
    await user.paste('a'.repeat(1001))
    expect(send).toBeDisabled()
    expect(screen.getByText('1004 / 1000')).toHaveClass('counter--over')
  })

  it('keeps the text and shows an error when sending fails', async () => {
    server.use(http.post(url('/devices/:id/messages'), () => apiError(500, 'boom')))
    const { user } = renderApp('/boxes/d-jeanne/messages')
    const box = await screen.findByLabelText('Votre message')
    await user.type(box, 'Coucou')
    await user.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Une erreur est survenue')
    expect(box).toHaveValue('Coucou')
  })

  it('updates the status live: delivered then read', async () => {
    server.use(http.get(url('/devices/:id/messages'), () => HttpResponse.json([message()])))
    renderApp('/boxes/d-jeanne/messages')
    const bubble = await screen.findByTestId('message')
    expect(bubble).toHaveTextContent('Envoyé')

    const live = FakeWebSocket.latest()
    expect(live.url).toBe('ws://localhost:3000/ws/proche?token=test-token')
    live.open()
    live.emit({ type: 'message_status', message: message({ status: 'delivered' }) })
    expect(within(bubble).getByText('Reçu par le boîtier')).toBeInTheDocument()
    live.emit({
      type: 'message_status',
      message: message({ status: 'read', read_at: '2026-12-13T09:05:00Z' }),
    })
    expect(within(bubble).getByText(/^Lu à/)).toBeInTheDocument()
  })

  it('shows messages written by other relatives live, ignoring other boxes', async () => {
    renderApp('/boxes/d-jeanne/messages')
    await screen.findByText(/Aucun message/)
    const live = FakeWebSocket.latest()
    live.emit({ type: 'message_new', message: message({ id: 'x', device_id: 'other-box', text: 'Ailleurs' }) })
    live.emit({ type: 'message_new', message: message({ id: 'p', author_id: 'u-paul', author_name: 'Paul', text: 'Salut' }) })
    expect(await screen.findByText('Salut')).toBeInTheDocument()
    expect(screen.queryByText('Ailleurs')).not.toBeInTheDocument()
  })

  it('explains that an offline box will get the message later', async () => {
    server.use(http.get(url('/devices'), () => HttpResponse.json([{ ...device, online: false }])))
    renderApp('/boxes/d-jeanne/messages')
    expect(await screen.findByText(/remis dès que le boîtier se reconnectera/)).toBeInTheDocument()
    FakeWebSocket.latest().emit({ type: 'box_status', device_id: device.id, online: true })
    expect(screen.getByTestId('box-status')).toHaveTextContent('Boîtier connecté')
    expect(screen.queryByText(/remis dès que/)).not.toBeInTheDocument()
  })

  it('retries after a loading error', async () => {
    let fail = true
    server.use(
      http.get(url('/devices/:id/messages'), () =>
        fail ? HttpResponse.error() : HttpResponse.json([message({ text: 'Enfin' })]),
      ),
    )
    const { user } = renderApp('/boxes/d-jeanne/messages')
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de joindre le serveur')
    fail = false
    await user.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('Enfin')).toBeInTheDocument()
  })
})
