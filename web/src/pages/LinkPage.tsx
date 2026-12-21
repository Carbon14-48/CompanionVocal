import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { ErrorNote, Field } from '../components/ui'
import { useDevices } from '../devices'
import { errorMessage } from '../format'

export function LinkPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { devices, add } = useDevices()
  const [code, setCode] = useState('')
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const normalized = code.replace(/\s+/g, '').toUpperCase()
  const codeError = normalized.length === 6 ? null : t('errors.codeInvalid')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (codeError) return
    setBusy(true)
    setError(null)
    try {
      const device = await api.link(normalized)
      add(device)
      navigate(`/boxes/${device.id}/messages`)
    } catch (err) {
      setError(errorMessage(err, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel narrow">
      <h1>{t('link.title')}</h1>
      <p className="lead">{t('link.intro')}</p>
      <form onSubmit={submit} className="stack" noValidate>
        {error && <ErrorNote message={error} />}
        <Field
          label={t('link.code')}
          hint={t('link.codeHint')}
          className="input--code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={8}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          error={touched ? codeError : null}
        />
        <button className="btn btn--primary btn--block" disabled={busy}>
          {t('link.submit')}
        </button>
      </form>
      <p className="note">{t('link.privacy')}</p>
      {devices.length > 0 && (
        <p>
          <Link to="/">{t('link.back')}</Link>
        </p>
      )}
    </section>
  )
}
