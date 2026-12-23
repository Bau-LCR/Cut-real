import { corsHeaders, errorResponse, HttpError, json } from '../_shared/cors.ts'
import { authenticate, rateLimit } from '../_shared/supabase.ts'
import { imageSearch, searchProvider, videoSearch, webSearch } from '../_shared/search.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed', 'Método no permitido.')
    const ctx = await authenticate(req)
    const body = await req.json().catch(() => null)
    const query = typeof body?.query === 'string' ? body.query.trim() : ''
    const mode = body?.mode === 'images' || body?.mode === 'videos' ? body.mode : 'web'
    const page = Number.isInteger(body?.page) ? Math.max(0, Math.min(9, body.page)) : 0
    const blockedTopic = /\b(?:firearms?|guns?|ammunition|explosives?|weapons?|knives|tasers?|pepper\s*spray|drugs?|narcotics?|cocaine|methamphetamine|opioids?|steroids?|vapes?|cigarettes?|alcohol|betting|sports\s*betting|online\s*casino|gambling|apuestas|casino|armas?|municiones|explosivos?|cuchillos?|drogas?|estupefacientes|cocaina|metanfetamina|esteroides|vapeadores?|cigarrillos?|juegos\s*de\s*azar|pornography|pornographic|adult\s*content)\b/i
    if (blockedTopic.test(query)) throw new HttpError(400, 'restricted_search', 'No puedo ayudar a localizar contenido de riesgo o no apropiado para menores. Puedo ofrecer información general y orientada a la seguridad.')
    if (!query || query.length > 300) throw new HttpError(400, 'invalid_query', 'Escribí una búsqueda de hasta 300 caracteres.')
    if (mode === 'web' && !searchProvider()) throw new HttpError(503, 'search_not_configured', 'El buscador no está configurado en el servidor.')
    if (mode === 'images' && !Deno.env.get('BRAVE_API_KEY') && !Deno.env.get('TAVILY_API_KEY')) throw new HttpError(503, 'image_search_not_configured', 'La búsqueda de imágenes no está configurada.')
    if (mode === 'videos' && !Deno.env.get('BRAVE_API_KEY')) throw new HttpError(503, 'video_search_not_configured', 'La búsqueda de vídeos requiere una clave de Brave con acceso a Video Search.')
    await rateLimit(ctx.db, 'web-search:' + ctx.userId, 30, 60)
    if (mode === 'images') {
      const results = await imageSearch(query, undefined, page)
      return json(req, { query, mode, page, results, count: results.length, hasMore: results.length === 20 && page < 9 })
    }
    if (mode === 'videos') {
      const results = await videoSearch(query, undefined, page)
      return json(req, { query, mode, page, results, count: results.length, hasMore: results.length === 20 && page < 9 })
    }
    const resultPage = await webSearch(query, undefined, page)
    return json(req, { query, mode, page, results: resultPage.results, count: resultPage.results.length, hasMore: resultPage.hasMore })
  } catch (error) {
    return errorResponse(req, error)
  }
})
