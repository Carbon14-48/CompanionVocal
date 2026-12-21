import type { TFunction } from 'i18next'
import type { ApiError, Reminder } from './api'

/** "12:00:00" -> "12:00" */
export function hhmm(time: string): string {
  return time.slice(0, 5)
}

export function formatTime(iso: string, lang: string): string {
  return new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

export function formatDateTime(iso: string, lang: string): string {
  return new Intl.DateTimeFormat(lang, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}

/** "2027-01-05" (a calendar date, no time zone) -> "mardi 5 janvier 2027" */
export function formatDate(isoDate: string, lang: string): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Intl.DateTimeFormat(lang, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(y, m - 1, d))
}

export function reminderSchedule(r: Pick<Reminder, 'at_time' | 'days' | 'on_date'>, t: TFunction, lang: string): string {
  const time = hhmm(r.at_time)
  if (r.on_date) return t('reminders.scheduleOnce', { date: formatDate(r.on_date, lang), time })
  if (r.days.length === 7) return t('reminders.scheduleEveryDay', { time })
  const names = t('days.long', { returnObjects: true }) as string[]
  const list = new Intl.ListFormat(lang, { style: 'long', type: 'conjunction' }).format(
    r.days.map((d) => names[d]),
  )
  return t('reminders.scheduleDays', { days: list.charAt(0).toUpperCase() + list.slice(1), time })
}

/** Translated message for an error thrown by the API client. */
export function errorMessage(error: unknown, t: TFunction): string {
  const code = (error as ApiError | undefined)?.code
  if (code && t(`errors.${code}`, { defaultValue: '' })) return t(`errors.${code}`)
  return t('errors.generic')
}
