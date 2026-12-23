import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { Sidebar } from '../components/Sidebar'

type Result = { title: string; url: string; snippet: string; source?: string }
type Language = 'es' | 'en'

function safeUrl(value: string): string | null {
  try { const url = new URL(value); return url.protocol === 'https:' ? url.toString() : null } catch { return null }
}

function isFrameRestricted(value: string): boolean {\n  try { const url = new URL(value); return /(^|\\.)youtube\\.com$/i.test(url.hostname) && (url.pathname === '/' || url.pathname === '/results') } catch { return false }\n}\n\nfunction embeddedUrl(value: string): string {
  try {
    const url = new URL(value)
    if (/(^|\.)youtube\.com$/i.test(url.hostname)) {
      const video = url.searchParams.get('v')
      if (video) return 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(video)
    }
    return value
  } catch { return value }
}

export function SearchPage() {
  const [query, setQuery] = useState('')
  const [language, setLanguage] = useState<Language>('es')
  const [submitted, setSubmitted] = useState('')
  const [results, setResults] = useState<Result[]>([])
  const [selected, setSelected] = useState<Result | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [frameFailed, setFrameFailed] = useState(false)
  const canSearch = query.trim().length > 0 && !loading
  const selectedUrl = useMemo(() => selected ? safeUrl(selected.url) : null, [selected])

  async function runSearch(event?: FormEvent) {
    event?.preventDefault()
    const q = query.trim()
    if (!q || loading) return
    setLoading(true); setError(''); setSubmitted(q); setSelected(null); setFrameFailed(false); setResults([])
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('search', { body: { query: q, language } })
      if (invokeError) throw invokeError
      if (!Array.isArray(data?.results)) throw new Error('El servidor devolvió una respuesta de búsqueda inválida.')
      setResults(data.results.filter((item: Result) => item && typeof item.title === 'string' && !!safeUrl(item.url) && typeof item.snippet === 'string'))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo completar la búsqueda.')
    } finally { setLoading(false) }
  }

  return (
    <div className="app">
      <Sidebar />
      <main className="search-page">
        <header className="search-header">
          <div><span className="search-eyebrow">CUT-REAL · EXPLORAR</span><h1>Buscador</h1><p>Resultados relevantes en español o inglés y navegación integrada cuando el sitio lo permite.</p></div>
        </header>
        <form className="search-form" onSubmit={runSearch}>
          <span aria-hidden="true">⌕</span>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscá sitios, noticias, videos o respuestas…" aria-label="Buscar en Internet" maxLength={300} />
          <select aria-label="Idioma de resultados" value={language} onChange={e => setLanguage(e.target.value as Language)}><option value="es">Español</option><option value="en">English</option></select>
          <button className="btn primary" type="submit" disabled={!canSearch}>{loading ? 'Buscando…' : 'Buscar'}</button>
        </form>
        {error && <div className="notice error" role="alert">{error.includes('search_not_configured') ? 'El buscador todavía no está configurado. El administrador debe activar Tavily o Brave en Supabase.' : error}</div>}
        {loading && <div className="search-loading"><span className="startup-loader" />Buscando resultados principales…</div>}
        {!loading && submitted && !error && results.length === 0 && <div className="search-empty">No encontramos resultados para “{submitted}”. Probá con otras palabras.</div>}
        {selected && selectedUrl ? (
          <section className="search-browser" aria-label="Navegador integrado">
            <div className="search-browser-toolbar">
              <button className="btn sm" onClick={() => { setSelected(null); setFrameFailed(false) }} type="button">← Resultados</button>
              <div className="search-browser-address"><span>◉</span><span>{new URL(selectedUrl).hostname}</span></div>
              <button className="btn sm" type="button" onClick={() => setFrameFailed(true)}>¿No carga?</button><a className="btn sm" href={selectedUrl} target="_blank" rel="noopener noreferrer">Abrir afuera ↗</a>
            </div>
            <div className="search-browser-title"><b>{selected.title}</b><small>{selectedUrl}</small></div>
            {frameFailed ? <div className="search-frame-fallback"><h2>Este sitio no permite la vista integrada</h2><p>Algunos servicios bloquean que otras aplicaciones muestren sus páginas. No es un error de Cut-real; abrilo en una pestaña segura del navegador.</p><a className="btn primary" href={selectedUrl} target="_blank" rel="noopener noreferrer">Abrir sitio ↗</a></div> :
              <iframe key={selectedUrl} title={'Vista de ' + selected.title} src={embeddedUrl(selectedUrl)} referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads" onError={() => setFrameFailed(true)} onLoad={() => setFrameFailed(false)} />}
            <p className="search-preview-note">La navegación integrada depende de las políticas de seguridad del sitio. YouTube y otros servicios pueden requerir abrirse fuera de la aplicación.</p>
          </section>
        ) : results.length > 0 ? (
          <div className="search-results-list">
            <div className="search-result-count">{results.length} resultados principales para <b>{submitted}</b></div>
            {results.map((result, index) => {
              const url = safeUrl(result.url)!
              const host = new URL(url).hostname.replace(/^www\./, '')
              return <article className="search-result" key={url + index}>
                <div className="search-result-host">{host}</div>
                <button className="search-result-title" type="button" onClick={() => { setSelected(result); setFrameFailed(isFrameRestricted(result.url)) }}>{result.title}</button>
                <p>{result.snippet}</p>
                <button className="search-open-inline" type="button" onClick={() => { setSelected(result); setFrameFailed(false) }}>Abrir dentro de Cut-real →</button>
              </article>
            })}
          </div>
        ) : !submitted ? <div className="search-welcome"><div className="search-orb">⌕</div><h2>Encontrá lo que necesitás</h2><p>Buscá sitios conocidos, documentación, noticias, tutoriales y videos.</p></div> : null}
        <footer className="search-footer">Los resultados se obtienen de proveedores reales. Las páginas que bloquean la inserción se abren fuera de Cut-real por seguridad.</footer>
      </main>
    </div>
  )
}
