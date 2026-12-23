import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { Sidebar } from '../components/Sidebar'
import { MicSession, micErrorMessage, transcribe } from '../voice/recorder'

type Result = { title: string; url: string; snippet: string; source?: string }
function safeUrl(value: string): string | null {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.toString() : null } catch { return null }
}
function directUrl(value: string): string | null {
  const raw = value.trim()
  const looksLikeUrl = /^(https?:\/\/|localhost(?::\d+)?(?:\/|$)|(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?(?:\/|$))/i.test(raw)
  if (!looksLikeUrl) return null
  return safeUrl(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw)
}
function embeddedUrl(value: string): string {
  try {
    const url = new URL(value)
    if (/(^|\.)youtube\.com$/i.test(url.hostname)) {
      const video = url.searchParams.get('v')
      if (video) return 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(video)
    }
    if (/(^|\.)youtu\.be$/i.test(url.hostname)) return 'https://www.youtube-nocookie.com/embed/' + url.pathname.slice(1)
    return value
  } catch { return value }
}

export function SearchPage() {
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [results, setResults] = useState<Result[]>([])
  const [selected, setSelected] = useState<Result | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [voiceError, setVoiceError] = useState('')
  const [recording, setRecording] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [frameFailed, setFrameFailed] = useState(false)
  const [address, setAddress] = useState('')
  const [history, setHistory] = useState<string[]>([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const [frameVersion, setFrameVersion] = useState(0)
  const recorderRef = useRef<{ stop: () => void } | null>(null)
  const micRef = useRef<MicSession | null>(null)
  const selectedUrl = useMemo(() => selected ? safeUrl(selected.url) : null, [selected])
  const canSearch = query.trim().length > 0 && !loading

  function navigateTo(value: string, title?: string, push = true) {
    const url = safeUrl(value)
    if (!url) { setError('Ingresá una URL válida (https:// o http://).'); return }
    const host = new URL(url).hostname
    setSelected({ title: title || host, url, snippet: 'Navegación directa dentro de Cut-real.' })
    setAddress(url)
    setFrameFailed(false)
    setError('')
    if (push) {
      setHistory((items) => [...items.slice(0, historyIndex + 1), url])
      setHistoryIndex((index) => index + 1)
    }
  }
  function navigateAddress(event: FormEvent) {
    event.preventDefault()
    const url = directUrl(address)
    if (!url) { setError('Escribí una dirección web válida, por ejemplo https://www.youtube.com'); return }
    navigateTo(url)
  }
  function moveHistory(delta: number) {
    const next = historyIndex + delta
    if (next < 0 || next >= history.length) return
    const url = history[next]
    setHistoryIndex(next)
    setAddress(url)
    setSelected({ title: new URL(url).hostname, url, snippet: 'Página del historial de navegación.' })
    setFrameFailed(false)
  }
  async function runSearchQuery(q: string) {
    const term = q.trim()
    if (!term || loading) return
    const pastedUrl = directUrl(term)
    if (pastedUrl) { navigateTo(pastedUrl); setSubmitted(''); setResults([]); return }
    setLoading(true); setError(''); setSubmitted(term); setSelected(null); setAddress(''); setFrameFailed(false); setResults([])
    try {
      // Esta función consulta únicamente el proveedor web; no llama a ningún modelo de lenguaje.
      const { data, error: invokeError } = await supabase.functions.invoke('search', { body: { query: term } })
      if (invokeError) throw invokeError
      if (!Array.isArray(data?.results)) throw new Error('El servidor devolvió una respuesta de búsqueda inválida.')
      const safeResults = data.results.filter((item: Result) => item && typeof item.title === 'string' && !!safeUrl(item.url) && typeof item.snippet === 'string')
      setResults(safeResults)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo completar la búsqueda.')
    } finally { setLoading(false) }
  }
  async function runSearch(event?: FormEvent) {
    event?.preventDefault()
    await runSearchQuery(query)
  }
  async function toggleVoiceSearch() {
    setVoiceError('')
    if (recording) { recorderRef.current?.stop(); return }
    if (!MicSession.supported) { setVoiceError('Este navegador no permite grabar audio.'); return }
    const mic = new MicSession()
    micRef.current = mic
    try {
      await mic.open()
      setRecording(true)
      const rec = mic.record({ vad: true, silenceMs: 1700, threshold: 0.035, maxMs: 60_000 })
      recorderRef.current = rec
      const blob = await rec.done
      recorderRef.current = null
      mic.close(); micRef.current = null; setRecording(false)
      if (!blob) { setVoiceError('No se detectó voz. Volvé a intentarlo.'); return }
      setTranscribing(true)
      const text = await transcribe(blob, 'auto')
      if (!text.trim()) { setVoiceError('No se reconocieron palabras en el audio.'); return }
      setQuery(text)
      await runSearchQuery(text)
    } catch (e) {
      mic.close(); micRef.current = null; recorderRef.current = null; setRecording(false)
      setVoiceError(e instanceof Error ? e.message : micErrorMessage(e))
    } finally { setTranscribing(false) }
  }

  return (
    <div className="app">
      <Sidebar />
      <main className="search-page search-page-pro">
        <header className="search-header">
          <div><span className="search-eyebrow">CUT-REAL · EXPLORAR</span><h1>Buscador</h1><p>Buscá información y abrí sitios directamente desde Cut-real.</p></div>
          <div className="search-header-meta"><span>WEB EN VIVO</span><span>·</span><span>Sin tokens de chat</span></div>
        </header>
        <form className="search-form search-form-pro" onSubmit={runSearch}>
          <span aria-hidden="true">⌕</span>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscá en la web o pegá una dirección (ej. youtube.com)…" aria-label="Buscar en Internet" maxLength={300} />
          <button className={'btn search-mic' + (recording ? ' recording' : '')} type="button" onClick={() => void toggleVoiceSearch()} disabled={transcribing} aria-label={recording ? 'Detener dictado' : 'Buscar por voz'} title={recording ? 'Detener dictado' : 'Buscar por voz'}>{recording ? '■' : '🎙'}</button>
          <button className="btn primary" type="submit" disabled={!canSearch}>{loading ? 'Buscando…' : 'Buscar'}</button>
        </form>
        {(recording || transcribing) && <div className="search-voice-status" role="status"><span className="search-voice-pulse" />{recording ? 'Escuchando… hablá con naturalidad. Tocá ■ para detener.' : 'Transcribiendo el audio…'}</div>}
        {voiceError && <div className="notice error" role="alert">{voiceError}</div>}
        {error && <div className="notice error" role="alert">{error.includes('search_not_configured') ? 'El buscador todavía no está configurado. El administrador debe activar un proveedor web en Supabase.' : error}</div>}
        {loading && <div className="search-loading"><span className="startup-loader" />Buscando resultados globales relevantes…</div>}
        {!loading && submitted && !error && results.length === 0 && <div className="search-empty">No encontramos resultados para “{submitted}”. Probá con otras palabras.</div>}
        {selected && selectedUrl ? (
          <section className="search-browser search-browser-pro" aria-label="Navegador integrado">
            <div className="search-browser-toolbar">
              <button className="btn sm" onClick={() => { setSelected(null); setFrameFailed(false); setAddress('') }} type="button">← Resultados</button>
              <button className="btn sm" type="button" disabled={historyIndex <= 0} onClick={() => moveHistory(-1)} aria-label="Volver">←</button>
              <button className="btn sm" type="button" disabled={historyIndex < 0 || historyIndex >= history.length - 1} onClick={() => moveHistory(1)} aria-label="Avanzar">→</button>
              <form className="search-browser-address-form" onSubmit={navigateAddress}>
                <span aria-hidden="true">⌕</span>
                <input value={address} onChange={(e) => setAddress(e.target.value)} aria-label="Dirección web" placeholder="Pegá una URL o escribí una dirección…" />
                <button className="btn sm" type="submit">Ir</button>
              </form>
              <button className="btn sm" type="button" onClick={() => {setFrameFailed(false);setFrameVersion(v=>v+1)}} aria-label="Recargar página">↻</button>
              <a className="btn sm" href={selectedUrl} target="_blank" rel="noopener noreferrer">Abrir afuera ↗</a>
            </div>
            <div className="search-browser-title"><b>{selected.title}</b><small>{selectedUrl}</small></div>
            {frameFailed ? <div className="search-frame-fallback"><div className="search-fallback-icon">↗</div><h2>Este sitio limita la visualización integrada</h2><p>La página impide ser mostrada dentro de otra aplicación. Cut-real no puede anular esa política de seguridad. Podés abrir el sitio original desde acá.</p><a className="btn primary" href={selectedUrl} target="_blank" rel="noopener noreferrer">Abrir sitio ↗</a></div> :
              <iframe key={selectedUrl + ':' + frameVersion} title={'Vista de ' + selected.title} src={embeddedUrl(selectedUrl)} referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-read; clipboard-write" allowFullScreen onError={() => setFrameFailed(true)} />}
            <p className="search-preview-note">La compatibilidad depende de cada sitio. Las páginas que prohíben la inserción requieren un navegador de escritorio integrado con motor propio.</p>
          </section>
        ) : results.length > 0 ? (
          <div className="search-results-list search-results-pro">
            <div className="search-result-count"><span>{results.length} resultados</span><span>para <b>{submitted}</b></span></div>
            {results.map((result, index) => {
              const url = safeUrl(result.url)!
              const host = new URL(url).hostname.replace(/^www\./, '')
              return <article className="search-result search-result-pro" key={url + index}>
                <div className="search-result-host"><span className="search-favicon"><img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = "none" }} />{host.slice(0, 1).toUpperCase()}</span><span>{host}</span></div>
                <button className="search-result-title" type="button" onClick={() => navigateTo(result.url, result.title)}>{result.title}</button>
                <p>{result.snippet}</p>
                <div className="search-result-actions"><button className="search-open-inline" type="button" onClick={() => { setSelected(result); setFrameFailed(false) }}>Ver dentro de Cut-real →</button><a href={url} target="_blank" rel="noopener noreferrer">Abrir en otra pestaña ↗</a></div>
              </article>
            })}
          </div>
        ) : !submitted ? <div className="search-welcome"><div className="search-orb">⌕</div><h2>Explorá toda la web</h2><p>Resultados web ordenados por relevancia, en cualquier idioma. Pegá una URL para navegar directamente.</p><div className="search-suggestions"><span>Documentación</span><span>Noticias</span><span>Videos</span><span>Investigación</span></div></div> : null}
        <footer className="search-footer">Las búsquedas usan el proveedor web configurado en Cut-real. No ejecutan una generación de GPT/Groq ni reservan tokens del chat; el proveedor externo puede tener sus propios límites o costos.</footer>
      </main>
    </div>
  )
}
