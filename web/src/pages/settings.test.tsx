import { fireEvent, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { DeviceSettings } from '../api'
import { currentPath, renderApp } from '../test/render'
import { apiError, device, server, settings, url } from '../test/server'

describe('settings', () => {
  it('loads the settings and saves changes', async () => {
    let body: DeviceSettings | undefined
    server.use(
      http.put(url('/devices/:id/settings'), async ({ request }) => {
        body = (await request.json()) as DeviceSettings
        return HttpResponse.json({ ...body, sleep_start: `${body.sleep_start}:00`, sleep_end: `${body.sleep_end}:00` })
      }),
    )
    const { user } = renderApp('/boxes/d-jeanne/settings')
    const bedtime = await screen.findByLabelText('Coucher')
    expect(bedtime).toHaveValue('22:00')
    expect(screen.getByText(/avec Jeanne, et avec son accord/)).toBeInTheDocument()

    await user.clear(bedtime)
    await user.type(bedtime, '21:30')
    const hours = screen.getByLabelText('Seuil d’inactivité (heures)')
    await user.clear(hours)
    await user.type(hours, '8')
    fireEvent.change(screen.getByRole('slider'), { target: { value: '0.7' } })
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByText('Enregistré')).toHaveAttribute('role', 'status')
    expect(body).toMatchObject({
      sleep_start: '21:30',
      sleep_end: '07:00',
      inactivity_threshold_hours: 8,
      max_initiatives_per_day: 6,
      tts_speed: 0.7,
    })
  })

  it('validates ranges and the sleep window', async () => {
    const { user } = renderApp('/boxes/d-jeanne/settings')
    const hours = await screen.findByLabelText('Seuil d’inactivité (heures)')
    await user.clear(hours)
    await user.type(hours, '100')
    expect(screen.getByText('Valeur entre 1 et 72.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
    await user.clear(hours)
    await user.type(hours, '12')

    const wake = screen.getByLabelText('Lever')
    await user.clear(wake)
    await user.type(wake, '22:00')
    expect(screen.getByText('Le coucher et le lever doivent être différents.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
  })

  it('shows the pairing code to invite another relative', async () => {
    renderApp('/boxes/d-jeanne/settings')
    expect(await screen.findByTestId('pairing-code')).toHaveTextContent('K7PM2Q')
  })

  it('lets the owner erase the data after confirming', async () => {
    let erased = false
    server.use(
      http.delete(url('/devices/:id/data'), () => {
        erased = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { user } = renderApp('/boxes/d-jeanne/settings')
    await user.click(await screen.findByRole('button', { name: 'Effacer messages, rappels et alertes' }))
    expect(confirm).toHaveBeenCalled()
    expect(await screen.findByText('Les données ont été effacées.')).toHaveAttribute('role', 'status')
    expect(erased).toBe(true)
  })

  it('hides erasure from members', async () => {
    server.use(http.get(url('/devices'), () => HttpResponse.json([{ ...device, role: 'member' }])))
    renderApp('/boxes/d-jeanne/settings')
    expect(await screen.findByText(/Seul le proche référent/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Effacer/ })).not.toBeInTheDocument()
  })

  it('unlinks and leaves the box', async () => {
    server.use(
      http.delete(url('/devices/:id/link'), () => new HttpResponse(null, { status: 204 })),
    )
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { user } = renderApp('/boxes/d-jeanne/settings')
    await user.click(await screen.findByRole('button', { name: 'Me dissocier de ce boîtier' }))
    await waitFor(() => expect(currentPath()).toBe('/link'))
  })

  it('shows save errors', async () => {
    server.use(http.put(url('/devices/:id/settings'), () => apiError(404, 'not_found')))
    const { user } = renderApp('/boxes/d-jeanne/settings')
    await user.click(await screen.findByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Introuvable.')
  })

  it('keeps the default values from the server', async () => {
    renderApp('/boxes/d-jeanne/settings')
    expect(await screen.findByLabelText('Lever')).toHaveValue('07:00')
    expect(screen.getByLabelText(/Prises de parole/)).toHaveValue(settings.max_initiatives_per_day)
  })
})
