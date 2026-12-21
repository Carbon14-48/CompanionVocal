import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { ErrorNote, Field, LanguageSwitch } from '../components/ui'
import { errorMessage } from '../format'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function AuthFrame({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="auth">
      <header className="auth__top">
        <span className="brand">
          <span className="brand__mark" aria-hidden="true" />
          {t('app.name')}
        </span>
        <LanguageSwitch />
      </header>
      <main className="auth__card" id="main">
        <p className="eyebrow">{t('app.tagline')}</p>
        <h1>{title}</h1>
        <p className="lead">{intro}</p>
        {children}
      </main>
    </div>
  )
}

export function LoginPage() {
  const { t } = useTranslation()
  const { login, expired } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(expired ? errorMessage({ code: expired }, t) : null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await login(email.trim(), password)
      navigate('/', { replace: true })
    } catch (err) {
      setError(errorMessage(err, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthFrame title={t('auth.loginTitle')} intro={t('auth.loginIntro')}>
      <form onSubmit={submit} className="stack" noValidate>
        {error && <ErrorNote message={error} />}
        <Field
          label={t('auth.email')}
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          label={t('auth.password')}
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button className="btn btn--primary btn--block" disabled={busy || !email || !password}>
          {t('auth.login')}
        </button>
      </form>
      <p className="auth__switch">
        {t('auth.noAccount')} <Link to="/register">{t('auth.toRegister')}</Link>
      </p>
    </AuthFrame>
  )
}

export function RegisterPage() {
  const { t } = useTranslation()
  const { register } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const fieldErrors = {
    name: form.name.trim() ? null : t('errors.required'),
    email: EMAIL_RE.test(form.email.trim()) ? null : t('errors.emailInvalid'),
    password: form.password.length >= 8 ? null : t('errors.passwordShort'),
  }
  const valid = !fieldErrors.name && !fieldErrors.email && !fieldErrors.password
  const show = (key: keyof typeof fieldErrors) => (touched ? fieldErrors[key] : null)
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (!valid) return
    setBusy(true)
    setError(null)
    try {
      await register(form.email.trim(), form.password, form.name.trim())
      navigate('/link', { replace: true })
    } catch (err) {
      setError(errorMessage(err, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthFrame title={t('auth.registerTitle')} intro={t('auth.registerIntro')}>
      <form onSubmit={submit} className="stack" noValidate>
        {error && <ErrorNote message={error} />}
        <Field
          label={t('auth.displayName')}
          hint={t('auth.displayNameHint')}
          autoComplete="given-name"
          maxLength={80}
          value={form.name}
          onChange={set('name')}
          error={show('name')}
        />
        <Field
          label={t('auth.email')}
          type="email"
          autoComplete="email"
          value={form.email}
          onChange={set('email')}
          error={show('email')}
        />
        <Field
          label={t('auth.password')}
          hint={t('auth.passwordHint')}
          type="password"
          autoComplete="new-password"
          value={form.password}
          onChange={set('password')}
          error={show('password')}
        />
        <button className="btn btn--primary btn--block" disabled={busy}>
          {t('auth.register')}
        </button>
      </form>
      <p className="auth__switch">
        {t('auth.haveAccount')} <Link to="/login">{t('auth.toLogin')}</Link>
      </p>
    </AuthFrame>
  )
}
