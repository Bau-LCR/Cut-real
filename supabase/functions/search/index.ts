import { corsHeaders, errorResponse, HttpError, json } from '../_shared/cors.ts'
import { authenticate, logUsage, rateLimit } from '../_shared/supabase.ts'
import { searchProvider, webSearch } from '../_shared/search.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed', 'Método no permitido.')
    const ctx = await authenticate(req)
    const body = await req.json().catch(() => null)
    const query = typeof body?.query === 'string' ? body.query.trim() : ''
    const blockedIntent = /\\b(?:buy|purchase|obtain|where to get|download|find|search for|buying|comprar|conseguir|obtener|donde comprar|donde conseguir|buscar|buscame|encontrar)\\b.{0,70}\\b(?:firearms?|guns?|ammunition|explosives?|weapons?|knives|tasers?|pepper spray|drugs?|narcotics?|cocaine|methamphetamine|opioids?|steroids?|vapes?|cigarettes?|alcohol|betting|sports betting|online casino|gambling|apuestas|casino|armas?|municiones|explosivos?|cuchillos?|drogas?|estupefacientes|cocaina|metanfetamina|esteroides|vapeadores?|cigarrillos?|alcohol|juegos de azar)\\b/i
    if (blockedIntent.test(query)) throw new HttpError(400, 'restricted_search', 'No puedo ayudar a localizar productos, servicios o contenido de riesgo. Puedo ofrecer información general y orientada a la seguridad.')
    if (!query || query.length > 300) throw new HttpError(400, 'invalid_query', 'Escribí una búsqueda de hasta 300 caracteres.')
    if (!searchProvider()) throw new HttpError(503, 'search_not_configured', 'El buscador no está configurado en el servidor.')
    await rateLimit(ctx.db, 'web-search:' + ctx.userId, 30, 60)
    const results = await webSearch(query)
    await logUsage(ctx.db, { userId: ctx.userId, kind: 'search', status: 'ok' })
    return json(req, { query, results, count: results.length })
  } catch (error) {
    return errorResponse(req, error)
  }
})
