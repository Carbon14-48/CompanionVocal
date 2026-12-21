import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api, type Alert } from '../api'
import { useCurrentDevice } from '../components/Shell'
import { ErrorNote, Icon, Loading } from '../components/ui'
import { errorMessage, formatDateTime, formatTime } from '../format'
import { useLiveEvent } from '../live'

export function AlertsPage() {
  const { t, i18n } = useTranslation()
  const device = useCurrentDevice()
  const [alerts, setAlerts] = useState<Alert[] | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setAlerts(await api.alerts(device.id))
    } catch (e) {
      setLoadError(e)
    }
  }, [device.id])

  useEffect(() => {
    void load()
  }, [load])

  const replace = (alert: Alert) =>
    setAlerts((list) => (list ? list.map((a) => (a.id === alert.id ? alert : a)) : list))

  useLiveEvent((event) => {
    if (event.type === 'alert' && event.alert.device_id === device.id) {
      setAlerts((list) => (list ? [event.alert, ...list.filter((a) => a.id !== event.alert.id)] : list))
    }
    if (event.type === 'alert_ack' && event.alert.device_id === device.id) replace(event.alert)
  })

  const ack = async (alert: Alert) => {
    setActionError(null)
    try {
      replace(await api.ackAlert(device.id, alert.id))
    } catch (err) {
      setActionError(errorMessage(err, t))
    }
  }

  return (
    <section className="panel" aria-labelledby="alerts-title">
      <h2 id="alerts-title">{t('alerts.title')}</h2>
      <p className="lead">{t('alerts.intro', { name: device.senior_first_name })}</p>
      <p className="note note--warn">{t('alerts.call15')}</p>
      {actionError && <ErrorNote message={actionError} />}
      {loadError ? (
        <ErrorNote message={errorMessage(loadError, t)} onRetry={() => {
            setLoadError(null)
            void load()
          }} />
      ) : alerts === null ? (
        <Loading />
      ) : alerts.length === 0 ? (
        <p className="empty">{t('alerts.empty')}</p>
      ) : (
        <ul className="cards">
          {alerts.map((a) => {
            const pending = !a.acknowledged_at
            return (
              <li
                key={a.id}
                className={`card alert alert--${a.kind}${pending ? ' alert--pending' : ''}`}
                data-testid="alert"
              >
                <div className="alert__head">
                  <Icon name={a.kind === 'emergency' ? 'alert' : 'bell'} />
                  <strong>{t(`alerts.kind.${a.kind}`)}</strong>
                  <time dateTime={a.created_at}>{formatDateTime(a.created_at, i18n.language)}</time>
                </div>
                {a.text && <p className="alert__text">{a.text}</p>}
                {pending ? (
                  <button type="button" className="btn btn--primary" onClick={() => void ack(a)}>
                    {t('alerts.ack')}
                  </button>
                ) : (
                  <p className="alert__ack">
                    <Icon name="check" />
                    {t('alerts.ackBy', {
                      name: a.acknowledged_by_name ?? '—',
                      time: formatTime(a.acknowledged_at!, i18n.language),
                    })}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
