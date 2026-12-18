import { useSpeech } from '../store/speech'

/** Orbe flotante de Moisés: aparece mientras se reproduce una respuesta en voz alta. */
export function SpeakingOrb() {
  const activeId = useSpeech((s) => s.activeId)
  const paused = useSpeech((s) => s.paused)
  if (!activeId) return null

  return (
    <div className={`speaking-orb-overlay${paused ? ' is-paused' : ''}`} aria-label={paused ? 'Voz pausada' : 'Moisés está hablando'} role="status">
      <div className="cr-orb" aria-hidden="true">
        <span className="cr-orb-aura" />
        <span className="cr-orb-wave cr-orb-wave-a" />
        <span className="cr-orb-wave cr-orb-wave-b" />
        <span className="cr-orb-shell cr-orb-shell-back" />
        <span className="cr-orb-shell cr-orb-shell-front" />
        <span className="cr-orb-ribbon cr-orb-ribbon-a" />
        <span className="cr-orb-ribbon cr-orb-ribbon-b" />
        <span className="cr-orb-core" />
        <span className="cr-orb-gloss" />
        <span className="cr-orb-spark cr-orb-spark-a" />
        <span className="cr-orb-spark cr-orb-spark-b" />
        <span className="cr-orb-spark cr-orb-spark-c" />
      </div>
    </div>
  )
}
