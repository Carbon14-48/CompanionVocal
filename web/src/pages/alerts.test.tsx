import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { FakeWebSocket } from '../test/fakeWebSocket'
import { currentPath, renderApp } from '../test/render'
import { alert, device, server, url } from '../test/server'

describe('alerts', () => {
  it('shows a banner and badge for unhandled alerts, linking to the list', async () => {
    server.use(
      http.get(url('/devices'), () => HttpResponse.json([{ ...device, unacknowledged_alerts: 2 }])),
    )
    const { user } = renderApp('/boxes/d-jeanne/messages')
    const banner = await screen.findByRole('alert')
    expect(banner).toHaveTextContent('2 alertes non traitées')
    expect(screen.getByRole('link', { name: /Alertes/ })).toHaveTextContent('2')
    await user.click(within(banner).getByRole('link', { name: 'Voir' }))
    expect(currentPath()).toBe('/boxes/d-jeanne/alerts')
  })

  it('lists alerts and acknowledges one', async () => {
    server.use(
      http.get(url('/devices'), () => HttpResponse.json([{ ...device, unacknowledged_alerts: 1 }])),
      http.get(url('/devices/:id/alerts'), () =>
        HttpResponse.json([
          alert(),
          alert({
            id: 'a0',
            kind: 'inactivity',
            text: '',
            acknowledged_by: 'u-paul',
            acknowledged_by_name: 'Paul',
            acknowledged_at: '2026-12-12T08:00:00Z',
          }),
        ]),
      ),
      http.post(url('/devices/:id/alerts/:aid/ack'), () =>
        HttpResponse.json(
          alert({ acknowledged_by: 'u-camille', acknowledged_by_name: 'Camille', acknowledged_at: '2026-12-13T09:10:00Z' }),
        ),
      ),
    )
    const { user } = renderApp('/boxes/d-jeanne/alerts')
    const [pending, done] = await screen.findAllByTestId('alert')
    expect(pending).toHaveTextContent('Demande d’aide')
    expect(pending).toHaveTextContent('Je suis tombée')
    expect(done).toHaveTextContent('Inactivité inhabituelle')
    expect(done).toHaveTextContent(/Pris en charge par Paul/)
    expect(screen.getByText(/appelez le 15/)).toBeInTheDocument()

    await user.click(within(pending).getByRole('button', { name: 'J’ai pris connaissance' }))
    expect(await within(pending).findByText(/Pris en charge par Camille/)).toBeInTheDocument()

    // The banner goes away when the server confirms (live event to every relative).
    FakeWebSocket.latest().emit({
      type: 'alert_ack',
      alert: alert({ acknowledged_by_name: 'Camille', acknowledged_at: '2026-12-13T09:10:00Z' }),
    })
    expect(screen.queryByText(/alerte non traitée/)).not.toBeInTheDocument()
  })

  it('receives a new alert live on any page', async () => {
    renderApp('/boxes/d-jeanne/alerts')
    expect(await screen.findByText('Aucune alerte. Tout va bien.')).toBeInTheDocument()
    FakeWebSocket.latest().emit({ type: 'alert', alert: alert({ text: 'Aidez-moi' }) })
    expect(await screen.findByText('Aidez-moi')).toBeInTheDocument()
    expect(screen.getByText('1 alerte non traitée')).toBeInTheDocument()
  })
})

describe('live connection', () => {
  it('shows the connection state and reconnects after a drop', async () => {
    renderApp('/boxes/d-jeanne/messages')
    await screen.findByRole('heading', { name: 'Messages à Jeanne' })
    const first = FakeWebSocket.latest()
    expect(screen.getByRole('img', { name: 'Reconnexion…' })).toBeInTheDocument()
    first.open()
    expect(screen.getByRole('img', { name: 'Mises à jour en direct' })).toBeInTheDocument()
    first.serverClose(1006)
    expect(screen.getByRole('img', { name: 'Reconnexion…' })).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 1100))
    expect(FakeWebSocket.instances.length).toBeGreaterThan(1)
  })

  it('logs out if the server refuses the token', async () => {
    renderApp('/boxes/d-jeanne/messages')
    await screen.findByRole('heading', { name: 'Messages à Jeanne' })
    FakeWebSocket.latest().serverClose(4401)
    expect(await screen.findByRole('heading', { name: 'Connexion' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Votre session n’est plus valide')
  })
})
