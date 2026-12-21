import { useTranslation } from 'react-i18next'
import { Link, NavLink, Navigate, Outlet, useNavigate, useParams } from 'react-router-dom'
import type { Device } from '../api'
import { useAuth } from '../auth'
import { useDevices } from '../devices'
import { errorMessage } from '../format'
import { useLive } from '../live'
import { ErrorNote, Icon, LanguageSwitch, Loading } from './ui'

/** Top bar + page frame for signed-in relatives. */
export function Shell() {
  const { t } = useTranslation()
  const { user, logout } = useAuth()
  const { connected } = useLive()
  return (
    <div className="shell">
      <a className="skip" href="#main">
        {t('app.skip')}
      </a>
      <header className="topbar">
        <Link to="/" className="brand">
          <span className="brand__mark" aria-hidden="true" />
          <span>
            {t('app.name')}
            <small>{t('app.tagline')}</small>
          </span>
        </Link>
        <div className="topbar__right">
          <span
            className={`live-dot${connected ? ' live-dot--on' : ''}`}
            title={connected ? t('app.liveOn') : t('app.liveOff')}
            aria-label={connected ? t('app.liveOn') : t('app.liveOff')}
            role="img"
          />
          <LanguageSwitch />
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={() => logout()}
            aria-label={t('app.logout')}
            title={user?.email}
          >
            <Icon name="logout" />
            <span className="hide-narrow">{t('app.logout')}</span>
          </button>
        </div>
      </header>
      <main id="main" className="content">
        <Outlet />
      </main>
    </div>
  )
}

/** "/" -> first linked box, or the link page when there is none. */
export function Home() {
  const { t } = useTranslation()
  const { devices, loading, error, reload } = useDevices()
  if (loading) return <Loading />
  if (error) return <ErrorNote message={errorMessage(error, t)} onRetry={() => void reload()} />
  if (devices.length === 0) return <Navigate to="/link" replace />
  return <Navigate to={`/boxes/${devices[0].id}/messages`} replace />
}

export function useCurrentDevice(): Device {
  const { deviceId } = useParams()
  const { devices } = useDevices()
  const device = devices.find((d) => d.id === deviceId)
  if (!device) throw new Error('useCurrentDevice used outside a loaded device route')
  return device
}

export function DeviceLayout() {
  const { t } = useTranslation()
  const { deviceId } = useParams()
  const navigate = useNavigate()
  const { devices, loading, error, reload } = useDevices()

  if (loading) return <Loading />
  if (error) return <ErrorNote message={errorMessage(error, t)} onRetry={() => void reload()} />
  const device = devices.find((d) => d.id === deviceId)
  if (!device) return <Navigate to="/" replace />

  const tabs = [
    { to: 'messages', label: t('nav.messages') },
    { to: 'reminders', label: t('nav.reminders') },
    { to: 'alerts', label: t('nav.alerts'), badge: device.unacknowledged_alerts },
    { to: 'settings', label: t('nav.settings') },
  ]

  return (
    <div className="device">
      <div className="device__head">
        <div className="device__title">
          {devices.length > 1 ? (
            <label className="device__select">
              <span className="sr-only">{t('nav.boxes')}</span>
              <select
                value={device.id}
                onChange={(e) => navigate(`/boxes/${e.target.value}/messages`)}
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <h1 className="device__name">{device.name}</h1>
          )}
          <span className={`status ${device.online ? 'status--on' : 'status--off'}`} data-testid="box-status">
            <span className="status__dot" aria-hidden="true" />
            {device.online ? t('device.online') : t('device.offline')}
          </span>
        </div>
        <Link to="/link" className="btn btn--ghost btn--small">
          + <span className="hide-narrow">{t('nav.addBox')}</span>
        </Link>
      </div>

      {device.unacknowledged_alerts > 0 && (
        <div className="banner" role="alert">
          <Icon name="alert" />
          <span>{t('banner.alert', { count: device.unacknowledged_alerts })}</span>
          <Link to={`/boxes/${device.id}/alerts`} className="banner__link">
            {t('banner.see')}
          </Link>
        </div>
      )}

      <nav className="tabs" aria-label={device.name}>
        {tabs.map((tab) => (
          <NavLink key={tab.to} to={tab.to} className="tab">
            {tab.label}
            {tab.badge ? (
              <span className="badge" aria-label={`(${tab.badge})`}>
                {tab.badge}
              </span>
            ) : null}
          </NavLink>
        ))}
      </nav>

      {/* key: each box gets fresh page state when switching boxes */}
      <Outlet key={device.id} />
    </div>
  )
}
