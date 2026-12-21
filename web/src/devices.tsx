import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { api, type ApiError, type Device } from './api'
import { useLiveEvent } from './live'

interface DevicesState {
  devices: Device[]
  loading: boolean
  error: ApiError | null
  reload: () => Promise<void>
  add: (device: Device) => void
  remove: (id: string) => void
}

const DevicesContext = createContext<DevicesState | null>(null)

export function DevicesProvider({ children }: { children: ReactNode }) {
  const [devices, setDevices] = useState<Device[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ApiError | null>(null)

  const reload = useCallback(async () => {
    try {
      setDevices(await api.devices())
      setError(null)
    } catch (e) {
      setError(e as ApiError)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const patch = (id: string, change: (d: Device) => Partial<Device>) =>
    setDevices((list) => list.map((d) => (d.id === id ? { ...d, ...change(d) } : d)))

  useLiveEvent((event) => {
    switch (event.type) {
      case 'box_status':
        patch(event.device_id, () => ({ online: event.online }))
        break
      case 'alert':
        patch(event.alert.device_id, (d) => ({ unacknowledged_alerts: d.unacknowledged_alerts + 1 }))
        break
      case 'alert_ack':
        patch(event.alert.device_id, (d) => ({
          unacknowledged_alerts: Math.max(0, d.unacknowledged_alerts - 1),
        }))
        break
    }
  })

  const add = useCallback(
    (device: Device) => setDevices((list) => [...list.filter((d) => d.id !== device.id), device]),
    [],
  )
  const remove = useCallback(
    (id: string) => setDevices((list) => list.filter((d) => d.id !== id)),
    [],
  )

  const value = useMemo(
    () => ({ devices, loading, error, reload, add, remove }),
    [devices, loading, error, reload, add, remove],
  )
  return <DevicesContext.Provider value={value}>{children}</DevicesContext.Provider>
}

export function useDevices(): DevicesState {
  const ctx = useContext(DevicesContext)
  if (!ctx) throw new Error('useDevices must be used inside <DevicesProvider>')
  return ctx
}
