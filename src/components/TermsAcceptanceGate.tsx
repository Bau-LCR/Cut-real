import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../store/auth'

const TERMS_VERSION = '2026-12-25'

export function TermsAcceptanceGate() {
  const session = useAuth(s => s.session)
  const me = useAuth(s => s.me)
  const version = useAuth(s => s.termsVersion)
  const acceptTerms = useAuth(s => s.acceptTerms)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [checked, setChecked] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    if (!session || !me) { setLoading(false); return }
    import('../lib/supabase').then(({supabase}) => supabase.from('cr_user_settings').select('terms_version').eq('user_id',me.userId).maybeSingle()).then(({data,error}) => {
      if (!active) return
      if (error) setError('No se pudo comprobar la aceptación de los términos. Recargá la página.')
      else if (data?.terms_version && data.terms_version !== version) setError('')
      setLoading(false)
    })
    return () => { active = false }
  }, [session, me?.userId])

  if (!session || !me || loading || version === TERMS_VERSION) return null
  const submit = async () => {
    setSaving(true); setError('')
    try { await acceptTerms(TERMS_VERSION) } catch (e) { setError((e as Error).message) }
    finally { setSaving(false) }
  }
  return <div className="terms-gate-backdrop"><section className="terms-gate" role="dialog" aria-modal="true" aria-labelledby="terms-gate-title">
    <span className="chess-kicker">ACTUALIZACIÓN OBLIGATORIA</span>
    <h2 id="terms-gate-title">Actualizamos los términos y la privacidad</h2>
    <p>Revisamos las condiciones del servicio para incluir la zona de juegos independiente, el guardado de partidas, los apodos y las clasificaciones con imagen de perfil.</p>
    <p>La clasificación muestra públicamente dentro de Cut-real tu apodo, tu posición y tus estadísticas de juego. En los rankings también puede mostrarse la imagen de perfil asociada a tu inicio de sesión de Google. No mostramos tu dirección de correo en esos rankings.</p>
    <Link to="/legal" target="_blank" rel="noreferrer">Leer los términos y la política completos</Link>
    <label className="terms-gate-check"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> Leí y acepto los términos y la política actualizados.</label>
    {error && <p className="terms-gate-error" role="alert">{error}</p>}
    <button className="btn primary" disabled={!checked || saving} onClick={()=>void submit()}>{saving?'Guardando…':'Aceptar y continuar'}</button>
  </section></div>
}
