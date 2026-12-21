import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LANGUAGE_STORAGE_KEY } from './i18n'
import { renderApp } from './test/render'

describe('language switch', () => {
  it('is French by default and switches to English', async () => {
    const { user } = renderApp('/boxes/d-jeanne/messages')
    expect(await screen.findByRole('heading', { name: 'Messages à Jeanne' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('fr')
    expect(screen.getByRole('button', { name: 'Français' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'English' }))
    expect(screen.getByRole('heading', { name: 'Messages to Jeanne' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Reminders' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement.lang).toBe('en')
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en')
  })

  it('is available on the login page too', async () => {
    const { user } = renderApp('/login', { signedIn: false })
    await user.click(await screen.findByRole('button', { name: 'English' }))
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email address')).toBeInTheDocument()
  })
})
