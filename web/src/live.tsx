// Live updates from the relay (/ws/proche): message status, new messages, alerts, box online.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { Alert, Message } from './api'

export type LiveEvent =
  | { type: 'message_new'; message: Message }
  | { type: 'message_status'; message: Message }
  | { type: 'alert'; alert: Alert }
  | { type: 'alert_ack'; alert: Alert }
  | { type: 'box_status'; device_id: string; online: boolean }

export type Listener = (event: LiveEvent) => void

export interface Live {
  connected: boolean
  subscribe: (listener: Listener) => () => void
}

const noop: Live = { connected: false, subscribe: () => () => {} }
export const LiveContext = createContext<Live>(noop)

export function liveUrl(token: string, location: Location = window.location): string {
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
  return `${scheme}://${location.host}/ws/proche?token=${encodeURIComponent(token)}`
}

const CLOSE_UNAUTHORIZED = 4401

export function LiveProvider({
  token,
  onUnauthorized,
  children,
}: {
  token: string
  onUnauthorized?: () => void
  children: ReactNode
}) {
  const listeners = useRef(new Set<Listener>())
  const [connected, setConnected] = useState(false)
  const unauthorized = useRef(onUnauthorized)
  useEffect(() => {
    unauthorized.current = onUnauthorized
  }, [onUnauthorized])

  useEffect(() => {
    let socket: WebSocket | null = null
    let retry: ReturnType<typeof setTimeout> | undefined
    let ping: ReturnType<typeof setInterval> | undefined
    let attempt = 0
    let stopped = false

    const connect = () => {
      socket = new WebSocket(liveUrl(token))
      socket.onopen = () => {
        attempt = 0
        setConnected(true)
        ping = setInterval(() => socket?.readyState === WebSocket.OPEN && socket.send('ping'), 25_000)
      }
      socket.onmessage = (msg) => {
        if (msg.data === 'pong') return
        let event: LiveEvent
        try {
          event = JSON.parse(msg.data as string) as LiveEvent
        } catch {
          return
        }
        listeners.current.forEach((listener) => listener(event))
      }
      socket.onclose = (ev) => {
        clearInterval(ping)
        setConnected(false)
        if (stopped) return
        if (ev.code === CLOSE_UNAUTHORIZED) {
          unauthorized.current?.()
          return
        }
        const delay = Math.min(1000 * 2 ** attempt, 15_000)
        attempt += 1
        retry = setTimeout(connect, delay)
      }
    }
    connect()

    return () => {
      stopped = true
      clearTimeout(retry)
      clearInterval(ping)
      socket?.close()
    }
  }, [token])

  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener)
    return () => {
      listeners.current.delete(listener)
    }
  }, [])
  const value = useMemo(() => ({ connected, subscribe }), [connected, subscribe])
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>
}

export function useLive(): Live {
  return useContext(LiveContext)
}

/** Calls `handler` for every live event while the component is mounted. */
export function useLiveEvent(handler: Listener): void {
  const { subscribe } = useLive()
  const latest = useRef(handler)
  useEffect(() => {
    latest.current = handler
  }, [handler])
  useEffect(() => subscribe((event) => latest.current(event)), [subscribe])
}
