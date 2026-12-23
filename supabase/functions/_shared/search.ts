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
      body: JSON.stringify({ query: q, max_results: 20, search_depth: 'advanced', topic: 'general', include_answer: false }),
    })
    if (!response.ok) throw new Error('search_http_' + response.status)
    const payload = await response.json()
    const allTavilyResults = (payload.results ?? [])
    hasMore = allTavilyResults.length > (offset + 1) * 10 && offset < 9
    results = allTavilyResults.slice(offset * 10, offset * 10 + 10).map((item: any) => ({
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

  const wantsDefinitions = /\b(que es|qué es|definicion|definición|significado|meaning|definition)\b/i.test(q)
  const terms = q.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(term => term.length > 1)
  const ranked = clean.map((item, index) => {
    const title = item.title.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    const snippet = item.snippet.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    const host = new URL(item.url).hostname.toLowerCase().replace(/^www\./, '')
    let score = 0
    if (title.includes(q.toLocaleLowerCase())) score += 12
    for (const term of terms) {
      if (title.includes(term)) score += 4
      if (host.includes(term)) score += 5
      if (snippet.includes(term)) score += 1
    }
    if (!wantsDefinitions && /(^|\.)((es\.)?wikipedia\.org|wiktionary\.org|dictionary\.com|thefreedictionary\.com)$/.test(host)) score -= 5
    if (!wantsDefinitions && /\b(definicion|definition|meaning|que es|qué es)\b/i.test(item.title + ' ' + item.snippet)) score -= 3
    return { item, score, index }
  }).sort((a, b) => b.score - a.score || a.index - b.index).map(entry => entry.item)
  clean.splice(0, clean.length, ...ranked.slice(0, 20))

  searchCache.set(cacheKey, { expiresAt: Date.now() + 180_000, results: clean, hasMore })
  if (searchCache.size > 500) {
    const oldest = searchCache.keys().next().value
    if (oldest) searchCache.delete(oldest)
  }
  return { results: clean, hasMore }
}

export interface SearchImageResult { url: string; pageUrl: string; description: string; fallbackUrl?: string }

async function commonsImageSearch(query: string, page = 0, signal?: AbortSignal): Promise<{ results: SearchImageResult[]; hasMore: boolean }> {
  const params = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search',
    gsrsearch: query.slice(0, 300), gsrnamespace: '6',
    gsrlimit: '50', gsroffset: String(Math.max(0, Math.min(450, page * 50))),
    prop: 'imageinfo', iiprop: 'url', iiurlwidth: '800',
    origin: '*',
  })
  const response = await fetch('https://commons.wikimedia.org/w/api.php?' + params.toString(), {
    signal, headers: { Accept: 'application/json', 'User-Agent': 'CutRealSearch/2.0 (https://bau-lcr.github.io/Cut-real/)' },
  })
  if (!response.ok) throw new Error('commons_image_http_' + response.status)
  const payload = await response.json()
  const pages = Object.values(payload.query?.pages ?? {}) as any[]
  const results = pages.flatMap((item: any) => {
    const info = item?.imageinfo?.[0]
    const url = typeof info?.url === 'string' ? info.url : info?.thumburl
    const fallbackUrl = typeof info?.thumburl === 'string' && info.thumburl !== url ? info.thumburl : undefined
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return []
    const title = String(item.title ?? 'Imagen de Wikimedia Commons').replace(/^File:/i, '')
    return [{ url, fallbackUrl, pageUrl: 'https://commons.wikimedia.org/?curid=' + encodeURIComponent(String(item.pageid ?? '')), description: title.slice(0, 240) }]
  })
  return { results, hasMore: !!payload.continue && page < 9 }
}

async function openverseImageSearch(query: string, page = 0, signal?: AbortSignal): Promise<{ results: SearchImageResult[]; hasMore: boolean }> {
  const params = new URLSearchParams({ q: query.slice(0, 300), page_size: '20', page: String(page + 1), mature: 'false' })
  const response = await fetch('https://api.openverse.org/v1/images/?' + params.toString(), {
    signal, headers: { Accept: 'application/json', 'User-Agent': 'CutRealSearch/2.1 (https://bau-lcr.github.io/Cut-real/)' },
  })
  if (!response.ok) throw new Error('openverse_image_http_' + response.status)
  const payload = await response.json()
  const results = (Array.isArray(payload.results) ? payload.results : []).flatMap((item: any) => {
    const url = typeof item?.url === 'string' ? item.url : item?.thumbnail
    const fallbackUrl = typeof item?.thumbnail === 'string' && item.thumbnail !== url ? item.thumbnail : undefined
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return []
    return [{
      url, fallbackUrl,
      pageUrl: typeof item?.foreign_landing_url === 'string' ? item.foreign_landing_url : (typeof item?.detail_url === 'string' ? item.detail_url : ''),
      description: [item?.title, item?.creator, item?.license].filter(Boolean).join(' · ') || 'Imagen de Openverse',
    }]
  })
  const total = Number(payload.result_count ?? 0)
  return { results, hasMore: total > (page + 1) * 20 && page < 9 }
}

