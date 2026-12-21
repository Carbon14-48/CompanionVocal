import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '../test/render'
import { apiError, reminder, server, url } from '../test/server'

describe('reminders', () => {
  it('lists reminders with a readable schedule', async () => {
    server.use(
      http.get(url('/devices/:id/reminders'), () =>
        HttpResponse.json([
          reminder(),
          reminder({ id: 'r2', label: 'Kiné', at_time: '15:00:00', days: [], on_date: '2027-01-05' }),
          reminder({ id: 'r3', label: 'Appeler Paul', at_time: '18:00:00', days: [0, 3], active: false }),
        ]),
      ),
    )
    renderApp('/boxes/d-jeanne/reminders')
    const cards = await screen.findAllByTestId('reminder')
    expect(cards[0]).toHaveTextContent('Tous les jours à 12:00')
    expect(cards[1]).toHaveTextContent('Le mardi 5 janvier 2027 à 15:00')
    expect(cards[2]).toHaveTextContent('Lundi et jeudi à 18:00')
    expect(cards[2]).toHaveTextContent('En pause')
  })

  it('requires a label and at least one day', async () => {
    const { user } = renderApp('/boxes/d-jeanne/reminders')
    await screen.findByText('Aucun rappel pour l’instant.')
    await user.click(screen.getByRole('button', { name: 'Tous les jours' }))
    for (const day of ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']) {
      await user.click(screen.getByRole('button', { name: day }))
    }
    await user.click(screen.getByRole('button', { name: 'Ajouter le rappel' }))
    expect(screen.getByText('Ce champ est obligatoire.')).toBeInTheDocument()
    expect(screen.getByText('Choisissez au moins un jour.')).toBeInTheDocument()
  })

  it('creates a repeating reminder', async () => {
    let body: unknown
    server.use(
      http.post(url('/devices/:id/reminders'), async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(reminder({ label: 'Cachet du soir', at_time: '20:30:00', days: [1, 3] }), {
          status: 201,
        })
      }),
    )
    const { user } = renderApp('/boxes/d-jeanne/reminders')
    await screen.findByText('Aucun rappel pour l’instant.')
    await user.type(screen.getByLabelText('Intitulé'), 'Cachet du soir')
    const time = screen.getByLabelText('Heure')
    await user.clear(time)
    await user.type(time, '20:30')
    // All days are selected by default: keep Tuesday and Thursday only.
    for (const day of ['lundi', 'mercredi', 'vendredi', 'samedi', 'dimanche']) {
      await user.click(screen.getByRole('button', { name: day }))
    }
    expect(screen.getByRole('button', { name: 'mardi' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Ajouter le rappel' }))
    expect(await screen.findByTestId('reminder')).toHaveTextContent('Cachet du soir')
    expect(body).toEqual({ label: 'Cachet du soir', at_time: '20:30', days: [1, 3], on_date: null, active: true })
    expect(screen.getByLabelText('Intitulé')).toHaveValue('')
  })

  it('creates a one-off reminder', async () => {
    let body: unknown
    server.use(
      http.post(url('/devices/:id/reminders'), async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(reminder({ days: [], on_date: '2027-01-05' }), { status: 201 })
      }),
    )
    const { user } = renderApp('/boxes/d-jeanne/reminders')
    await screen.findByText('Aucun rappel pour l’instant.')
    await user.type(screen.getByLabelText('Intitulé'), 'Kiné')
    await user.click(screen.getByLabelText('Une seule fois'))
    await user.click(screen.getByRole('button', { name: 'Ajouter le rappel' }))
    expect(screen.getByText('Choisissez une date.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Date'), '2027-01-05')
    await user.click(screen.getByRole('button', { name: 'Ajouter le rappel' }))
    await screen.findByTestId('reminder')
    expect(body).toMatchObject({ label: 'Kiné', days: [], on_date: '2027-01-05' })
  })

  it('pauses, edits and deletes', async () => {
    const calls: Array<{ method: string; body?: unknown }> = []
    server.use(
      http.get(url('/devices/:id/reminders'), () => HttpResponse.json([reminder()])),
      http.patch(url('/devices/:id/reminders/:rid'), async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>
        calls.push({ method: 'PATCH', body })
        return HttpResponse.json(reminder({ ...body, at_time: `${String(body.at_time ?? '12:00')}:00` }))
      }),
      http.delete(url('/devices/:id/reminders/:rid'), () => {
        calls.push({ method: 'DELETE' })
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { user } = renderApp('/boxes/d-jeanne/reminders')
    const card = await screen.findByTestId('reminder')

    await user.click(within(card).getByRole('switch', { name: 'Activer ou mettre en pause « Cachet »' }))
    expect(calls[0]).toEqual({ method: 'PATCH', body: { active: false } })
    expect(await within(screen.getByTestId('reminder')).findByText('En pause')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Modifier « Cachet »' }))
    const label = screen.getAllByLabelText('Intitulé')[0]
    expect(label).toHaveValue('Cachet')
    await user.clear(label)
    await user.type(label, 'Cachet bleu')
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }))
    expect(await screen.findByText('Cachet bleu')).toBeInTheDocument()
    expect(calls[1].body).toMatchObject({ label: 'Cachet bleu', active: false })

    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    await user.click(screen.getByRole('button', { name: 'Supprimer « Cachet bleu »' }))
    expect(calls).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: 'Supprimer « Cachet bleu »' }))
    expect(await screen.findByText('Aucun rappel pour l’instant.')).toBeInTheDocument()
    expect(calls[2]).toEqual({ method: 'DELETE' })
  })

  it('rolls the switch back if the server refuses', async () => {
    server.use(
      http.get(url('/devices/:id/reminders'), () => HttpResponse.json([reminder()])),
      http.patch(url('/devices/:id/reminders/:rid'), () => apiError(500, 'boom')),
    )
    const { user } = renderApp('/boxes/d-jeanne/reminders')
    const toggle = await screen.findByRole('switch')
    await user.click(toggle)
    expect(await screen.findByRole('alert')).toHaveTextContent('Une erreur est survenue')
    expect(screen.getByRole('switch')).toBeChecked()
  })
})
