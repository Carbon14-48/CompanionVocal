import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import type { Alert, Device, DeviceSettings, Message, Reminder, User } from '../api'

export const user: User = { id: 'u-camille', email: 'camille@example.com', display_name: 'Camille' }

export const device: Device = {
  id: 'd-jeanne',
  name: 'Boîtier de Jeanne',
  senior_first_name: 'Jeanne',
  pairing_code: 'K7PM2Q',
  role: 'owner',
  online: true,
  unacknowledged_alerts: 0,
}

export const settings: DeviceSettings = {
  sleep_start: '22:00:00',
  sleep_end: '07:00:00',
  inactivity_threshold_hours: 12,
  max_initiatives_per_day: 6,
  tts_speed: 0.9,
}

export function message(over: Partial<Message> = {}): Message {
  return {
    id: 'm1',
    device_id: device.id,
    author_id: user.id,
    author_name: 'Camille',
    text: 'Bonjour Mamie',
    status: 'sent',
    created_at: '2026-12-13T09:00:00Z',
    delivered_at: null,
    read_at: null,
    ...over,
  }
}

export function reminder(over: Partial<Reminder> = {}): Reminder {
  return {
    id: 'r1',
    device_id: device.id,
    author_id: user.id,
    label: 'Cachet',
    at_time: '12:00:00',
    days: [0, 1, 2, 3, 4, 5, 6],
    on_date: null,
    active: true,
    created_at: '2026-12-13T09:00:00Z',
    ...over,
  }
}

export function alert(over: Partial<Alert> = {}): Alert {
  return {
    id: 'a1',
    device_id: device.id,
    kind: 'emergency',
    text: 'Je suis tombée',
    created_at: '2026-12-13T09:00:00Z',
    acknowledged_by: null,
    acknowledged_by_name: null,
    acknowledged_at: null,
    ...over,
  }
}

const API = 'http://localhost:3000/api'
export const url = (path: string) => `${API}${path}`

/** Default handlers: a signed-in relative with one box and nothing in it. */
export const defaultHandlers = [
  http.get(url('/auth/me'), () => HttpResponse.json(user)),
  http.get(url('/devices'), () => HttpResponse.json([device])),
  http.get(url('/devices/:id/messages'), () => HttpResponse.json([])),
  http.get(url('/devices/:id/reminders'), () => HttpResponse.json([])),
  http.get(url('/devices/:id/alerts'), () => HttpResponse.json([])),
  http.get(url('/devices/:id/settings'), () => HttpResponse.json(settings)),
]

export const server = setupServer(...defaultHandlers)

export const apiError = (status: number, code: string) => HttpResponse.json({ code }, { status })
