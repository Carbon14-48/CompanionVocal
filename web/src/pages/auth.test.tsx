import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { getToken } from '../api'
import { currentPath, renderApp } from '../test/render'
import { apiError, server, url, user as camille } from '../test/server'

const token = (u = camille) => ({ access_token: 'new-token', token_type: 'bearer', user: u })

describe('login / register', () => {
  it('sends visitors without a session to the login page', async () => {
    renderApp('/boxes/d-jeanne/messages', { signedIn: false })
    expect(await screen.findByRole('heading', { name: 'Connexion' })).toBeInTheDocument()
    expect(currentPath()).toBe('/login')
  })

  it('shows a translated error for wrong credentials', async () => {
    server.use(http.post(url('/auth/login'), () => apiError(401, 'invalid_credentials')))
    const { user } = renderApp('/login', { signedIn: false })
    await user.type(screen.getByLabelText('Adresse e-mail'), 'camille@example.com')
    await user.type(screen.getByLabelText('Mot de passe'), 'mauvais-mdp')
    await user.click(screen.getByRole('button', { name: 'Se connecter' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Adresse e-mail ou mot de passe incorrect.',
    )
    expect(getToken()).toBeNull()
  })

  it('logs in and opens the first box', async () => {
    server.use(http.post(url('/auth/login'), () => HttpResponse.json(token())))
    const { user } = renderApp('/login', { signedIn: false })
    await user.type(screen.getByLabelText('Adresse e-mail'), 'camille@example.com')
    await user.type(screen.getByLabelText('Mot de passe'), 'motdepasse1')
    await user.click(screen.getByRole('button', { name: 'Se connecter' }))
    expect(await screen.findByRole('heading', { name: 'Messages à Jeanne' })).toBeInTheDocument()
    expect(currentPath()).toBe('/boxes/d-jeanne/messages')
    expect(getToken()).toBe('new-token')
  })

  it('validates the registration form before calling the server', async () => {
    let called = false
    server.use(
      http.post(url('/auth/register'), () => {
        called = true
        return HttpResponse.json(token(), { status: 201 })
      }),
    )
    const { user } = renderApp('/register', { signedIn: false })
    await user.type(screen.getByLabelText('Adresse e-mail'), 'pas-un-email')
    await user.type(screen.getByLabelText('Mot de passe'), 'court')
    await user.click(screen.getByRole('button', { name: 'Créer mon compte' }))
    expect(screen.getByText('Ce champ est obligatoire.')).toBeInTheDocument()
    expect(screen.getByText('Adresse e-mail invalide.')).toBeInTheDocument()
    expect(screen.getByText('Le mot de passe doit faire au moins 8 caractères.')).toBeInTheDocument()
    expect(screen.getByLabelText('Mot de passe')).toHaveAttribute('aria-invalid', 'true')
    expect(called).toBe(false)
  })

  it('registers then asks to link a box', async () => {
    let body: unknown
    server.use(
      http.post(url('/auth/register'), async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(token(), { status: 201 })
      }),
      http.get(url('/devices'), () => HttpResponse.json([])),
    )
    const { user } = renderApp('/register', { signedIn: false })
    await user.type(screen.getByLabelText('Votre prénom'), ' Camille ')
    await user.type(screen.getByLabelText('Adresse e-mail'), 'camille@example.com')
    await user.type(screen.getByLabelText('Mot de passe'), 'motdepasse1')
    await user.click(screen.getByRole('button', { name: 'Créer mon compte' }))
    expect(await screen.findByRole('heading', { name: 'Associer un boîtier' })).toBeInTheDocument()
    expect(body).toEqual({
      email: 'camille@example.com',
      password: 'motdepasse1',
      display_name: 'Camille',
    })
  })

  it('shows "email taken" from the server', async () => {
    server.use(http.post(url('/auth/register'), () => apiError(409, 'email_taken')))
    const { user } = renderApp('/register', { signedIn: false })
    await user.type(screen.getByLabelText('Votre prénom'), 'Camille')
    await user.type(screen.getByLabelText('Adresse e-mail'), 'camille@example.com')
    await user.type(screen.getByLabelText('Mot de passe'), 'motdepasse1')
    await user.click(screen.getByRole('button', { name: 'Créer mon compte' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Un compte existe déjà')
  })

  it('logs out when the saved session is no longer valid', async () => {
    server.use(http.get(url('/auth/me'), () => apiError(401, 'invalid_token')))
    renderApp('/')
    expect(await screen.findByRole('heading', { name: 'Connexion' })).toBeInTheDocument()
    expect(getToken()).toBeNull()
  })

  it('logs out with the button', async () => {
    const { user } = renderApp('/')
    await screen.findByRole('heading', { name: 'Messages à Jeanne' })
    await user.click(screen.getByRole('button', { name: 'Se déconnecter' }))
    await waitFor(() => expect(currentPath()).toBe('/login'))
    expect(getToken()).toBeNull()
  })
})
