// Small typed client for the relay API (FastAPI). Errors come back as stable codes
// ({"code": "..."}) that are translated with the `errors.*` keys.

export type Role = 'owner' | 'member'
export type MessageStatus = 'sent' | 'delivered' | 'read'
export type AlertKind = 'emergency' | 'inactivity' | 'other'

export interface User {
  id: string
  email: string
  display_name: string
}

export interface TokenResponse {
  access_token: string
  token_type: 'bearer'
  user: User
}

export interface Device {
  id: string
  name: string
  senior_first_name: string
  pairing_code: string
  role: Role
  online: boolean
  unacknowledged_alerts: number
}

export interface Message {
  id: string
  device_id: string
  author_id: string | null
  author_name: string | null
  text: string
  status: MessageStatus
  created_at: string
  delivered_at: string | null
  read_at: string | null
}

export interface ReminderInput {
  label: string
  at_time: string // "HH:MM"
  days: number[] // 0 = Monday … 6 = Sunday
  on_date: string | null // "YYYY-MM-DD"
  active: boolean
}

export interface Reminder extends ReminderInput {
  id: string
  device_id: string
  author_id: string | null
  created_at: string
}

export interface DeviceSettings {
  sleep_start: string
  sleep_end: string
  inactivity_threshold_hours: number
  max_initiatives_per_day: number
  tts_speed: number
  updated_at?: string | null
}

export interface Alert {
  id: string
  device_id: string
  kind: AlertKind
  text: string
  created_at: string
  acknowledged_by: string | null
  acknowledged_by_name: string | null
  acknowledged_at: string | null
}

export interface FieldError {
  loc: string[]
  type: string
  msg: string
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fields: FieldError[]

  constructor(status: number, code: string, fields: FieldError[] = []) {
    super(code)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

export const TOKEN_STORAGE_KEY = 'compagnon.token'
/** Fired on window when the server says the session is no longer valid. */
export const SESSION_EXPIRED_EVENT = 'compagnon:session-expired'

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token)
    else localStorage.removeItem(TOKEN_STORAGE_KEY)
  } catch {
    // storage unavailable (private mode): the session lasts until the tab is closed
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  let response: Response
  try {
    response = await fetch(new URL(`/api${path}`, window.location.origin), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'network')
  }

  if (response.status === 204) return undefined as T
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const payload = (data ?? {}) as { code?: string; fields?: FieldError[] }
    const error = new ApiError(response.status, payload.code ?? 'generic', payload.fields ?? [])
    if (response.status === 401 && token && path !== '/auth/login') {
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: error.code }))
    }
    throw error
  }
  return data as T
}

const d = (id: string) => `/devices/${encodeURIComponent(id)}`

export const api = {
  register: (email: string, password: string, display_name: string) =>
    request<TokenResponse>('POST', '/auth/register', { email, password, display_name }),
  login: (email: string, password: string) =>
    request<TokenResponse>('POST', '/auth/login', { email, password }),
  me: () => request<User>('GET', '/auth/me'),

  devices: () => request<Device[]>('GET', '/devices'),
  device: (id: string) => request<Device>('GET', d(id)),
  link: (pairing_code: string) => request<Device>('POST', '/devices/link', { pairing_code }),
  unlink: (id: string) => request<void>('DELETE', `${d(id)}/link`),
  eraseData: (id: string) => request<void>('DELETE', `${d(id)}/data`),

  messages: (id: string) => request<Message[]>('GET', `${d(id)}/messages`),
  sendMessage: (id: string, text: string) =>
    request<Message>('POST', `${d(id)}/messages`, { text }),

  reminders: (id: string) => request<Reminder[]>('GET', `${d(id)}/reminders`),
  createReminder: (id: string, input: ReminderInput) =>
    request<Reminder>('POST', `${d(id)}/reminders`, input),
  updateReminder: (id: string, rid: string, patch: Partial<ReminderInput>) =>
    request<Reminder>('PATCH', `${d(id)}/reminders/${encodeURIComponent(rid)}`, patch),
  deleteReminder: (id: string, rid: string) =>
    request<void>('DELETE', `${d(id)}/reminders/${encodeURIComponent(rid)}`),

  settings: (id: string) => request<DeviceSettings>('GET', `${d(id)}/settings`),
  saveSettings: (id: string, s: DeviceSettings) =>
    request<DeviceSettings>('PUT', `${d(id)}/settings`, s),

  alerts: (id: string) => request<Alert[]>('GET', `${d(id)}/alerts`),
  ackAlert: (id: string, aid: string) =>
    request<Alert>('POST', `${d(id)}/alerts/${encodeURIComponent(aid)}/ack`),
}

export type Api = typeof api
