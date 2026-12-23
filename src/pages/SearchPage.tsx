import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { Sidebar } from '../components/Sidebar'

type Result = { title: string; url: string; snippet: string }

function safeUrl(value: string): string | null {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null
  } catch { return null }
}

export function SearchPage() {
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [results, setResults] = useState<Result[]>([])
  const [selected, setSelected] = useState<Result | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [previewBlocked, setPreviewBlocked] = useState(false)
  const canSearch = query.trim().length > 0 && !loading
  const selectedUrl = useMemo(() => selected ? safeUrl(selected.url) : null, [selected])

  async function runSearch(event?: FormEvent) {
    event?.preventDefault()
    const q = query.trim()
    if (!q || loading) return
    setLoading(true); setError(''); setSubmitted(q); setSelected(null); setPreviewBlocked(false); setResults([])
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('search', { body: { query: q } })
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
          <div><span className="search-eyebrow">Q REAL · EXPLORAR</span><h1>Buscador</h1><p>Buscá en Internet y consultá resultados sin salir de Q Real.</p></div>
        </header>
        <form className="search-form" onSubmit={runSearch}>
          <span aria-hidden="true">⌕</span>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="¿Qué querés encontrar?" aria-label="Buscar en Internet" maxLength={300} />
          <button className="btn primary" type="submit" disabled={!canSearch}>{loading ? 'Buscando…' : 'Buscar'}</button>
        </form>
        {error && <div className="notice error" role="alert">{error.includes('search_not_configured') ? 'El buscador todavía no está configurado. El administrador debe activar Tavily o Brave en los secretos de Supabase.' : error}</div>}
        {loading && <div className="search-loading"><span className="startup-loader" />Buscando resultados confiables…</div>}
        {!loading && submitted && !error && results.length === 0 && <div className="search-empty">No encontramos resultados para “{submitted}”. Probá con otras palabras.</div>}
        {results.length > 0 && (
          <div className="search-workspace">
            <section className="search-results" aria-label="Resultados de búsqueda">
              <div className="search-result-count">{results.length} resultados para <b>{submitted}</b></div>
              {results.map((result, index) => {
                const url = safeUrl(result.url)!
                const host = new URL(url).hostname.replace(/^www\./, '')
                return <article className={'search-result' + (selected?.url === result.url ? ' selected' : '')} key={result.url + index}>
                  <div className="search-result-host">{host}</div>
                  <button className="search-result-title" onClick={() => { setSelected(result); setPreviewBlocked(false) }} type="button">{result.title}</button>
                  <p>{result.snippet}</p>
                  <div className="search-result-actions"><button type="button" className="btn sm" onClick={() => { setSelected(result); setPreviewBlocked(false) }}>Ver dentro de Q Real</button><a href={url} target="_blank" rel="noopener noreferrer">Abrir sitio ↗</a></div>
                </article>
              })}
            </section>
            <section className="search-preview" aria-label="Vista de página">
              {selected && selectedUrl ? <>
                <div className="search-preview-head"><div><b>{selected.title}</b><small>{new URL(selectedUrl).hostname}</small></div><a href={selectedUrl} target="_blank" rel="noopener noreferrer">Abrir afuera ↗</a></div>
                <iframe key={selectedUrl} title={'Vista previa de ' + selected.title} src={selectedUrl} referrerPolicy="no-referrer" sandbox="allow-scripts allow-forms allow-popups" onError={() => setPreviewBlocked(true)} />
                <p className="search-preview-note">{previewBlocked ? 'Este sitio no permite mostrarse dentro de otras aplicaciones.' : 'Algunos sitios bloquean la vista integrada por sus políticas de seguridad. Si no carga, usá “Abrir afuera”.'}</p>
              </> : <div className="search-preview-placeholder"><span>↗</span><b>Vista integrada</b><p>Elegí un resultado para intentar abrirlo dentro de Q Real.</p></div>}
            </section>
          </div>
        )}
        {!submitted && <div className="search-welcome"><div className="search-orb">⌕</div><h2>Encontrá lo que necesitás</h2><p>Noticias, tutoriales, documentación, sitios web y mucho más.</p></div>}
        <footer className="search-footer">Los resultados provienen del proveedor de búsqueda configurado. Q Real no copia ni reemplaza los sitios originales.</footer>
      </main>
    </div>
  )
}
