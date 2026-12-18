import { useSpeech } from '../store/speech'

/** Orbe orgánico y flotante: aparece mientras se reproduce una respuesta en voz alta. */
export function SpeakingOrb() {
  const activeId = useSpeech((s) => s.activeId)
  const paused = useSpeech((s) => s.paused)
  if (!activeId) return null

  return (
    <div className={`speaking-orb-overlay${paused ? ' is-paused' : ''}`} aria-label={paused ? 'Voz pausada' : 'Moisés está hablando'} role="status">
      <div className="cr-orb" aria-hidden="true">
        <span className="cr-orb-aura" />
        <span className="cr-orb-blob cr-orb-blob-back" />
        <span className="cr-orb-blob cr-orb-blob-front" />
        <span className="cr-orb-glow" />
      </div>
    </div>
  )
}
