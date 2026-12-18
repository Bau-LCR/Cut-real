import { create } from 'zustand'
import { BrowserEngine, makeEngine, type SpeechEngine } from '../voice/engine'
import { markdownToSpeech } from '../voice/speechText'
import { useAuth } from './auth'
import { useUi } from './ui'

interface SpeechState { activeId: string | null; paused: boolean; level: number; speak(id: string, markdown: string): Promise<void>; pause(): void; resume(): void; stop(): void }
let engine: SpeechEngine | null = null
let engineKind = ''
const get = () => {
  const kind = useAuth.getState().voice.engine
  if (!engine || engineKind !== kind) { engine?.stop(); engine = makeEngine(kind); engineKind = kind }
  return engine
}

export const useSpeech = create<SpeechState>((set, getState) => ({
  activeId: null, paused: false, level: 0,
  async speak(id, markdown) {
    const text = markdownToSpeech(markdown)
    if (!text) return
    set({ activeId: id, paused: false, level: 0 })
    const onActivity = (level: number) => set({ level: Math.max(0, Math.min(1, level)) })
    try { await get().speak(text, useAuth.getState().voice.rate, useAuth.getState().voice.voice_uri, onActivity) }
    catch (e) {
      try {
        await new BrowserEngine().speak(text, useAuth.getState().voice.rate, undefined, onActivity)
        useUi.getState().toast('info', 'La voz principal no respondió; se utilizó la voz de respaldo del dispositivo (Raúl si está disponible).')
      } catch {
        useUi.getState().toast('error', (e as Error).message || 'No se pudo reproducir la respuesta.')
      }
    } finally { if (getState().activeId === id) set({ activeId: null, paused: false, level: 0 }) }
  },
  pause() { get().pause(); set({ paused: true, level: 0 }) },
  resume() { get().resume(); set({ paused: false }) },
  stop() { get().stop(); set({ activeId: null, paused: false, level: 0 }) },
}))

/** Habla y espera hasta terminar (modo conversación por voz). */
export async function speakAndWait(markdown: string) {
  const text = markdownToSpeech(markdown)
  if (!text) return
  const voice = useAuth.getState().voice
  try { await get().speak(text, voice.rate, voice.voice_uri) }
  catch {
    await new BrowserEngine().speak(text, voice.rate)
    useUi.getState().toast('info', 'La voz Puck no respondió; se utilizó la voz de respaldo del dispositivo (Raúl si está disponible).')
  }
}
/** En llamada usamos la voz natural del navegador y respetamos la voz elegida en Configuración. */
export async function speakCallAndWait(markdown: string, onActivity?: (level: number) => void) {
  const text = markdownToSpeech(markdown)
  if (!text) return
  const voice = useAuth.getState().voice
  const activity = (level: number) => {
    const safeLevel = Math.max(0, Math.min(1, level))
    useSpeech.setState({ activeId: 'voice-call', paused: false, level: safeLevel })
    onActivity?.(safeLevel)
  }
  useSpeech.setState({ activeId: 'voice-call', paused: false, level: 0 })
  try {
    // En llamadas priorizamos respuesta inmediata y sin una segunda petición de red.
    if ((voice.call_engine ?? 'browser') === 'browser') {
      await new BrowserEngine().speak(text, voice.rate, undefined, activity)
      return
    }
    try { await get().speak(text, voice.rate, voice.voice_uri, activity) }
    catch {
      await new BrowserEngine().speak(text, voice.rate, undefined, activity)
      useUi.getState().toast('info', 'Gemini no respondió; se utilizó la voz del dispositivo como respaldo.')
    }
  } finally {
    useSpeech.setState({ activeId: null, paused: false, level: 0 })
  }
}
export const stopSpeaking = () => { engine?.stop() }