export async function imageSearchPage(query: string, signal?: AbortSignal, page = 0): Promise<{ results: SearchImageResult[]; hasMore: boolean }> {
  const q = query.trim().slice(0, 400)
  const braveKey = Deno.env.get('BRAVE_API_KEY')
  const tavilyKey = Deno.env.get('TAVILY_API_KEY')
  const offset = Math.max(0, Math.min(9, Math.floor(page)))
  const sources: Array<{ results: SearchImageResult[]; hasMore: boolean }> = []

  if (braveKey) {
    try {
      const params = new URLSearchParams({ q, count: '20', offset: String(offset), safesearch: 'strict' })
      const response = await fetch('https://api.search.brave.com/res/v1/images/search?' + params.toString(), {
        signal, headers: { Accept: 'application/json', 'X-Subscription-Token': braveKey },
      })
      if (!response.ok) throw new Error('image_search_http_' + response.status)
      const payload = await response.json()
      const results = (Array.isArray(payload.results) ? payload.results : []).flatMap((item: any) => {
        const originalUrl = typeof item?.properties?.url === 'string' ? item.properties.url : ''
        const thumbnailUrl = typeof item?.thumbnail?.src === 'string' ? item.thumbnail.src : ''
        const url = originalUrl || thumbnailUrl
        const fallbackUrl = originalUrl && thumbnailUrl && originalUrl !== thumbnailUrl ? thumbnailUrl : undefined
        const pageUrl = typeof item?.url === 'string' ? item.url : ''
        if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return []
        const description = [item.title, item.source].filter((value) => typeof value === 'string' && value.trim()).join(' · ') || 'Imagen encontrada en Internet'
        return [{ url, fallbackUrl, pageUrl, description: description.slice(0, 240) }]
      })
      if (results.length) sources.push({ results, hasMore: !!payload.query?.more_results_available || results.length >= 20 })
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') throw error
      console.warn('Brave image search unavailable; trying other public image indexes.')
    }
  }

  if (tavilyKey && page === 0) {
    try {
      const response = await fetch('https://api.tavily.com/search', {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tavilyKey },
        body: JSON.stringify({ query: q + ' images photos', max_results: 20, search_depth: 'advanced', include_images: true, include_image_descriptions: true }),
      })
      if (!response.ok) throw new Error('image_search_http_' + response.status)
      const payload = await response.json()
      const results = (Array.isArray(payload.images) ? payload.images : []).flatMap((item: any) => {
        const url = typeof item?.url === 'string' ? item.url : ''
        if (!/^https?:\/\//i.test(url)) return []
        return [{ url, pageUrl: typeof item?.page_url === 'string' ? item.page_url : '', description: String(item.description ?? 'Imagen encontrada en Internet').slice(0, 240) }]
      })
      if (results.length) sources.push({ results, hasMore: results.length >= 20 })
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') throw error
      console.warn('Tavily image search unavailable; trying other public image indexes.')
    }
  }

  const publicLookups = await Promise.allSettled([
    openverseImageSearch(q, page, signal),
    commonsImageSearch(q, page, signal),
  ])
  for (const lookup of publicLookups) {
    if (lookup.status === 'fulfilled') sources.push(lookup.value)
    else if ((lookup.reason as Error)?.name === 'AbortError') throw lookup.reason
  }

  // Algunos índices devuelven solo unos pocos elementos para consultas muy específicas.
  // En ese caso ampliamos con dos variantes, manteniendo la deduplicación final.
  if (page === 0 && sources.reduce((total, source) => total + source.results.length, 0) < 20) {
    const variants = await Promise.allSettled([
      openverseImageSearch(q + ' photo', 0, signal),
      commonsImageSearch(q + ' images', 0, signal),
    ])
    for (const lookup of variants) {
      if (lookup.status === 'fulfilled') sources.push(lookup.value)
      else if ((lookup.reason as Error)?.name === 'AbortError') throw lookup.reason
    }
  }

  const seen = new Set<string>()
  const combined = sources.flatMap(source => source.results).filter(item => {
    const key = item.url.split('#')[0].replace(/[?&](w|width|h|height)=\\d+/g, '')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return { results: combined.slice(0, 50), hasMore: sources.some(source => source.hasMore) && page < 9 }
}

/** Compatibilidad con chat/index.ts, que consume el arreglo simple de imágenes. */
export async function imageSearch(query: string, signal?: AbortSignal): Promise<SearchImageResult[]> {
  return (await imageSearchPage(query, signal, 0)).results
}

export interface SearchVideoResult { url: string; title: string; description: string; thumbnail: string; duration?: string; source?: string }

async function archiveVideoSearch(query: string, page = 0, signal?: AbortSignal): Promise<{ results: SearchVideoResult[]; hasMore: boolean }> {
  const params = new URLSearchParams()
  params.set('q', 'mediatype:movies AND (' + query.slice(0, 250) + ')')
  params.set('fl[]', 'identifier')
  params.append('fl[]', 'title')
  params.append('fl[]', 'description')
  params.set('rows', '20')
  params.set('page', String(page + 1))
  params.set('output', 'json')
  const response = await fetch('https://archive.org/advancedsearch.php?' + params.toString(), {
    signal, headers: { Accept: 'application/json', 'User-Agent': 'CutRealSearch/2.0' },
  })
  if (!response.ok) throw new Error('archive_video_http_' + response.status)
  const payload = await response.json()
  const docs = Array.isArray(payload.response?.docs) ? payload.response.docs : []
  const results = docs.flatMap((item: any) => {
    const id = typeof item?.identifier === 'string' ? item.identifier : ''
    if (!id) return []
    return [{
      url: 'https://archive.org/details/' + encodeURIComponent(id),
      title: String(item.title ?? id).slice(0, 240),
      description: String(item.description ?? 'Video disponible en Internet Archive').replace(/<[^>]*>/g, '').slice(0, 500),
      thumbnail: 'https://archive.org/services/img/' + encodeURIComponent(id),
      source: 'Internet Archive',
    }]
  })
  const total = Number(payload.response?.numFound ?? 0)
  return { results, hasMore: total > (page + 1) * 20 && page < 9 }
}

export async function videoSearch(query: string, signal?: AbortSignal, page = 0): Promise<{ results: SearchVideoResult[]; hasMore: boolean }> {
  const key = Deno.env.get('BRAVE_API_KEY')
  const offset = Math.max(0, Math.min(9, Math.floor(page)))
  if (key) {
    try {
      const params = new URLSearchParams({ q: query.slice(0, 400), count: '20', offset: String(offset), safesearch: 'strict' })
      const response = await fetch('https://api.search.brave.com/res/v1/videos/search?' + params.toString(), {
        signal, headers: { Accept: 'application/json', 'X-Subscription-Token': key },
      })
      if (!response.ok) throw new Error('video_search_http_' + response.status)
      const payload = await response.json()
      const results = (Array.isArray(payload.results) ? payload.results : []).flatMap((item: any) => {
        const url = typeof item?.url === 'string' ? item.url : ''
        if (!/^https?:\/\//i.test(url)) return []
        const thumbnail = item?.thumbnail?.src ?? item?.thumbnail ?? ''
        return [{ url, title: String(item.title ?? url).slice(0, 240), description: String(item.description ?? '').slice(0, 500), thumbnail: typeof thumbnail === 'string' && /^https?:\/\//i.test(thumbnail) ? thumbnail : '', duration: typeof item.duration === 'string' ? item.duration : undefined, source: typeof item.meta_url?.hostname === 'string' ? item.meta_url.hostname : undefined }]
      })
      if (results.length) return { results: results.slice(0, 20), hasMore: !!payload.query?.more_results_available || results.length >= 20 }
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') throw error
      console.warn('Brave video search unavailable; querying video platforms through the web index.')
    }
  }

  const videoQueries = [
    'site:youtube.com/watch ' + query,
    'site:youtube.com/shorts ' + query,
    'site:youtu.be ' + query,
    'site:vimeo.com ' + query,
    'site:dailymotion.com/video ' + query,
  ]
  const lookups = await Promise.allSettled(videoQueries.map(q => webSearch(q, signal, offset)))
  const indexedVideos: SearchVideoResult[] = []
  let webHasMore = false
  for (const lookup of lookups) {
    if (lookup.status === 'rejected') {
      if ((lookup.reason as Error)?.name === 'AbortError') throw lookup.reason
      continue
    }
    webHasMore ||= lookup.value.hasMore
    for (const item of lookup.value.results) {
      try {
        const url = new URL(item.url)
        const host = url.hostname.toLowerCase().replace(/^www\./, '')
        const youtube = host === 'youtu.be' || host.endsWith('youtube.com')
        const youtubeId = host === 'youtu.be' ? url.pathname.slice(1).split('/')[0] : (url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|live|embed)\/([^/?]+)/)?.[1] || '')
        const vimeo = host.endsWith('vimeo.com') && /^\/\d+(?:\/|$)/.test(url.pathname)
        const dailymotion = host.endsWith('dailymotion.com') && url.pathname.startsWith('/video/')
        if (!youtube && !vimeo && !dailymotion) continue
        if (youtube && !url.searchParams.has('v') && !/^\/(?:shorts|live|embed)\//.test(url.pathname) && host !== 'youtu.be') continue
        indexedVideos.push({ url: item.url, title: item.title, description: item.snippet, thumbnail: youtubeId ? 'https://i.ytimg.com/vi/' + encodeURIComponent(youtubeId) + '/hqdefault.jpg' : '', source: host })
      } catch { /* ignora enlaces que no sean URLs HTTP(S) */ }
    }
  }

  let archivePage: { results: SearchVideoResult[]; hasMore: boolean } = { results: [], hasMore: false }
  try { archivePage = await archiveVideoSearch(query, offset, signal) }
  catch (error) { if ((error as Error)?.name === 'AbortError') throw error }

  const combined = [...indexedVideos, ...archivePage.results]
  const seen = new Set<string>()
  const results = combined.filter(item => {
    const key = item.url.split('?')[0]
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, 20)
  return { results, hasMore: (webHasMore || archivePage.hasMore) && offset < 9 }
}
