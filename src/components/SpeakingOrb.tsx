import { useEffect, useState } from 'react'
import { useSpeech } from '../store/speech'

/** Orbe de energía tipo canica: una sola esfera luminosa con profundidad aparente. */
export function SpeakingOrb() {
  const activeId = useSpeech((s) => s.activeId)
  const paused = useSpeech((s) => s.paused)
  const level = useSpeech((s) => s.level)
  const [visible, setVisible] = useState(false)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    if (activeId) {
      setVisible(true)
      setLeaving(false)
      return
    }
    if (!visible) return
    setLeaving(true)
    const timer = window.setTimeout(() => {
      setVisible(false)
      setLeaving(false)
    }, 560)
    return () => window.clearTimeout(timer)
  }, [activeId, visible])

  if (!visible) return null
  const intensity = paused ? 0 : Math.max(0, Math.min(1, level))
  return (
    <div
      className={`speaking-orb-overlay${paused ? ' is-paused' : ''}${leaving ? ' is-leaving' : ''}`}
      aria-label={paused ? 'Voz pausada' : 'Moisés está hablando'}
      role="status"
    >
      <div className="cr-orb" style={{ transform: `scale(${1 + intensity * 0.105})` }}>
        <span className="cr-orb-aura" />
        <span className="cr-orb-glass" />
        <span className="cr-orb-core" />
        <span className="cr-orb-flow cr-orb-flow-a" />
        <span className="cr-orb-flow cr-orb-flow-b" />
        <span className="cr-orb-sheen" />
        <span className="cr-orb-edge" />
      </div>
    </div>
  )
}
