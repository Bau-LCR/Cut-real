import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../store/auth'
import { useChat } from '../store/chat'
import { useSpeech } from '../store/speech'
import { useUi } from '../store/ui'
import { X } from './icons'

export const PRIVACY_TEXT = 'Cut-real 2 es un servicio privado de acceso restringido: iniciar sesión o registrarse no habilita automáticamente una cuenta; el propietario o un administrador debe aprobar el acceso. Cut-real almacena datos de cuenta, configuración, conversaciones, archivos adjuntos y proyectos para prestar el servicio. Cada proyecto puede conservar una conversación privada asociada para mantener continuidad. Cuando pedís continuar un trabajo o resumir chats anteriores, Cut-real puede recuperar resúmenes y mensajes recientes de hasta ocho conversaciones de tu misma cuenta; este contexto es limitado y no sustituye el historial completo. Conciencia es un espacio persistente exclusivo del propietario, con recuerdos, ideas, conceptos, propuestas de reflexión y solicitudes de olvido guardadas en una tabla protegida por políticas de acceso. Si autorizás Memory Task con permisos de lectura y escritura, Q Real puede guardar intercambios completados como conocimiento externo y recuperar recuerdos relevantes en futuras conversaciones; podés revocar esos permisos desde esta misma sección. Las órdenes explícitas de recordar u olvidar se procesan desde el chat cuando la operación está disponible. La reflexión automática es opcional, se ejecuta mientras el panel Conciencia permanece abierto tras ocho mensajes nuevos y consume tokens del modelo seleccionado; las propuestas quedan pendientes de aprobación. El dictado puede usar el reconocimiento de voz del navegador y enviar audio al servicio de reconocimiento que el navegador tenga configurado. El uso de chat tiene un límite de referencia de 70.000 tokens por usuario y día, con renovación diaria a las 00:00 UTC; el consumo se estima cuando el proveedor no informa el uso exacto. Las funciones de IA, búsqueda web, voz y análisis de archivos pueden enviar el contenido estrictamente necesario a proveedores externos configurados por el administrador; esos proveedores lo procesan según sus propias condiciones y políticas. No ingreses contraseñas, datos bancarios, documentos de identidad ni información sensible propia o de terceros. El acceso administrativo a conversaciones y datos debe limitarse a soporte o revisión de reportes, exige un motivo y queda registrado cuando la función de auditoría está disponible. Podés solicitar información, corrección o eliminación de tus datos contactando al responsable del proyecto. Los datos pueden conservarse mientras sean necesarios para prestar el servicio, mantener la seguridad y cumplir obligaciones aplicables. Este aviso es informativo, no constituye asesoramiento legal y no reemplaza las políticas de los proveedores.'

interface Grant { id: string; integration_id: string; scopes: string[]; granted_at: string; integration: string }
interface AvailableIntegration { id: string; name: string; slug: string; allowed_scopes: string[] }

