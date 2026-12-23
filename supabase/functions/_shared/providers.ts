// Capa central de proveedores. Para sumar uno nuevo con API distinta: implementá ProviderAdapter y registralo en ADAPTERS.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { HttpError } from './cors.ts'
import { parseOpenAIStream, type StreamEvent } from './sse.ts'

export interface ProviderRow { id: string; slug: string; name: string; kind: string; base_url: string; api_key_env: string; enabled: boolean; rpm_limit: number | null; daily_request_limit: number | null }
export interface ModelRow { id: string; provider_id: string; model_key: string; display_name: string; enabled: boolean; supports_vision: boolean; context_window: number | null; max_output_tokens: number | null; user_rpm_limit: number }
export type ChatPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string | ChatPart[] }
export interface StreamArgs { provider: ProviderRow; apiKey: string; model: ModelRow; messages: ChatMessage[]; maxTokens?: number; temperature?: number; signal: AbortSignal; onRateLimitWait?: (retryInSeconds: number) => void }

export interface ProviderAdapter { stream(a: StreamArgs): AsyncGenerator<StreamEvent> }

/** Errores del proveedor => código estable + mensaje seguro para el usuario. */
export class ProviderError extends Error {
  constructor(public code: string, message: string, public status = 502) { super(message) }
}
function providerErrorDetail(raw: string): string {
  try {
    const payload = JSON.parse(raw)
    const value = payload?.error?.message ?? payload?.message ?? payload?.error ?? ''
    return typeof value === 'string' ? value.replace(/[\\r\\n\\t]+/g, ' ').slice(0, 240) : ''
  } catch {
    return raw.replace(/[\\r\\n\\t]+/g, ' ').slice(0, 240)
  }
}
export function classifyProviderStatus(status: number, rawBody = '', retryAfter = ''): ProviderError {
  const detail = providerErrorDetail(rawBody)
  const normalized = detail.toLowerCase()
  const retry = retryAfter && /^\\d+(?:\\.\\d+)?$/.test(retryAfter) ? ' Reintentá dentro de ' + Math.ceil(Number(retryAfter)) + ' segundos.' : ''
  if (status === 401 || status === 403) return new ProviderError('provider_auth', 'El proveedor rechazó la credencial del servidor. Revisá la configuración de la clave API.')
  if (status === 429) {
    const reason = /tokens? per day|daily token|t[p]d|per-day token/.test(normalized)
      ? 'El proveedor indica un límite diario de tokens.'
      : /requests? per minute|rpm|per minute/.test(normalized)
        ? 'El proveedor indica un límite de solicitudes por minuto.'
        : /tokens? per minute|tpm|per minute token/.test(normalized)
          ? 'El proveedor indica un límite de tokens por minuto.'
          : 'El proveedor rechazó la solicitud por límite de uso (HTTP 429).'
    return new ProviderError('provider_rate_limited', reason + (detail ? ' Detalle: ' + detail : '') + retry + ' Este límite es independiente del cupo interno de Cut-real.', 429)
  }
  if (status === 400 || status === 404 || status === 422) return new ProviderError('provider_bad_request', 'El proveedor no aceptó la solicitud (HTTP ' + status + ').' + (detail ? ' Detalle: ' + detail : ''))
  return new ProviderError('provider_unavailable', 'El proveedor no está disponible (HTTP ' + (status || 'sin respuesta') + ').' + (detail ? ' Detalle: ' + detail : ''))
}

function providerRetryDelay(res: Response, rawBody: string): number | null {
  if (res.status !== 429) return null
  const detail = providerErrorDetail(rawBody).toLowerCase()
  // Los límites diarios y por solicitud no se resuelven esperando: solo TPM/RPM.
  if (/per day|daily|per request|maximum context|context length|too many tokens in one request/.test(detail)) return null
  const retryAfter = res.headers.get('retry-after')?.trim() ?? ''
  if (retryAfter) {
    const seconds = Number(retryAfter)
    if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1000)
    const date = Date.parse(retryAfter)
    if (Number.isFinite(date)) return Math.max(0, date - Date.now())
  }
  const match = detail.match(/(?:try again|retry|reset|available)\\s+(?:in|after)\\s+(\\d+(?:\\.\\d+)?)\\s*(ms|milliseconds?|s|sec(?:onds?)?|m|min(?:utes?)?)/i)
  if (match) {
    const n = Number(match[1]), unit = match[2].toLowerCase()
    return Math.ceil(n * (unit.startsWith('m') ? 60000 : unit === 'ms' || unit.startsWith('millisecond') ? 1 : 1000))
  }
  if (/tokens? per minute|\\btpm\\b|requests? per minute|\\brpm\\b/.test(detail)) return 15000
  return null
}

