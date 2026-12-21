import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { api, type DeviceSettings } from '../api'
import { useCurrentDevice } from '../components/Shell'
import { ErrorNote, Field, Loading } from '../components/ui'
import { useDevices } from '../devices'
import { errorMessage, hhmm } from '../format'

export const LIMITS = {
  inactivity_threshold_hours: [1, 72],
  max_initiatives_per_day: [0, 20],
  tts_speed: [0.5, 1.5],
} as const

export function validateSettings(s: DeviceSettings) {
  const out = (key: keyof typeof LIMITS) => {
    const [min, max] = LIMITS[key]
    const v = s[key]
    return Number.isFinite(v) && v >= min && v <= max ? null : { min, max }
  }
  return {
    sleep: hhmm(s.sleep_start) === hhmm(s.sleep_end) ? 'same' : null,
    inactivity_threshold_hours: out('inactivity_threshold_hours'),
    max_initiatives_per_day: out('max_initiatives_per_day'),
    tts_speed: out('tts_speed'),
  }
}

export function SettingsPage() {
  const { t } = useTranslation()
  const device = useCurrentDevice()
  const { remove } = useDevices()
  const navigate = useNavigate()
  const [form, setForm] = useState<DeviceSettings | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    api
      .settings(device.id)
      .then((s) => {
        if (!cancelled) setForm({ ...s, sleep_start: hhmm(s.sleep_start), sleep_end: hhmm(s.sleep_end) })
      })
      .catch((e) => !cancelled && setLoadError(e))
    return () => {
      cancelled = true
    }
  }, [device.id])

  if (loadError) return <ErrorNote message={errorMessage(loadError, t)} />
  if (!form) return <Loading />

  const errors = validateSettings(form)
  const range = (key: keyof typeof LIMITS) => {
    const e = errors[key]
    return e ? t('errors.range', e) : null
  }
  const invalid = Object.values(errors).some(Boolean)
  const name = device.senior_first_name
  const set = <K extends keyof DeviceSettings>(key: K, value: DeviceSettings[K]) => {
    setNotice(null)
    setForm((f) => (f ? { ...f, [key]: value } : f))
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (invalid) return
    setBusy(true)
    setError(null)
    try {
      const saved = await api.saveSettings(device.id, form)
      setForm({ ...saved, sleep_start: hhmm(saved.sleep_start), sleep_end: hhmm(saved.sleep_end) })
      setNotice(t('app.saved'))
    } catch (err) {
      setError(errorMessage(err, t))
    } finally {
      setBusy(false)
    }
  }

  const erase = async () => {
    if (!window.confirm(t('settings.eraseConfirm'))) return
    setError(null)
    try {
      await api.eraseData(device.id)
      setNotice(t('settings.erased'))
    } catch (err) {
      setError(errorMessage(err, t))
    }
  }

  const unlink = async () => {
    if (!window.confirm(t('settings.unlinkConfirm'))) return
    try {
      await api.unlink(device.id)
      remove(device.id)
      navigate('/', { replace: true })
    } catch (err) {
      setError(errorMessage(err, t))
    }
  }

  return (
    <div className="columns">
      <section className="panel" aria-labelledby="settings-title">
        <h2 id="settings-title">{t('settings.title')}</h2>
        <p className="note">{t('settings.consent', { name })}</p>
        <form className="stack" onSubmit={save} noValidate>
          {error && <ErrorNote message={error} />}
          <fieldset className="choice">
            <legend>{t('settings.sleepTitle')}</legend>
            <p className="field__hint">{t('settings.sleepHint')}</p>
            <div className="row">
              <Field
                label={t('settings.sleepStart')}
                type="time"
                value={form.sleep_start}
                onChange={(e) => set('sleep_start', e.target.value)}
              />
              <Field
                label={t('settings.sleepEnd')}
                type="time"
                value={form.sleep_end}
                onChange={(e) => set('sleep_end', e.target.value)}
              />
            </div>
            {errors.sleep && <p className="field__error">{t('errors.sleepSame')}</p>}
          </fieldset>
          <Field
            label={t('settings.inactivity')}
            hint={t('settings.inactivityHint', { name })}
            type="number"
            inputMode="numeric"
            min={1}
            max={72}
            value={Number.isFinite(form.inactivity_threshold_hours) ? form.inactivity_threshold_hours : ''}
            onChange={(e) => set('inactivity_threshold_hours', e.target.valueAsNumber)}
            error={range('inactivity_threshold_hours')}
          />
          <Field
            label={t('settings.initiatives')}
            type="number"
            inputMode="numeric"
            min={0}
            max={20}
            value={Number.isFinite(form.max_initiatives_per_day) ? form.max_initiatives_per_day : ''}
            onChange={(e) => set('max_initiatives_per_day', e.target.valueAsNumber)}
            error={range('max_initiatives_per_day')}
          />
          <div className="field">
            <label htmlFor="tts-speed">
              {t('settings.speed')} <output htmlFor="tts-speed">×{form.tts_speed.toFixed(1)}</output>
            </label>
            <input
              id="tts-speed"
              type="range"
              min={0.5}
              max={1.5}
              step={0.1}
              value={form.tts_speed}
              onChange={(e) => set('tts_speed', Number(e.target.value))}
            />
            <div className="range-labels" aria-hidden="true">
              <span>{t('settings.speedSlow')}</span>
              <span>{t('settings.speedFast')}</span>
            </div>
          </div>
          <div className="row">
            <button className="btn btn--primary" disabled={busy || invalid}>
              {t('app.save')}
            </button>
            {notice && (
              <span className="saved" role="status">
                {notice}
              </span>
            )}
          </div>
        </form>
      </section>

      <section className="panel" aria-labelledby="danger-title">
        <h2 id="danger-title">{t('settings.dangerTitle')}</h2>
        <h3>{t('settings.pairingTitle')}</h3>
        <p className="field__hint">{t('settings.pairingHint')}</p>
        <p className="code" data-testid="pairing-code">
          {device.pairing_code}
        </p>
        <h3>{t('settings.erase')}</h3>
        <p className="field__hint">{t('settings.eraseHint')}</p>
        {device.role === 'owner' ? (
          <button type="button" className="btn btn--danger" onClick={() => void erase()}>
            {t('settings.erase')}
          </button>
        ) : (
          <p className="note">{t('settings.ownerOnly')}</p>
        )}
        <hr />
        <button type="button" className="btn btn--ghost" onClick={() => void unlink()}>
          {t('settings.unlink')}
        </button>
      </section>
    </div>
  )
}
