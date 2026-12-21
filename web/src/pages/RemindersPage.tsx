import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api, type Reminder, type ReminderInput } from '../api'
import { useCurrentDevice } from '../components/Shell'
import { ErrorNote, Field, Icon, Loading } from '../components/ui'
import { errorMessage, hhmm, reminderSchedule } from '../format'

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]

type Mode = 'days' | 'once'

interface FormState {
  label: string
  at_time: string
  mode: Mode
  days: number[]
  on_date: string
}

const EMPTY: FormState = { label: '', at_time: '09:00', mode: 'days', days: ALL_DAYS, on_date: '' }

export function validateReminder(form: FormState) {
  return {
    label: form.label.trim() ? null : 'errors.required',
    at_time: /^\d{2}:\d{2}$/.test(form.at_time) ? null : 'errors.required',
    days: form.mode === 'days' && form.days.length === 0 ? 'errors.chooseDay' : null,
    on_date: form.mode === 'once' && !form.on_date ? 'errors.chooseDate' : null,
  }
}

function toInput(form: FormState, active: boolean): ReminderInput {
  return {
    label: form.label.trim(),
    at_time: form.at_time,
    days: form.mode === 'days' ? [...form.days].sort() : [],
    on_date: form.mode === 'once' ? form.on_date : null,
    active,
  }
}

function fromReminder(r: Reminder): FormState {
  return {
    label: r.label,
    at_time: hhmm(r.at_time),
    mode: r.on_date ? 'once' : 'days',
    days: r.on_date ? ALL_DAYS : r.days,
    on_date: r.on_date ?? '',
  }
}

