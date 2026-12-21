import { act } from '@testing-library/react'
import type { LiveEvent } from '../live'

/** Minimal stand-in for the browser WebSocket, driven by the tests. */
export class FakeWebSocket {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSING = 2
  static readonly CLOSED = 3
  static instances: FakeWebSocket[] = []

  static reset() {
    FakeWebSocket.instances = []
  }

  /** The most recent socket, opened if needed. */
  static latest(): FakeWebSocket {
    const ws = FakeWebSocket.instances.at(-1)
    if (!ws) throw new Error('no WebSocket was opened')
    return ws
  }

  readyState = FakeWebSocket.CONNECTING
  sent: string[] = []
  onopen: ((ev: Event) => void) | null = null
  onmessage: ((ev: MessageEvent) => void) | null = null
  onclose: ((ev: CloseEvent) => void) | null = null
  onerror: ((ev: Event) => void) | null = null

  readonly url: string

  constructor(url: string) {
    this.url = url
    FakeWebSocket.instances.push(this)
  }

  send(data: string) {
    this.sent.push(data)
  }

  close() {
    if (this.readyState === FakeWebSocket.CLOSED) return
    this.readyState = FakeWebSocket.CLOSED
    this.onclose?.({ code: 1000 } as CloseEvent)
  }

  open() {
    act(() => {
      this.readyState = FakeWebSocket.OPEN
      this.onopen?.(new Event('open'))
    })
  }

  emit(event: LiveEvent) {
    act(() => {
      this.onmessage?.({ data: JSON.stringify(event) } as MessageEvent)
    })
  }

  serverClose(code: number) {
    act(() => {
      this.readyState = FakeWebSocket.CLOSED
      this.onclose?.({ code } as CloseEvent)
    })
  }
}
