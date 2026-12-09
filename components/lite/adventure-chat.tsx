'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Send } from 'lucide-react'
import type { VillageLanguage } from '@/hooks/use-village-language'

type Turn = { role: 'user' | 'assistant'; content: string }

const copy = {
  en: {
    label: 'Chat with CAgent',
    placeholder: 'Ask for a story idea…',
    send: 'Send',
    waiting: 'CAgent is thinking…',
    you: 'You',
    error: 'CAgent could not reply. Please try again.',
  },
  'zh-Hant': {
    label: '和 CAgent 聊聊',
    placeholder: '問問 CAgent 有甚麼故事點子……',
    send: '傳送',
    waiting: 'CAgent 正在想……',
    you: '你',
    error: 'CAgent 暫時無法回覆，請再試一次。',
  },
}

export function AdventureChat({ language }: { language: VillageLanguage }) {
  const t = copy[language]
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const active = useRef<AbortController | null>(null)
  const transcript = useRef<HTMLDivElement>(null)

  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => {
    const box = transcript.current
    if (box) box.scrollTop = box.scrollHeight
  }, [turns, pending])

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const message = draft.trim()
    if (!message || active.current) return
    const controller = new AbortController()
    active.current = controller
    setPending(true)
    setError(false)
    try {
      const result = await fetch('/api/adventure-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, language, history: turns.slice(-8) }),
        signal: controller.signal,
      })
      const reply = await result.json()
      if (!result.ok || typeof reply.message !== 'string' || !reply.message.trim()) throw new Error()
      if (controller.signal.aborted) return
      setTurns(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: reply.message }])
      setDraft('')
    } catch {
      if (!controller.signal.aborted) setError(true)
    } finally {
      if (active.current === controller) {
        active.current = null
        if (!controller.signal.aborted) setPending(false)
      }
    }
  }

  return <form className="adventure-chat" onSubmit={send}>
    {turns.length > 0 && <div className="adventure-chat-transcript" ref={transcript} role="log" aria-label={t.label} tabIndex={0}>
      {turns.map((turn, index) => <div key={index} className="adventure-chat-turn" data-role={turn.role}>
        <strong>{turn.role === 'assistant' ? 'CAgent' : t.you}</strong>
        <span>{turn.content}</span>
      </div>)}
    </div>}
    <label htmlFor="adventure-chat-message">{t.label}</label>
    <div className="adventure-chat-input">
      <textarea id="adventure-chat-message" placeholder={t.placeholder} value={draft} maxLength={600}
        rows={2} readOnly={pending} onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
          event.preventDefault()
          event.currentTarget.form?.requestSubmit()
        }} />
      <button type="submit" className="adventure-chat-send" aria-label={t.send} title={t.send} disabled={pending || !draft.trim()}>
        <Send size={17} aria-hidden="true" />
      </button>
    </div>
    {pending && <span className="adventure-chat-status" role="status">{t.waiting}</span>}
    {error && <span className="adventure-chat-status" role="alert">{t.error}</span>}
  </form>
}
