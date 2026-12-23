// Búsqueda web real. Se prioriza un índice web de propósito general; nunca se simulan resultados.
export interface SearchResult { title: string; url: string; snippet: string }

export function searchProvider(): 'google' | 'brave' | 'tavily' | null {
  // Brave es el proveedor principal: índice general y verticales web/imágenes/vídeos.
  if (Deno.env.get('BRAVE_API_KEY')) return 'brave'
  if (Deno.env.get('TAVILY_API_KEY')) return 'tavily'
  // Compatibilidad temporal para instalaciones antiguas de Google CSE.
  if (Deno.env.get('GOOGLE_CSE_API_KEY') && Deno.env.get('GOOGLE_CSE_CX')) return 'google'
  return null
}

const searchCache = new Map<string, { expiresAt: number; results: SearchResult[]; hasMore: boolean }>()

export async function webSearch(query: string, signal?: AbortSignal, page = 0): Promise<{ results: SearchResult[]; hasMore: boolean }> {
  const provider = searchProvider()
  if (!provider) throw new Error('search_not_configured')
  const q = query.trim().slice(0, 400)
  if (!q) return { results: [], hasMore: false }
  const offset = Math.max(0, Math.min(9, Math.floor(page)))
  const cacheKey = provider + ':' + q.toLocaleLowerCase() + ':' + offset
  const cached = searchCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return { results: cached.results, hasMore: cached.hasMore }
  if (cached) searchCache.delete(cacheKey)

  let results: SearchResult[] = []
  let hasMore = false
  if (provider === 'google') {
    // Programmable Search usa el índice de Google cuando el administrador configura ambas credenciales.
    const params = new URLSearchParams({
      key: Deno.env.get('GOOGLE_CSE_API_KEY')!,
      cx: Deno.env.get('GOOGLE_CSE_CX')!,
      q,
      num: '10',
      start: String(offset * 10 + 1),
      safe: 'active',
    })
    const response = await fetch('https://www.googleapis.com/customsearch/v1?' + params.toString(), { signal })
    if (!response.ok) throw new Error('search_http_' + response.status)
    const payload = await response.json()
    hasMore = !!payload.queries?.nextPage?.length
    results = (payload.items ?? []).slice(0, 10).map((item: any) => ({
      title: String(item.title ?? item.link ?? 'Resultado'),
      url: String(item.link ?? ''),
      snippet: String(item.snippet ?? '').slice(0, 600),
    }))
  } else if (provider === 'brave') {
    // Sin país ni idioma forzados: el índice ordena naturalmente según la consulta.
    const params = new URLSearchParams({ q, count: '20', offset: String(offset), safesearch: 'strict', spellcheck: '1' })
    const response = await fetch('https://api.search.brave.com/res/v1/web/search?' + params.toString(), {
      signal, headers: { Accept: 'application/json', 'X-Subscription-Token': Deno.env.get('BRAVE_API_KEY')! },
    })
    if (!response.ok) throw new Error('search_http_' + response.status)
    const payload = await response.json()
    hasMore = !!payload.query?.more_results_available && offset < 9
    results = (payload.web?.results ?? []).slice(0, 20).map((item: any) => ({
      title: String(item.title ?? item.url ?? 'Resultado'),
      url: String(item.url ?? ''),
      snippet: String(item.description ?? '').replace(/<[^>]+>/g, '').slice(0, 600),
    }))
  } else {
    const response = await fetch('https://api.tavily.com/search', {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + Deno.env.get('TAVILY_API_KEY') },
      body: JSON.stringify({ query: q, max_results: 10, search_depth: 'advanced', topic: 'general', include_answer: false }),
    })
    if (!response.ok) throw new Error('search_http_' + response.status)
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
      const canonical = url.hostname.toLowerCase() + url.pathname.replace(/\/$/, '')
      if (!['https:', 'http:'].includes(url.protocol) || !item.title.trim() || seen.has(canonical)) return false
      seen.add(canonical)
      return true
    } catch { return false }
  }).slice(0, 20)

  searchCache.set(cacheKey, { expiresAt: Date.now() + 180_000, results: clean, hasMore })
  if (searchCache.size > 500) {
    const oldest = searchCache.keys().next().value
    if (oldest) searchCache.delete(oldest)
  }
  return { results: clean, hasMore }
}

export interface SearchImageResult { url: string; pageUrl: string; description: string }

export async function imageSearch(query: string, signal?: AbortSignal, page = 0): Promise<SearchImageResult[]> {
  const q = query.slice(0, 400)
  const braveKey = Deno.env.get('BRAVE_API_KEY')
  const tavilyKey = Deno.env.get('TAVILY_API_KEY')

  // Brave se prioriza para imágenes porque devuelve URLs directas y metadatos de origen.
  if (braveKey) {
    try {
      const params = new URLSearchParams({ q, count: '20', offset: String(Math.max(0, Math.min(9, page))), safesearch: 'strict' })
      const response = await fetch('https://api.search.brave.com/res/v1/images/search?' + params.toString(), {
        signal,
        headers: { Accept: 'application/json', 'X-Subscription-Token': braveKey },
      })
      if (!response.ok) throw new Error('image_search_http_' + response.status)
      const payload = await response.json()
      const results = (Array.isArray(payload.results) ? payload.results : []).slice(0, 20).flatMap((item: any) => {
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

export interface SearchVideoResult { url: string; title: string; description: string; thumbnail: string; duration?: string; source?: string }

export async function videoSearch(query: string, signal?: AbortSignal, page = 0): Promise<SearchVideoResult[]> {
  const key = Deno.env.get('BRAVE_API_KEY')
  if (!key) throw new Error('video_search_not_configured')
  const params = new URLSearchParams({ q: query.slice(0, 400), count: '20', offset: String(Math.max(0, Math.min(9, page))), safesearch: 'strict' })
  const response = await fetch('https://api.search.brave.com/res/v1/videos/search?' + params.toString(), {
    signal, headers: { Accept: 'application/json', 'X-Subscription-Token': key },
  })
  if (!response.ok) throw new Error('video_search_http_' + response.status)
  const payload = await response.json()
  return (Array.isArray(payload.results) ? payload.results : []).slice(0, 20).flatMap((item: any) => {
    const url = typeof item?.url === 'string' ? item.url : ''
    if (!/^https?:\/\//i.test(url)) return []
    const thumbnail = item?.thumbnail?.src ?? item?.thumbnail ?? ''
    return [{ url, title: String(item.title ?? url).slice(0, 240), description: String(item.description ?? '').slice(0, 500), thumbnail: typeof thumbnail === 'string' && /^https?:\/\//i.test(thumbnail) ? thumbnail : '', duration: typeof item.duration === 'string' ? item.duration : undefined, source: typeof item.meta_url?.hostname === 'string' ? item.meta_url.hostname : undefined }]
  })
}
