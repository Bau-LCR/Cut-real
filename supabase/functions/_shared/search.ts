// Búsqueda web real. Se activa SOLO si hay un proveedor configurado en secretos; nunca se simula.
export interface SearchResult { title: string; url: string; snippet: string }

export function searchProvider(): 'tavily' | 'brave' | null {
  const p = (Deno.env.get('SEARCH_PROVIDER') ?? '').toLowerCase()
  if (p === 'tavily' && Deno.env.get('TAVILY_API_KEY')) return 'tavily'
  if (p === 'brave' && Deno.env.get('BRAVE_API_KEY')) return 'brave'
  return null
}

export async function webSearch(query: string, signal?: AbortSignal, language: 'es' | 'en' = 'es'): Promise<SearchResult[]> {
  const provider = searchProvider()
  if (!provider) throw new Error('search_not_configured')
  const q = query.trim().slice(0, 400)
  if (!q) return []
  const isKnownSite = /^(youtube|google|wikipedia|github|reddit|twitch|instagram|facebook|x|twitter|tiktok)(\\.com)?$/i.test(q)
  const searchQuery = isKnownSite ? q.replace(/\\.com$/i, '') + ' official website' : q
  let results: SearchResult[] = []
  if (provider === 'brave') {
    const params = new URLSearchParams({ q: searchQuery, count: '10', country: 'AR', search_lang: language, safesearch: 'strict', spellcheck: '1' })
    const response = await fetch('https://api.search.brave.com/res/v1/web/search?' + params.toString(), {
      signal, headers: { Accept: 'application/json', 'X-Subscription-Token': Deno.env.get('BRAVE_API_KEY')! },
    })
    if (!response.ok) throw new Error(`search_http_${response.status}`)
    const payload = await response.json()
    results = (payload.web?.results ?? []).slice(0, 10).map((item: any) => ({
      title: String(item.title ?? item.url ?? 'Resultado'),
      url: String(item.url ?? ''),
      snippet: String(item.description ?? '').replace(/<[^>]+>/g, '').slice(0, 600),
    }))
  } else {
    const languageHint = language === 'es' ? ' Priorizar páginas en español; aceptar inglés si es una fuente oficial o muy relevante.' : ' Prefer English-language pages; accept Spanish only when especially relevant.'
    const response = await fetch('https://api.tavily.com/search', {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('TAVILY_API_KEY')}` },
      body: JSON.stringify({ query: searchQuery + languageHint, max_results: 10, search_depth: 'advanced', topic: 'general', include_answer: false }),
    })
    if (!response.ok) throw new Error(`search_http_${response.status}`)
    const payload = await response.json()
    results = (payload.results ?? []).slice(0, 10).map((item: any) => ({
      title: String(item.title ?? item.url ?? 'Resultado'),
      url: String(item.url ?? ''),
      snippet: String(item.content ?? '').slice(0, 600),
    }))
  }

  const seen = new Set<string>()
  const clean = results.filter((item) => {
    try {
      const url = new URL(item.url)
      if (url.protocol !== 'https:' || !item.title.trim() || seen.has(url.hostname + url.pathname)) return false
      seen.add(url.hostname + url.pathname)
      // Evita que una búsqueda configurada en español/inglés se llene de resultados CJK por errores del proveedor.
      if (language === 'es' && /[\\u3040-\\u30ff\\u3400-\\u9fff\\uac00-\\ud7af]/.test(item.title + ' ' + item.snippet)) return false
      return true
    } catch { return false }
  }).slice(0, 10)

  if (/^youtube(\\.com)?$/i.test(q)) {
    const official: SearchResult = { title: 'YouTube — videos, canales y música', url: 'https://www.youtube.com/', snippet: 'Sitio oficial de YouTube. Explorá videos, canales y contenido.' }
    return [official, ...clean.filter((item) => new URL(item.url).hostname.endsWith('youtube.com'))].slice(0, 10)
  }
  return clean
}

export interface SearchImageResult { url: string; pageUrl: string; description: string }

export async function imageSearch(query: string, signal?: AbortSignal): Promise<SearchImageResult[]> {
  const q = query.slice(0, 400)
  const braveKey = Deno.env.get('BRAVE_API_KEY')
  const tavilyKey = Deno.env.get('TAVILY_API_KEY')

  // Brave se prioriza para imágenes porque devuelve URLs directas y metadatos de origen.
  if (braveKey) {
    try {
      const params = new URLSearchParams({ q, count: '8', country: 'AR', search_lang: 'es', safesearch: 'strict' })
      const response = await fetch('https://api.search.brave.com/res/v1/images/search?' + params.toString(), {
        signal,
        headers: { Accept: 'application/json', 'X-Subscription-Token': braveKey },
      })
      if (!response.ok) throw new Error('image_search_http_' + response.status)
      const payload = await response.json()
      const results = (Array.isArray(payload.results) ? payload.results : []).slice(0, 8).flatMap((item: any) => {
        const url = typeof item?.thumbnail?.src === 'string' ? item.thumbnail.src : item?.properties?.url
        const pageUrl = typeof item?.url === 'string' ? item.url : ''
        if (typeof url !== 'string' || !(url.startsWith('https://') || url.startsWith('http://'))) return []
        const description = [item.title, item.source].filter((value) => typeof value === 'string' && value.trim()).join(' · ') || 'Imagen encontrada en Internet'
        return [{ url, pageUrl, description: description.slice(0, 240) }]
      })
      if (results.length) return results
    } catch (error) {
      if (!tavilyKey || (error as Error)?.name === 'AbortError') throw error
    }
  }

  // Tavily queda como alternativa si Brave no está configurado o no devuelve imágenes.
  if (tavilyKey) {
    const response = await fetch('https://api.tavily.com/search', {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tavilyKey },
      body: JSON.stringify({
        query: q, max_results: 5, search_depth: 'basic',
        include_images: true, include_image_descriptions: true,
      }),
    })
    if (!response.ok) throw new Error('image_search_http_' + response.status)
    const payload = await response.json()
    return (Array.isArray(payload.images) ? payload.images : []).slice(0, 8).flatMap((item: any) => {
      const url = typeof item?.url === 'string' ? item.url : ''
      if (!(url.startsWith('https://') || url.startsWith('http://'))) return []
      const pageUrl = typeof item?.page_url === 'string' ? item.page_url : ''
      return [{ url, pageUrl, description: String(item.description ?? 'Imagen encontrada en Internet').slice(0, 240) }]
    })
  }

  throw new Error('image_search_not_configured')
}