async function retryDelay(ms: number, signal: AbortSignal): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new DOMException('La solicitud fue cancelada.', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

async function fetchProviderResponse(url: string, init: RequestInit, signal: AbortSignal, onRateLimitWait?: (retryInSeconds: number) => void): Promise<Response> {
  let rateRetries = 0
  let transientRetries = 0
  while (true) {
    if (signal.aborted) throw new DOMException('La solicitud fue cancelada.', 'AbortError')
    let res: Response
    try {
      res = await fetch(url, { ...init, signal })
    } catch (error) {
      if (signal.aborted || (error as Error)?.name === 'AbortError') throw error
      if (transientRetries++ >= 2) throw new ProviderError('provider_unavailable', 'No se pudo conectar con el proveedor después de varios intentos.')
      await retryDelay(500 * transientRetries, signal)
      continue
    }
    if (res.ok && res.body) return res
    const rawBody = await res.text().catch(() => '')
    const waitMs = providerRetryDelay(res, rawBody)
    if (waitMs !== null && rateRetries < 4 && waitMs <= 120_000) {
      rateRetries++
      onRateLimitWait?.(Math.ceil(waitMs / 1000))
      await retryDelay(Math.max(1000, waitMs) + 250, signal)
      continue
    }
    const retryable = (res.status >= 500 && res.status <= 599) || (res.ok && !res.body)
    if (retryable && transientRetries++ < 2) {
      await retryDelay(500 * transientRetries, signal)
      continue
    }
    throw classifyProviderStatus(res.status, rawBody, res.headers.get('retry-after') ?? '')
  }
}

const openAICompatible: ProviderAdapter = {
  async *stream({ provider, apiKey, model, messages, maxTokens, temperature, signal, onRateLimitWait }) {
    const res = await fetchProviderResponse(`${provider.base_url.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: model.model_key, messages, stream: true, stream_options: { include_usage: true },
        max_tokens: Math.min(maxTokens ?? model.max_output_tokens ?? 4096, model.max_output_tokens ?? 4096),
        temperature: temperature ?? 0.7,
      }),
    }, signal, onRateLimitWait)
    yield* parseOpenAIStream(res.body!)
  },
}
const ADAPTERS: Record<string, ProviderAdapter> = { openai_compatible: openAICompatible }

export async function loadModel(db: SupabaseClient, modelId: string): Promise<{ model: ModelRow; provider: ProviderRow; apiKey: string }> {
  const { data: model } = await db.from('cr_models').select('*').eq('id', modelId).maybeSingle()
  if (!model || !model.enabled) throw new HttpError(400, 'model_unavailable', 'Ese modelo no está disponible.')
  const { data: provider } = await db.from('cr_providers').select('*').eq('id', model.provider_id).maybeSingle()
  if (!provider || !provider.enabled) throw new HttpError(400, 'model_unavailable', 'El proveedor de ese modelo está deshabilitado.')
  // Selección de credencial del lado servidor. Las claves de respaldo se usan para distribuir
  // solicitudes normales entre credenciales configuradas; no se rota ante errores 429
  // ni se intenta eludir límites de cuota del proveedor.
  const envNames = provider.slug === 'groq'
    ? ['GROQ_API_KEY', 'GROQ_API_KEY_SLOT_2', 'GROQ_API_KEY_SLOT_3', 'GROQ_API_KEY_SLOT_4', 'GROQ_API_KEY_SLOT_5']
    : provider.slug === 'gemini'
      ? ['GEMINI_API_KEY', 'GEMINI_API_KEY_SLOT_2', 'GEMINI_API_KEY_SLOT_3']
      : [provider.api_key_env]
  const keys = [...new Set(envNames.map((name) => Deno.env.get(name)?.trim()).filter((key): key is string => !!key))]
  if (!keys.length) throw new HttpError(503, 'provider_not_configured', `El proveedor ${provider.name} todavía no tiene su clave configurada en el servidor.`)
  const apiKey = keys[Math.floor(Math.random() * keys.length)]
  return { model, provider, apiKey }
}

export function streamFromProvider(a: StreamArgs): AsyncGenerator<StreamEvent> {
  const adapter = ADAPTERS[a.provider.kind]
  if (!adapter) throw new ProviderError('provider_unsupported', 'Tipo de proveedor no soportado.')
  return adapter.stream(a)
}

/** Límites globales del proveedor (por minuto y por día). */
export async function checkProviderLimits(db: SupabaseClient, provider: ProviderRow) {
  if (provider.rpm_limit) {
    const { data } = await db.rpc('cr_rate_limit', { p_key: `prov:${provider.id}`, p_limit: provider.rpm_limit, p_window_seconds: 60 })
    if (data === false) throw new HttpError(429, 'provider_rate_limited', 'El proveedor está al límite de solicitudes por minuto. Probá de nuevo en un momento.')
  }
  if (provider.daily_request_limit) {
    const since = new Date(); since.setUTCHours(0, 0, 0, 0)
    const { count } = await db.from('cr_usage_events').select('id', { count: 'exact', head: true })
      .eq('provider_id', provider.id).in('kind', ['chat', 'api']).gte('created_at', since.toISOString())
    if ((count ?? 0) >= provider.daily_request_limit) throw new HttpError(429, 'provider_daily_limit', 'Se alcanzó el límite diario configurado para este proveedor.')
  }
}
