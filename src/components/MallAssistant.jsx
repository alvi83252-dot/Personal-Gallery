import { useEffect, useRef, useState } from 'react'
import { KeyRound, MessageSquare, Send, Settings2, Sparkles, Square, X } from 'lucide-react'
import { ASSISTANT_SUGGESTIONS, runMallAssistant } from '../agents/mallAgents.js'
import {
  buildSystemPrompt,
  extractAssistantAction,
  isAssistantConfigured,
  loadAssistantConfig,
  saveAssistantConfig,
  streamAssistantReply,
  visibleAssistantText,
} from '../agents/llmAssistant.js'
import { FLOOR_FINISHES, WALLPAPERS } from '../data/wallpapers.js'

const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `m-${Date.now()}-${Math.random().toString(16).slice(2)}`)

const INTRO = "Hi — I'm your mall assistant. Ask me anything, or tell me what to change: a wallpaper, a photo on a shelf, a date to preview, or where to walk."

/* The chat surface. Replies stream in token by token from an OpenAI-compatible
 * endpoint; without a key the built-in shelf shortcuts still work offline. */
export default function MallAssistant({ project, selectedShelfId, today, onAction }) {
  const [open, setOpen] = useState(false)
  const [config, setConfig] = useState(loadAssistantConfig)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [draft, setDraft] = useState(loadAssistantConfig)
  const [messages, setMessages] = useState(() => [{ id: 'intro', role: 'agent', text: INTRO }])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const abortRef = useRef(null)
  const logRef = useRef(null)
  const inputRef = useRef(null)
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  const configured = isAssistantConfigured(config)

  useEffect(() => {
    if (!open) return
    const log = logRef.current
    if (log) log.scrollTop = log.scrollHeight
  }, [open, messages])

  useEffect(() => {
    if (!open) return undefined
    const timer = window.setTimeout(() => inputRef.current?.focus(), 80)
    return () => window.clearTimeout(timer)
  }, [open])

  useEffect(() => () => abortRef.current?.abort(), [])

  const send = async (raw) => {
    const value = String(raw || '').trim()
    if (!value || busy) return
    const userMessage = { id: uid(), role: 'user', text: value }
    const history = [...messagesRef.current, userMessage]
    messagesRef.current = history
    setMessages(history)
    setError('')

    if (!configured) {
      const result = runMallAssistant(value, { project, today, wallpapers: WALLPAPERS, selectedShelfId })
      const hint = result.action ? '' : '\n\nConnect an AI key in settings and I can answer any question, not just the built-in shortcuts.'
      setMessages((current) => [...current, { id: uid(), role: 'agent', text: `${result.reply}${hint}` }])
      if (result.action) onAction?.(result.action)
      return
    }

    const replyId = uid()
    setMessages((current) => [...current, { id: replyId, role: 'agent', text: '', streaming: true }])
    setBusy(true)
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const turns = history.slice(-14).map((message) => ({
        role: message.role === 'user' ? 'user' : 'assistant',
        content: message.text,
      }))
      const reply = await streamAssistantReply({
        config,
        messages: [{ role: 'system', content: buildSystemPrompt({ project, today, wallpapers: WALLPAPERS, floorFinishes: FLOOR_FINISHES }) }, ...turns],
        signal: controller.signal,
        onDelta: (_delta, all) => {
          const text = visibleAssistantText(all)
          setMessages((current) => current.map((message) => message.id === replyId ? { ...message, text } : message))
        },
      })
      const { text, action } = extractAssistantAction(reply)
      setMessages((current) => current.map((message) => message.id === replyId ? { ...message, text: text || 'Done.', streaming: false } : message))
      if (action) onAction?.(action)
    } catch (requestError) {
      if (requestError?.name === 'AbortError') {
        setMessages((current) => current.map((message) => message.id === replyId ? { ...message, streaming: false, text: message.text || 'Stopped.' } : message))
      } else {
        setError(requestError?.message || 'The assistant could not reach the model.')
        setMessages((current) => current.map((message) => message.id === replyId
          ? { ...message, streaming: false, text: message.text || 'I could not reach the model. Check the API key and connection in settings.' }
          : message))
      }
    } finally {
      setBusy(false)
      abortRef.current = null
    }
  }

  const stop = () => abortRef.current?.abort()

  const submit = (event) => {
    event.preventDefault()
    const input = inputRef.current
    const value = input?.value?.trim()
    if (!value) return
    input.value = ''
    send(value)
  }

  const openSettings = () => {
    setDraft(config)
    setSettingsOpen((current) => !current)
  }

  const commitSettings = (event) => {
    event.preventDefault()
    const next = saveAssistantConfig(draft)
    setConfig(next)
    setDraft(next)
    setSettingsOpen(false)
    setError('')
    setMessages((current) => [...current, {
      id: uid(),
      role: 'agent',
      text: isAssistantConfigured(next)
        ? `Connected to ${next.model}. Ask me anything — I'll answer as it streams, and I can still change the mall when you ask.`
        : 'Live AI disconnected. I will use the built-in shelf shortcuts until a key is added.',
    }])
  }

  if (!open) {
    return <button className="assistant-launch" type="button" onClick={() => setOpen(true)} aria-label="Open the mall assistant">
      <MessageSquare size={18} />
      <span>Ask the studio</span>
    </button>
  }

  return <section className="assistant-panel" aria-label="Mall assistant">
    <header className="assistant-head">
      <span className="assistant-mark"><Sparkles size={15} /></span>
      <div><b>Mall assistant</b><small>{configured ? `${config.model} · live answers` : 'Built-in shortcuts · add a key for live answers'}</small></div>
      <div className="assistant-head-actions">
        <button className="assistant-icon" type="button" onClick={openSettings} aria-label="Assistant settings" title="Assistant settings" aria-expanded={settingsOpen}>
          <Settings2 size={15} />
        </button>
        <button className="assistant-close" type="button" onClick={() => setOpen(false)} aria-label="Close the mall assistant"><X size={16} /></button>
      </div>
    </header>

    {settingsOpen && <form className="assistant-settings" onSubmit={commitSettings}>
      <label>API KEY
        <input type="password" autoComplete="off" placeholder="Paste your provider key" value={draft.apiKey} onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })} />
      </label>
      <label>BASE URL
        <input type="url" placeholder="https://api.z.ai/api/paas/v4" value={draft.baseUrl} onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })} />
      </label>
      <label>MODEL
        <input placeholder="glm-4-flash" value={draft.model} onChange={(event) => setDraft({ ...draft, model: event.target.value })} />
      </label>
      <div className="assistant-settings-actions">
        <button type="submit" className="assistant-settings-save"><KeyRound size={12} /> {isAssistantConfigured(draft) ? 'Connect AI' : 'Save'}</button>
        <a href="https://z.ai" target="_blank" rel="noreferrer">Get a key ↗</a>
      </div>
      <small>Any OpenAI-compatible endpoint works. The key stays in this browser and is sent only to your provider.</small>
    </form>}

    <div className="assistant-log" ref={logRef} aria-live="polite">
      {messages.map((message) => <p key={message.id} className={`assistant-message assistant-${message.role}`}>
        {message.text}{message.streaming ? <span className="assistant-caret" aria-hidden="true" /> : null}
      </p>)}
      {!configured && <div className="assistant-setup">
        <b>Answers that aren't canned</b>
        <span>Add an OpenAI-compatible API key to ask anything about retail, design or this mall — replies stream in live. Without a key I can still change wallpapers, schedule photos and walk you to shelves.</span>
        <button type="button" onClick={openSettings}><KeyRound size={12} /> Connect AI</button>
      </div>}
      {error && <div className="assistant-error" role="alert">{error}</div>}
    </div>

    {!busy && <div className="assistant-suggestions">
      {ASSISTANT_SUGGESTIONS.map((suggestion) => <button key={suggestion.label} type="button" onClick={() => send(suggestion.prompt)}>{suggestion.label}</button>)}
    </div>}

    <form className="assistant-form" onSubmit={submit}>
      <input ref={inputRef} aria-label="Message the mall assistant" placeholder={busy ? 'Answering…' : 'Ask anything, or ask for a change…'} autoComplete="off" />
      {busy
        ? <button type="button" className="assistant-stop" onClick={stop} aria-label="Stop generating"><Square size={12} /></button>
        : <button type="submit" aria-label="Send message"><Send size={16} /></button>}
    </form>
  </section>
}
