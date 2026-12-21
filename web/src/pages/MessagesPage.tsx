import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api, type Message } from '../api'
import { useAuth } from '../auth'
import { useCurrentDevice } from '../components/Shell'
import { ErrorNote, Icon, Loading } from '../components/ui'
import { errorMessage, formatDateTime, formatTime } from '../format'
import { useLiveEvent } from '../live'

export const MESSAGE_MAX = 1000

function upsert(list: Message[], message: Message): Message[] {
  const i = list.findIndex((m) => m.id === message.id)
  if (i === -1) return [...list, message]
  const copy = list.slice()
  copy[i] = message
  return copy
}

export function MessageStatusLine({ message }: { message: Message }) {
  const { t, i18n } = useTranslation()
  const icon = message.status === 'read' ? 'checks' : message.status === 'delivered' ? 'check' : 'clock'
  const label =
    message.status === 'read' && message.read_at
      ? t('messages.readAt', { time: formatTime(message.read_at, i18n.language) })
      : t(`messages.status.${message.status}`)
  return (
    <span className={`msg-status msg-status--${message.status}`} data-status={message.status}>
      <Icon name={icon} />
      {label}
    </span>
  )
}

export function MessagesPage() {
  const { t, i18n } = useTranslation()
  const device = useCurrentDevice()
  const { user } = useAuth()
  const [messages, setMessages] = useState<Message[] | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const listEnd = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    try {
      setMessages(await api.messages(device.id))
    } catch (e) {
      setLoadError(e)
    }
  }, [device.id])

  useEffect(() => {
    void load()
  }, [load])

  useLiveEvent((event) => {
    if (
      (event.type === 'message_new' || event.type === 'message_status') &&
      event.message.device_id === device.id
    ) {
      setMessages((list) => (list ? upsert(list, event.message) : list))
    }
  })

  useEffect(() => {
    listEnd.current?.scrollIntoView?.({ block: 'end' })
  }, [messages?.length])

  const trimmed = text.trim()
  const canSend = trimmed.length > 0 && text.length <= MESSAGE_MAX && !sending

  const send = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!canSend) return
    setSending(true)
    setSendError(null)
    try {
      const sent = await api.sendMessage(device.id, trimmed)
      setMessages((list) => upsert(list ?? [], sent))
      setText('')
    } catch (err) {
      setSendError(errorMessage(err, t))
    } finally {
      setSending(false)
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send()
  }

  const name = device.senior_first_name
  return (
    <section className="panel messages" aria-labelledby="messages-title">
      <h2 id="messages-title">{t('messages.title', { name })}</h2>
      {!device.online && <p className="note">{t('device.offlineHint')}</p>}

      {loadError ? (
        <ErrorNote message={errorMessage(loadError, t)} onRetry={() => {
            setLoadError(null)
            void load()
          }} />
      ) : messages === null ? (
        <Loading />
      ) : messages.length === 0 ? (
        <p className="empty">{t('messages.empty')}</p>
      ) : (
        <ol className="thread" aria-live="polite">
          {messages.map((m) => {
            const mine = m.author_id === user?.id
            return (
              <li key={m.id} className={`bubble${mine ? ' bubble--mine' : ''}`} data-testid="message">
                <div className="bubble__meta">
                  <strong>{mine ? t('messages.you') : (m.author_name ?? '—')}</strong>
                  <time dateTime={m.created_at}>{formatDateTime(m.created_at, i18n.language)}</time>
                </div>
                <p className="bubble__text">{m.text}</p>
                <MessageStatusLine message={m} />
              </li>
            )
          })}
        </ol>
      )}
      <div ref={listEnd} />

      <form className="composer" onSubmit={send}>
        {sendError && <ErrorNote message={sendError} />}
        <label htmlFor="composer-text" className="sr-only">
          {t('messages.label')}
        </label>
        <textarea
          id="composer-text"
          rows={3}
          value={text}
          placeholder={t('messages.placeholder', { name })}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          aria-describedby="composer-hint composer-count"
          aria-invalid={text.length > MESSAGE_MAX || undefined}
        />
        <div className="composer__row">
          <p id="composer-hint" className="field__hint">
            {t('messages.hint')}
          </p>
          <span
            id="composer-count"
            className={`counter${text.length > MESSAGE_MAX ? ' counter--over' : ''}`}
          >
            {t('messages.counter', { count: text.length, max: MESSAGE_MAX })}
          </span>
          <button className="btn btn--primary" disabled={!canSend}>
            <Icon name="send" />
            {sending ? t('messages.sending') : t('messages.send')}
          </button>
        </div>
      </form>
    </section>
  )
}