export function ReminderForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: FormState
  submitLabel: string
  onSubmit: (form: FormState) => Promise<void>
  onCancel?: () => void
}) {
  const { t } = useTranslation()
  const [form, setForm] = useState(initial)
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const errors = validateReminder(form)
  const show = (key: keyof typeof errors) => (touched && errors[key] ? t(errors[key]) : null)
  const shortDays = t('days.short', { returnObjects: true }) as string[]
  const longDays = t('days.long', { returnObjects: true }) as string[]

  const toggleDay = (day: number) =>
    setForm((f) => ({
      ...f,
      days: f.days.includes(day) ? f.days.filter((d) => d !== day) : [...f.days, day],
    }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (Object.values(errors).some(Boolean)) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit(form)
      setForm(initial)
      setTouched(false)
    } catch (err) {
      setError(errorMessage(err, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack reminder-form" onSubmit={submit} noValidate>
      {error && <ErrorNote message={error} />}
      <Field
        label={t('reminders.label')}
        placeholder={t('reminders.labelPlaceholder')}
        maxLength={200}
        value={form.label}
        onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
        error={show('label')}
      />
      <Field
        label={t('reminders.time')}
        type="time"
        value={form.at_time}
        onChange={(e) => setForm((f) => ({ ...f, at_time: e.target.value }))}
        error={show('at_time')}
      />
      <fieldset className="choice">
        <legend>{t('reminders.repeat')}</legend>
        {(['days', 'once'] as const).map((mode) => (
          <label key={mode} className="radio">
            <input
              type="radio"
              name="mode"
              value={mode}
              checked={form.mode === mode}
              onChange={() => setForm((f) => ({ ...f, mode }))}
            />
            {mode === 'days' ? t('reminders.repeatDays') : t('reminders.repeatOnce')}
          </label>
        ))}
      </fieldset>
      {form.mode === 'days' ? (
        <fieldset className={`choice${show('days') ? ' field--error' : ''}`}>
          <legend>{t('reminders.days')}</legend>
          <div className="days">
            {ALL_DAYS.map((day) => (
              <button
                key={day}
                type="button"
                className="day"
                aria-pressed={form.days.includes(day)}
                aria-label={longDays[day]}
                onClick={() => toggleDay(day)}
              >
                {shortDays[day]}
              </button>
            ))}
            <button
              type="button"
              className="btn btn--ghost btn--small"
              onClick={() => setForm((f) => ({ ...f, days: ALL_DAYS }))}
            >
              {t('reminders.everyDay')}
            </button>
          </div>
          {show('days') && <p className="field__error">{show('days')}</p>}
        </fieldset>
      ) : (
        <Field
          label={t('reminders.date')}
          type="date"
          value={form.on_date}
          onChange={(e) => setForm((f) => ({ ...f, on_date: e.target.value }))}
          error={show('on_date')}
        />
      )}
      <div className="row">
        <button className="btn btn--primary" disabled={busy}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn btn--ghost" onClick={onCancel}>
            {t('app.cancel')}
          </button>
        )}
      </div>
    </form>
  )
}

export function RemindersPage() {
  const { t, i18n } = useTranslation()
  const device = useCurrentDevice()
  const [reminders, setReminders] = useState<Reminder[] | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setReminders(await api.reminders(device.id))
    } catch (e) {
      setLoadError(e)
    }
  }, [device.id])

  useEffect(() => {
    void load()
  }, [load])

  const sortIn = (list: Reminder[], r: Reminder) =>
    [...list.filter((x) => x.id !== r.id), r].sort((a, b) => a.at_time.localeCompare(b.at_time))

  const create = async (form: FormState) => {
    const created = await api.createReminder(device.id, toInput(form, true))
    setReminders((list) => sortIn(list ?? [], created))
  }

  const update = (r: Reminder) => async (form: FormState) => {
    const updated = await api.updateReminder(device.id, r.id, toInput(form, r.active))
    setReminders((list) => sortIn(list ?? [], updated))
    setEditing(null)
  }

  const act = async (fn: () => Promise<void>) => {
    setActionError(null)
    try {
      await fn()
    } catch (err) {
      setActionError(errorMessage(err, t))
    }
  }

  // Optimistic: the switch moves at once, and goes back if the server refuses.
  const toggle = (r: Reminder) => {
    setReminders((list) => sortIn(list ?? [], { ...r, active: !r.active }))
    return act(async () => {
      try {
        const updated = await api.updateReminder(device.id, r.id, { active: !r.active })
        setReminders((list) => sortIn(list ?? [], updated))
      } catch (err) {
        setReminders((list) => sortIn(list ?? [], r))
        throw err
      }
    })
  }

  const remove = (r: Reminder) => {
    if (!window.confirm(t('reminders.confirmDelete', { label: r.label }))) return
    void act(async () => {
      await api.deleteReminder(device.id, r.id)
      setReminders((list) => (list ?? []).filter((x) => x.id !== r.id))
    })
  }

  return (
    <div className="columns">
      <section className="panel" aria-labelledby="reminders-title">
        <h2 id="reminders-title">{t('reminders.title')}</h2>
        <p className="lead">{t('reminders.intro')}</p>
        {actionError && <ErrorNote message={actionError} />}
        {loadError ? (
          <ErrorNote message={errorMessage(loadError, t)} onRetry={() => {
            setLoadError(null)
            void load()
          }} />
        ) : reminders === null ? (
          <Loading />
        ) : reminders.length === 0 ? (
          <p className="empty">{t('reminders.empty')}</p>
        ) : (
          <ul className="cards">
            {reminders.map((r) =>
              editing === r.id ? (
                <li key={r.id} className="card">
                  <h3>{t('reminders.editTitle')}</h3>
                  <ReminderForm
                    initial={fromReminder(r)}
                    submitLabel={t('reminders.update')}
                    onSubmit={update(r)}
                    onCancel={() => setEditing(null)}
                  />
                </li>
              ) : (
                <li key={r.id} className={`card reminder${r.active ? '' : ' reminder--paused'}`} data-testid="reminder">
                  <div className="reminder__time">{hhmm(r.at_time)}</div>
                  <div className="reminder__body">
                    <strong>{r.label}</strong>
                    <span>{reminderSchedule(r, t, i18n.language)}</span>
                  </div>
                  <div className="reminder__actions">
                    <label className="switch">
                      <input
                        type="checkbox"
                        role="switch"
                        checked={r.active}
                        onChange={() => void toggle(r)}
                        aria-label={t('reminders.toggle', { label: r.label })}
                      />
                      <span>{r.active ? t('reminders.active') : t('reminders.paused')}</span>
                    </label>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setEditing(r.id)}
                      aria-label={`${t('app.edit')} « ${r.label} »`}
                    >
                      <Icon name="edit" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn--danger"
                      onClick={() => remove(r)}
                      aria-label={`${t('app.delete')} « ${r.label} »`}
                    >
                      <Icon name="trash" />
                    </button>
                  </div>
                </li>
              ),
            )}
          </ul>
        )}
      </section>
      <section className="panel" aria-labelledby="new-reminder-title">
        <h2 id="new-reminder-title">{t('reminders.new')}</h2>
        <ReminderForm initial={EMPTY} submitLabel={t('reminders.add')} onSubmit={create} />
      </section>
    </div>
  )
}
