import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { LANGUAGES } from '../i18n'

// Each language is named in itself, so it is recognisable whatever the current language.
const LANGUAGE_NAMES = { fr: 'Français', en: 'English' } as const

export function LanguageSwitch() {
  const { t, i18n } = useTranslation()
  const current = i18n.resolvedLanguage
  return (
    <div className="lang-switch" role="group" aria-label={t('app.language')}>
      {LANGUAGES.map((lng) => (
        <button
          key={lng}
          type="button"
          lang={lng}
          aria-label={LANGUAGE_NAMES[lng]}
          aria-pressed={current === lng}
          onClick={() => void i18n.changeLanguage(lng)}
        >
          {lng.toUpperCase()}
        </button>
      ))}
    </div>
  )
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  hint?: ReactNode
  error?: string | null
}

export function Field({ label, hint, error, id, ...input }: FieldProps) {
  const auto = useId()
  const inputId = id ?? auto
  const hintId = hint ? `${inputId}-hint` : undefined
  const errorId = error ? `${inputId}-error` : undefined
  return (
    <div className={`field${error ? ' field--error' : ''}`}>
      <label htmlFor={inputId}>{label}</label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
        {...input}
      />
      {hint && (
        <p className="field__hint" id={hintId}>
          {hint}
        </p>
      )}
      {error && (
        <p className="field__error" id={errorId}>
          {error}
        </p>
      )}
    </div>
  )
}

export function Loading() {
  const { t } = useTranslation()
  return (
    <p className="loading" role="status">
      <span className="spinner" aria-hidden="true" />
      {t('app.loading')}
    </p>
  )
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="note note--error" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="btn btn--ghost btn--small" onClick={onRetry}>
          {t('app.retry')}
        </button>
      )}
    </div>
  )
}

export function Icon({ name }: { name: 'send' | 'check' | 'checks' | 'clock' | 'bell' | 'alert' | 'trash' | 'edit' | 'logout' }) {
  const paths: Record<typeof name, ReactNode> = {
    send: <path d="M4 12 20 4l-6 16-3-7-7-1Z" />,
    check: <path d="m5 12 4 4 10-10" />,
    checks: (
      <>
        <path d="m2 12 4 4 10-10" />
        <path d="m10 15 1 1 10-10" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 8v4l3 2" />
      </>
    ),
    bell: (
      <>
        <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4Z" />
        <path d="M10 20a2 2 0 0 0 4 0" />
      </>
    ),
    alert: (
      <>
        <path d="M12 3 2 20h20Z" />
        <path d="M12 10v4M12 17v.5" />
      </>
    ),
    trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
    edit: <path d="M4 20h4L19 9l-4-4L4 16Z" />,
    logout: <path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" />,
  }
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}
