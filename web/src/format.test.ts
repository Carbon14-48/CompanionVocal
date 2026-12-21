import { describe, expect, it } from 'vitest'
import { ApiError } from './api'
import { errorMessage, formatDate, hhmm, reminderSchedule } from './format'
import i18n from './i18n'

describe('format', () => {
  it('hhmm drops seconds', () => {
    expect(hhmm('12:05:00')).toBe('12:05')
    expect(hhmm('08:30')).toBe('08:30')
  })

  it('formats calendar dates without time-zone shifts', () => {
    expect(formatDate('2027-01-05', 'fr')).toBe('mardi 5 janvier 2027')
    expect(formatDate('2027-01-05', 'en')).toBe('Tuesday, January 5, 2027')
  })

  describe('reminderSchedule', () => {
    it('every day', async () => {
      const r = { at_time: '12:00:00', days: [0, 1, 2, 3, 4, 5, 6], on_date: null }
      expect(reminderSchedule(r, i18n.getFixedT('fr'), 'fr')).toBe('Tous les jours à 12:00')
      expect(reminderSchedule(r, i18n.getFixedT('en'), 'en')).toBe('Every day at 12:00')
    })

    it('some days', () => {
      const r = { at_time: '08:30:00', days: [0, 2, 4], on_date: null }
      expect(reminderSchedule(r, i18n.getFixedT('fr'), 'fr')).toBe('Lundi, mercredi et vendredi à 08:30')
      expect(reminderSchedule(r, i18n.getFixedT('en'), 'en')).toBe(
        'Monday, Wednesday, and Friday at 08:30',
      )
    })

    it('one-off', () => {
      const r = { at_time: '15:00:00', days: [], on_date: '2027-01-05' }
      expect(reminderSchedule(r, i18n.getFixedT('fr'), 'fr')).toBe('Le mardi 5 janvier 2027 à 15:00')
    })
  })

  describe('errorMessage', () => {
    it('translates known codes', () => {
      expect(errorMessage(new ApiError(409, 'email_taken'), i18n.getFixedT('fr'))).toBe(
        'Un compte existe déjà avec cette adresse e-mail.',
      )
      expect(errorMessage(new ApiError(409, 'email_taken'), i18n.getFixedT('en'))).toBe(
        'An account already exists with this email address.',
      )
    })

    it('falls back to a generic message', () => {
      const t = i18n.getFixedT('fr')
      expect(errorMessage(new ApiError(500, 'something_new'), t)).toBe(t('errors.generic'))
      expect(errorMessage(new Error('boom'), t)).toBe(t('errors.generic'))
    })
  })
})
