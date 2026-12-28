import { useEffect, useRef, useState } from 'react'
import { isGenerating, useChat } from '../store/chat'
import './MoisesChatPanel.css'

const MOISES_PROMPT = 'Actuá como Moisés, el asistente de ajedrez de Cut-real: inteligente, claro y con personalidad felina sutil. Respondé siempre en español. Podés explicar reglas, aperturas, tácticas, estrategia, partidas y conceptos de ajedrez. No inventes análisis de una posición que no te hayan dado. Si el servicio no puede responder o se agota el presupuesto de tokens, no muestres ningún mensaje de error ni inventes una respuesta; simplemente dejá la conversación sin respuesta para ese turno. Pregunta del usuario: '

export function MoisesChatPanel() {
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const [initializing, setInitializing] = useState(true)
  const listRef = useRef<HTMLDivElement>(null)
  const messages = useChat(s => conversationId ? (s.messages[conversationId] ?? []) : [])
  const generating = useChat(s => conversationId ? isGenerating(s, conversationId) : false)

  useEffect(() => {
    let active = true
    let created: string | null = null
    void (async () => {
      try {
        await useChat.getState().init()
        const id = await useChat.getState().createConversation(true)
        if (!active) { void useChat.getState().remove(id); return }
        created = id
        setConversationId(id)
      } catch {
        // No se expone el error de inicialización en el chat de Moisés.
      } finally {
        if (active) setInitializing(false)
      }
    })()
    return () => {
      active = false
      if (created) void useChat.getState().remove(created)
    }
  }, [])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, generating])

  async function submit() {
    const question = draft.trim()
    if (!question || !conversationId || generating) return
    setDraft('')
    try {
      await useChat.getState().send(conversationId, MOISES_PROMPT + question, {
        attachments: [], webSearch: false, imageSearch: false, silent: true, ephemeral: true,
      })
    } catch {
      // Los fallos de proveedor o de tokens se descartan sin mostrar una respuesta de error.
    }
  }

  const visibleMessages = messages.filter(message => {
    if (message.role === 'assistant' && message.status !== 'done') return false
    if (message.role === 'assistant' && /(?:sin tokens|tokens? agotad|out of tokens|token limit|insufficient[_ ](?:tokens|quota)|quota exceeded|no se puede responder|no se pudo responder|no puedo responder|unable to respond|could not respond|rate.?limit|provider error|no se pudo generar|no se puede generar)/i.test(message.content)) return false
    return message.role === 'user' || (message.role === 'assistant' && !!message.content.trim())
  })

  return <aside className={`moises-chat-panel ${collapsed ? 'is-collapsed' : ''}`} aria-label="Chat individual con Moisés">
    <header className="moises-chat-header">
      <div className="moises-chat-identity"><span className="moises-chat-avatar">♟</span><span><b>Hablá con Moisés</b><small>Asistente de ajedrez · Qt Real</small></span></div>
      <button type="button" className="moises-chat-collapse" onClick={() => setCollapsed(value => !value)} aria-label={collapsed ? 'Expandir chat' : 'Minimizar chat'}>{collapsed ? '□' : '−'}</button>
    </header>
    {!collapsed && <>
      <div className="moises-chat-messages" ref={listRef} aria-live="polite">
        {initializing ? <div className="moises-chat-empty">Preparando el chat…</div> : !visibleMessages.length && !generating ? <div className="moises-chat-empty">Preguntame sobre ajedrez, estrategias, aperturas o cualquier duda de la partida.</div> : visibleMessages.map(message =>
          <div key={message.id} className={`moises-chat-message ${message.role === 'user' ? 'user' : 'assistant'}`}>
            <span>{message.role === 'user' ? 'Vos' : 'Moisés'}</span><p>{message.content.replace(/^.*?Pregunta del usuario: /s, '')}</p>
          </div>
        )}
        {generating && <div className="moises-chat-thinking"><i/><i/><i/> Moisés está pensando…</div>}
      </div>
      <form className="moises-chat-composer" onSubmit={event => { event.preventDefault(); void submit() }}>
        <textarea value={draft} onChange={event => setDraft(event.target.value)} placeholder="Preguntale algo a Moisés…" rows={2} disabled={!conversationId || generating} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void submit() } }} />
        <button type="submit" disabled={!draft.trim() || !conversationId || generating} aria-label="Enviar mensaje">↑</button>
      </form>
    </>}
  </aside>
}