export function Settings() {
  const { me, voice, appearance, webSearchDefault, defaultModelId, privacyAck, updateProfile, saveSettings } = useAuth()
  const models = useChat((s) => s.models)
  const setSettings = useUi((s) => s.setSettings)
  const toast = useUi((s) => s.toast)
  const [name, setName] = useState(me?.display_name ?? '')
  const [grants, setGrants] = useState<Grant[]>([])
  const [availableIntegrations, setAvailableIntegrations] = useState<AvailableIntegration[]>([])
  const [selectedScopes, setSelectedScopes] = useState<Record<string, string[]>>({})
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([])
  const [tokenUsage, setTokenUsage] = useState<{ used: number; limit: number | null; unlimited: boolean; resets_at: string } | null>(null)
  const [usageClock, setUsageClock] = useState(Date.now())
  const [appearanceSaving, setAppearanceSaving] = useState(false)
  const [chessUnlocked, setChessUnlocked] = useState(false)
  const [chessStats, setChessStats] = useState({ wins: 0, losses: 0, draws: 0 })
  const [chessNickname, setChessNickname] = useState('')
  const [chessAvatar, setChessAvatar] = useState<string | null>(null)
  const [chessProfileSaving, setChessProfileSaving] = useState(false)
  const [chessAvatarSaving, setChessAvatarSaving] = useState(false)

  const changeAppearance = async (value: 'original' | 'white' | 'liquid-glass' | 'cybercore' | 'chess' | 'vento-grid' | 'obsidian' | 'pirate-gold', label: string) => {
    if (appearanceSaving || value === appearance) return
    setAppearanceSaving(true)
    try {
      await saveSettings({ appearance: value })
      toast('info', `Apariencia ${label} guardada en tu cuenta.`)
    } catch (e) { toast('error', (e as Error).message) }
    finally { setAppearanceSaving(false) }
  }

  const loadGrants = async () => {
    const [{ data: g, error: grantError }, { data: i, error: integrationError }] = await Promise.all([
      supabase.from('cr_integration_grants').select('id, scopes, granted_at, integration_id').is('revoked_at', null),
      supabase.from('cr_integrations').select('id, name, slug, allowed_scopes').eq('status', 'enabled'),
    ])
    if (grantError || integrationError) throw new Error('No se pudieron cargar las integraciones autorizadas.')
    setGrants((g ?? []).map((x: any) => ({
      id: x.id, integration_id: x.integration_id, scopes: x.scopes ?? [], granted_at: x.granted_at,
      integration: i?.find((y: any) => y.id === x.integration_id)?.name ?? 'Integración',
    })))
    setAvailableIntegrations((i ?? []) as AvailableIntegration[])
    setSelectedScopes((previous) => {
      const next = { ...previous }
      for (const item of i ?? []) {
        if (!(item.id in next)) next[item.id] = (g ?? []).find((grant: any) => grant.integration_id === item.id)?.scopes ?? []
      }
      return next
    })
  }
  useEffect(() => { void loadGrants().catch((e) => toast('error', (e as Error).message)) }, [])
  useEffect(() => { if (me?.userId) void supabase.from('cr_chess_player_stats').select('display_name,avatar_url').eq('user_id', me.userId).maybeSingle().then(({ data }) => { setChessNickname(data?.display_name ?? ''); setChessAvatar(data?.avatar_url ?? null) }) }, [me?.userId])
  const saveChessProfile = async () => {
    if (!me?.userId) return
    const clean = chessNickname.trim().replace(/\s+/g, ' ')
    if (clean.length < 2 || clean.length > 20) { toast('error', 'El apodo debe tener entre 2 y 20 caracteres.'); return }
    setChessProfileSaving(true)
    try {
      const { error } = await supabase.from('cr_chess_player_stats').upsert({ user_id: me.userId, display_name: clean, avatar_url: chessAvatar }, { onConflict: 'user_id' })
      if (error) throw error
      try { localStorage.setItem('cutreal.chess.profile.' + me.userId, JSON.stringify({ nickname: clean, avatarUrl: chessAvatar })) } catch {}
      window.dispatchEvent(new Event('cutreal:chess-profile-updated'))
      toast('info', 'Perfil de ajedrez guardado.')
    } catch (error) { toast('error', (error as Error).message || 'No se pudo guardar el perfil de ajedrez.') }
    finally { setChessProfileSaving(false) }
  }
  const uploadChessAvatar = async (file: File) => {
    if (!me?.userId) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) { toast('error', 'Elegí una imagen JPG, PNG o WebP de hasta 2 MB.'); return }
    setChessAvatarSaving(true)
    try {
      const ext = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp'
      const path = me.userId + '/avatar-' + Date.now() + '.' + ext
      const { error: uploadError } = await supabase.storage.from('cr-chess-avatars').upload(path, file, { contentType: file.type, upsert: false, cacheControl: '3600' })
      if (uploadError) throw uploadError
      const { data } = supabase.storage.from('cr-chess-avatars').getPublicUrl(path)
      setChessAvatar(data.publicUrl)
      const currentName = chessNickname.trim() || ('Jugador-' + me.userId.slice(0, 6))
      const { error } = await supabase.from('cr_chess_player_stats').upsert({ user_id: me.userId, display_name: currentName, avatar_url: data.publicUrl }, { onConflict: 'user_id' })
      if (error) throw error
      try { localStorage.setItem('cutreal.chess.profile.' + me.userId, JSON.stringify({ nickname: currentName, avatarUrl: data.publicUrl })) } catch {}
      window.dispatchEvent(new Event('cutreal:chess-profile-updated'))
      toast('info', 'Fotografía de ajedrez actualizada.')
    } catch (error) { toast('error', (error as Error).message || 'No se pudo subir la fotografía.') }
    finally { setChessAvatarSaving(false) }
  }
  useEffect(() => { if (me?.userId) void supabase.from('cr_chess_games').select('result').eq('user_id', me.userId).not('result','is',null).then(({ data }) => { const rows=data??[]; setChessUnlocked(rows.length >= 2); setChessStats({wins:rows.filter((r:any)=>r.result==='white').length,losses:rows.filter((r:any)=>r.result==='black'||r.result==='resigned').length,draws:rows.filter((r:any)=>r.result==='draw').length}) }) }, [me?.userId])
  useEffect(() => {
    let active = true
    const loadUsage = async () => {
      const { data, error } = await supabase.rpc('cr_get_my_token_usage')
      if (!active) return
      if (!error && data) setTokenUsage(data as { used: number; limit: number | null; unlimited: boolean; resets_at: string })
    }
    void loadUsage()
    const refresh = window.setInterval(() => { void loadUsage(); setUsageClock(Date.now()) }, 30000)
    return () => { active = false; window.clearInterval(refresh) }
  }, [])
  useEffect(() => {
    if (typeof speechSynthesis === 'undefined') return
    const loadVoices = () => setBrowserVoices(speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('es')))
    loadVoices()
    speechSynthesis.addEventListener('voiceschanged', loadVoices)
    return () => speechSynthesis.removeEventListener('voiceschanged', loadVoices)
  }, [])
  const authorizeIntegration = async (integrationId: string) => {
    const scopes = selectedScopes[integrationId] ?? []
    try {
      const { error } = await supabase.rpc('cr_grant_my_integration', { p_integration_id: integrationId, p_scopes: scopes })
      if (error) throw error
      toast('info', 'Autorización guardada.')
      await loadGrants()
    } catch (e) { toast('error', (e as Error).message) }
  }
  const guard = (p: PromiseLike<unknown>) => Promise.resolve(p).catch((e) => toast('error', (e as Error).message))

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && setSettings(false)}>
      <div className="modal settings-modal" role="dialog" aria-modal="true" aria-label="Configuración">
        <h2>Configuración <button className="icon-btn" onClick={() => setSettings(false)} aria-label="Cerrar"><X /></button></h2>
        <p className="hint">{me?.email}</p>
        <section className="panel" aria-label="Uso de tokens">
          <h3>Uso de tokens</h3>
          {tokenUsage ? <>
            <div className="row"><strong>{tokenUsage.used.toLocaleString('es-AR')} tokens</strong><span className="grow" /><span className="hint">{tokenUsage.unlimited ? 'Sin límite diario' : 'de ' + (tokenUsage.limit ?? 70000).toLocaleString('es-AR')}</span></div>
            {!tokenUsage.unlimited && <div className="usage-meter" role="progressbar" aria-valuenow={Math.min(100, Math.round(tokenUsage.used / (tokenUsage.limit ?? 70000) * 100))} aria-valuemin={0} aria-valuemax={100}>
              <span style={{ width: Math.min(100, tokenUsage.used / (tokenUsage.limit ?? 70000) * 100) + '%' }} />
            </div>}
            <p className="hint">{tokenUsage.unlimited
              ? 'Tu cuenta administrativa no tiene un límite diario interno. El consumo se sigue registrando.'
              : 'Consumo acumulado de hoy en todos tus chats. Se renueva en ' + (() => { const ms = Math.max(0, new Date(tokenUsage.resets_at).getTime() - usageClock); const h = Math.floor(ms / 3600000); const m = Math.floor((ms % 3600000) / 60000); return h + ' h ' + m + ' min' })() + ' (00:00 UTC).'}
            </p>
          </> : <p className="hint">Cargando consumo de tokens…</p>}
        </section>

        <section className="settings-section settings-appearance">
        <div className="settings-section-heading"><div><h3>Apariencia</h3><p className="hint">Elegí un tema visual para tu cuenta.</p></div><span className="settings-section-tag">PERSONALIZACIÓN</span></div>
        <p className="hint">El cambio se guarda y se sincroniza automáticamente entre tus dispositivos.</p>
        <div className="appearance-options" role="group" aria-label="Estilo de apariencia">
          {([
            { id: 'original', name: 'Original', desc: 'Diseño actual · carbón y azul', swatch: 'appearance-swatch-original' },
            { id: 'white', name: 'White', desc: 'Interfaz clara y luminosa', swatch: 'appearance-swatch-white' },
            { id: 'liquid-glass', name: 'Liquid Glass', desc: 'Cristal azul translúcido y reflejos', swatch: 'appearance-swatch-glass' },
            { id: 'cybercore', name: 'Cybercore', desc: 'Cromo, neón y futurismo Y2K', swatch: 'appearance-swatch-cyber' },
            { id: 'vento-grid', name: 'Vento Grid', desc: 'Glass claro, blanco perla y azul suave', swatch: 'appearance-swatch-vento' },
            { id: 'obsidian', name: 'Obsidian', desc: 'Grafito mineral, violeta tenue y paneles profundos', swatch: 'appearance-swatch-obsidian' },
            { id: 'pirate-gold', name: 'Tienda Pirata', desc: 'Oro metálico, amarillo brillante y blanco perlado', swatch: 'appearance-swatch-pirate' },
            ...(chessUnlocked ? [{ id: 'chess' as const, name: 'Ajedrez', desc: 'Desbloqueado al vencer a Moisés', swatch: 'appearance-swatch-chess' }] : []),
          ] as const).map((style) => (
            <button key={style.id} type="button" className={`appearance-option ${appearance === style.id ? 'selected' : ''}`} aria-pressed={appearance === style.id}
              disabled={appearanceSaving} onClick={() => void changeAppearance(style.id, style.name)}>
              <span className={`appearance-swatch ${style.swatch}`} aria-hidden="true"><i /><i /><i /></span>
              <span className="appearance-copy"><strong>{style.name}</strong><small>{style.desc}</small></span>
              <span className="appearance-check" aria-hidden="true">{appearance === style.id ? '✓' : ''}</span>
            </button>
          ))}
        </div>
        {appearanceSaving && <p className="hint" role="status">Guardando apariencia…</p>}
        </section>

        <section className="settings-section"><div className="settings-section-heading"><h3>Perfil</h3><span className="settings-section-tag">CUENTA</span></div>
        <div className="row">
          <input className="field grow" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} aria-label="Nombre para mostrar" />
          <button className="btn" disabled={!name.trim() || name === me?.display_name} onClick={() => guard(updateProfile(name).then(() => toast('info', 'Nombre actualizado.')))}>Guardar</button>
        </div>

        </section>
        <section className="settings-section">
          <div className="settings-section-heading"><h3>Perfil de ajedrez</h3><span className="settings-section-tag">AJEDREZ</span></div>
          <p className="hint">Tu apodo y fotografía se muestran en las salas y en la clasificación de ajedrez.</p>
          <div className="row" style={{ alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            {chessAvatar ? <img src={chessAvatar} alt="Fotografía del perfil de ajedrez" style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover' }} /> : <span className="games-page-art chess-art">♟</span>}
            <label className="btn sm" style={{ cursor: 'pointer' }}>{chessAvatarSaving ? 'Subiendo…' : 'Elegir fotografía'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={chessAvatarSaving} style={{ display: 'none' }} onChange={e => { const file = e.target.files?.[0]; if (file) void uploadChessAvatar(file); e.currentTarget.value = '' }} /></label>
          </div>
          <label className="lbl" htmlFor="chess-nickname">Apodo</label>
          <input id="chess-nickname" className="field" value={chessNickname} maxLength={20} onChange={e => setChessNickname(e.target.value)} placeholder="Tu apodo de ajedrez" />
          <button className="btn primary" disabled={chessProfileSaving || chessNickname.trim().length < 2 || chessNickname.trim().length > 20} onClick={() => void saveChessProfile()}>{chessProfileSaving ? 'Guardando…' : 'Guardar perfil de ajedrez'}</button>
        </section>
        {chessUnlocked && <section className="settings-section"><div className="settings-section-heading"><h3>Estadísticas de ajedrez</h3><span className="settings-section-tag">MOISÉS</span></div><p className="hint">Estadísticas disponibles después de completar dos partidas.</p><div className="chess-settings-stats"><div><b>{chessStats.wins}</b><span>Victorias</span></div><div><b>{chessStats.losses}</b><span>Derrotas</span></div><div><b>{chessStats.draws}</b><span>Tablas</span></div></div></section>}
        <section className="settings-section"><div className="settings-section-heading"><h3>Modelo y búsqueda</h3><span className="settings-section-tag">PREFERENCIAS</span></div>
        <label className="lbl" htmlFor="dm">Modelo predeterminado</label>
        <select id="dm" className="field" value={defaultModelId ?? ''} onChange={(e) => guard(saveSettings({ default_model_id: e.target.value || null }))}>
          <option value="">Primero de la lista</option>
          {models.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
        </select>
        <label className="switch"><span>Activar búsqueda web por defecto<br /><span className="hint">Requiere un proveedor de búsqueda configurado en el servidor.</span></span>
          <input type="checkbox" checked={webSearchDefault} onChange={(e) => guard(saveSettings({ web_search_default: e.target.checked }))} /></label>

        </section>

        <section className="settings-section"><div className="settings-section-heading"><h3>Voz</h3><span className="settings-section-tag">AUDIO</span></div>
        <div className="grid2">
          <div><label className="lbl" htmlFor="eng">Motor de voz</label>
            <select id="eng" className="field" value={voice.engine} onChange={(e) => { const engine = e.target.value as 'browser' | 'remote'; guard(saveSettings({ voice: { ...voice, engine, voice_uri: engine === 'remote' ? 'Puck' : '' } })) }}>
              <option value="browser">Navegador (sin costo)</option><option value="remote">Proveedor externo (Gemini TTS)</option>
            </select></div>
          <div><label className="lbl" htmlFor="rate">Velocidad de lectura</label>
            <select id="rate" className="field" value={voice.rate} onChange={(e) => guard(saveSettings({ voice: { ...voice, rate: Number(e.target.value) } }))}>
              {[0.75, 1, 1.25, 1.5, 1.75].map((r) => <option key={r} value={r}>{r}×</option>)}
            </select></div>
        </div>
        <label className="switch"><span>Leer las respuestas automáticamente</span>
          <input type="checkbox" checked={voice.auto_read} onChange={(e) => guard(saveSettings({ voice: { ...voice, auto_read: e.target.checked } }))} /></label>
        {voice.engine === 'browser' && <div>
          <label className="lbl" htmlFor="voice-name">Voz en español</label>
          <select id="voice-name" className="field" value={voice.voice_uri ?? ''} onChange={(e) => guard(saveSettings({ voice: { ...voice, voice_uri: e.target.value } }))}>
            <option value="">Automática (según el dispositivo)</option>
            {browserVoices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} · {v.lang}</option>)}
          </select>
          <p className="hint">Las voces del navegador dependen de Windows, Chrome y los paquetes de idioma instalados.</p>
        </div>}
        <div>
          <label className="lbl" htmlFor="call-engine">Voz durante las llamadas</label>
          <select id="call-engine" className="field" value={voice.call_engine ?? 'browser'} onChange={(e) => guard(saveSettings({ voice: { ...voice, call_engine: e.target.value as 'browser' | 'remote' } }))}>
            <option value="browser">Dispositivo · rápida y sin consumo de API</option>
            <option value="remote">Gemini · voz natural, puede tardar más y consumir cuota</option>
          </select>
          <p className="hint">La opción del dispositivo evita esperar una segunda generación de audio después de la respuesta. La voz natural de Gemini sigue disponible si la preferís.</p>
        </div>
        {voice.engine === 'remote' && <div>
          <label className="lbl" htmlFor="remote-voice">Voz natural de Cut-real</label>
          <select id="remote-voice" className="field" value={voice.voice_uri || 'Puck'} onChange={(e) => guard(saveSettings({ voice: { ...voice, voice_uri: e.target.value } }))}>
            <option value="Puck">Puck · animada (predeterminada)</option>
            <option value="Kore">Kore · firme y clara</option>
            <option value="Charon">Charon · informativa</option>
            <option value="Aoede">Aoede · ligera</option>
            <option value="Zephyr">Zephyr · brillante</option>
            <option value="Enceladus">Enceladus · aireada</option>
            <option value="Gacrux">Gacrux · madura</option>
            <option value="Sulafat">Sulafat · cálida</option>
          </select>
          <p className="hint">Usa Gemini 3.8 Flash TTS en el servidor. Puck es la voz predeterminada. Si el proveedor falla, Cut-real intenta usar la voz del dispositivo como respaldo (Raúl si está disponible).</p>
        </div>}
                <button className="btn sm" onClick={() => void useSpeech.getState().speak('settings-test', 'Hola. Soy Cut-real. Esta es mi voz.')}>Probar voz</button>

        </section>
        <section className="settings-section"><div className="settings-section-heading"><h3>Integraciones autorizadas</h3><span className="settings-section-tag">PERMISOS</span></div>
        <p className="hint">Elegí qué permisos concedés. Podés modificarlos o revocarlos cuando quieras. Solo se comparten datos cuando la función correspondiente está habilitada.</p>
        {availableIntegrations.map((integration) => {
          const active = grants.find((grant) => grant.integration_id === integration.id)
          const selected = selectedScopes[integration.id] ?? active?.scopes ?? []
          return <div className="panel" key={integration.id}>
            <div className="row"><strong>{integration.name}</strong><span className="grow" /><span className={`badge ${active ? 'ok' : ''}`}>{active ? 'autorizada' : 'sin autorizar'}</span></div>
            <div className="chk">{integration.allowed_scopes.map((scope) => <label key={scope}>
              <input type="checkbox" checked={selected.includes(scope)} onChange={(e) => setSelectedScopes((previous) => ({
                ...previous, [integration.id]: e.target.checked ? [...selected, scope] : selected.filter((item) => item !== scope),
              }))} />{scope}
            </label>)}</div>
            <div className="row end">
              <button className="btn primary sm" disabled={!selected.length} onClick={() => void authorizeIntegration(integration.id)}>{active ? 'Actualizar permisos' : 'Autorizar integración'}</button>
              {active && <button className="btn danger sm" onClick={() => guard(supabase.rpc('cr_revoke_my_grant', { p_grant_id: active.id }).then(loadGrants))}>Revocar</button>}
            </div>
          </div>
        })}
        {grants.filter((grant) => !availableIntegrations.some((item) => item.id === grant.integration_id)).map((grant) => (
          <div className="switch" key={grant.id}><span>{grant.integration} · integración deshabilitada<br /><span className="hint">Permisos: {grant.scopes.join(', ') || '—'}</span></span>
            <button className="btn danger sm" onClick={() => guard(supabase.rpc('cr_revoke_my_grant', { p_grant_id: grant.id }).then(loadGrants))}>Revocar</button></div>
        ))}
        {availableIntegrations.length === 0 && grants.length === 0 && <p className="hint">No hay integraciones habilitadas disponibles para autorizar.</p>}

        </section>
        <section className="settings-section"><div className="settings-section-heading"><h3>Privacidad</h3><span className="settings-section-tag">DATOS</span></div>
        <p className="hint">{PRIVACY_TEXT}</p>
        {!privacyAck && <button className="btn sm" style={{ marginTop: 10 }} onClick={() => guard(saveSettings({ ack: true }))}>Entendido</button>}
        </section>
      </div>
    </div>
  )
}

/** Aviso de primer uso: hasta aceptarlo no se muestra la app. */
export function PrivacyGate() {
  const saveSettings = useAuth((s) => s.saveSettings)
  return (
    <div className="modal-back">
      <div className="modal" role="dialog" aria-modal="true" aria-label="Privacidad">
        <h2>Antes de empezar</h2>
        <p className="hint" style={{ margin: '10px 0 16px', fontSize: 14, lineHeight: 1.6 }}>{PRIVACY_TEXT}</p>
        <div className="row end"><button className="btn primary" onClick={() => void saveSettings({ ack: true })}>Entendido</button></div>
      </div>
    </div>
  )
}
