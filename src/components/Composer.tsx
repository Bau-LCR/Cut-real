import { useEffect, useRef, useState } from 'react'
import { ACCEPT, MAX_FILES_PER_MESSAGE, uploadAttachment, validateFile } from '../lib/files'
import { formatBytes } from '../lib/format'
import { supabase } from '../lib/supabase'
import type { Attachment } from '../lib/types'
import { MicSession, micErrorMessage, transcribe } from '../voice/recorder'
import { useAuth } from '../store/auth'
import { useUi } from '../store/ui'
import { ArrowUp, File, Globe, ImageSearch, Mic, Paperclip, Pause, Stop, Waves, X } from './icons'

type LiveSpeechResult = { isFinal: boolean; length: number; [index: number]: { transcript: string } }
type LiveSpeechEvent = { resultIndex: number; results: ArrayLike<LiveSpeechResult> }
type LiveSpeechRecognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: LiveSpeechEvent) => void) | null;
  onerror: (() => void) | null;
  start(): void; stop(): void;
}
type LiveSpeechConstructor = new () => LiveSpeechRecognition

interface Item { key: string; name: string; size: number; state: 'uploading' | 'ready' | 'error'; attachment?: Attachment; note?: string; previewUrl?: string }
interface Props {
  convId?: string; generating: boolean; seed?: { t: string; n: number }
  onSubmit(text: string, attachments: Attachment[], webSearch: boolean, imageSearch: boolean): Promise<boolean>
  onStop(): void; onVoice(): void
}

export function Composer({ convId, generating, onSubmit, onStop, onVoice, seed }: Props) {
  const me = useAuth((s) => s.me)!
  const webDefault = useAuth((s) => s.webSearchDefault)
  const saveSettings = useAuth((s) => s.saveSettings)
  const toast = useUi((s) => s.toast)
  const [text, setText] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const [web, setWeb] = useState(webDefault)
  const [images, setImages] = useState(false)
  const [rec, setRec] = useState<'idle' | 'recording' | 'transcribing'>('idle')
  const [micLevel, setMicLevel] = useState(0)
  const [liveFinalText, setLiveFinalText] = useState('')
  const [liveInterimText, setLiveInterimText] = useState('')
  const [spectrum, setSpectrum] = useState<number[]>(() => Array.from({ length: 36 }, () => 0))
  const taRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const micRef = useRef<{ mic: MicSession; stop: () => void; done: Promise<Blob | null>; baseText: string; liveFinal: string; recognition: LiveSpeechRecognition | null } | null>(null)
  const finishingDictation = useRef(false)
  const previewUrls = useRef(new Set<string>())
  const liveSpeechRef = useRef<LiveSpeechRecognition | null>(null)

  useEffect(() => { setWeb(webDefault) }, [webDefault])
  useEffect(() => { if (seed) { setText(seed.t); taRef.current?.focus() } }, [seed])
  useEffect(() => {
    const t = taRef.current; if (!t) return
    t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 220) + 'px'
  }, [text])
  useEffect(() => () => {
    micRef.current?.stop()
    micRef.current?.mic.close()
    liveSpeechRef.current?.stop()
    for (const url of previewUrls.current) URL.revokeObjectURL(url)
    previewUrls.current.clear()
  }, [])

  const uploading = items.some((i) => i.state === 'uploading')
  const ready = items.filter((i) => i.state === 'ready').map((i) => i.attachment!)
  const canSend = !generating && !uploading && rec === 'idle' && (text.trim().length > 0 || ready.length > 0)
  const canSendLive = !generating && !uploading && rec === 'recording'

  async function addFiles(list: FileList | null) {
    if (!list) return
    const files = Array.from(list)
    if (items.length + files.length > MAX_FILES_PER_MESSAGE) return toast('error', `Podés adjuntar hasta ${MAX_FILES_PER_MESSAGE} archivos por mensaje.`)
    for (const f of files) {
      const err = validateFile(f)
      if (err) { toast('error', err); continue }
      const key = crypto.randomUUID()
      const previewUrl = f.type.startsWith('image/') ? URL.createObjectURL(f) : undefined
      if (previewUrl) previewUrls.current.add(previewUrl)
      setItems((p) => [...p, { key, name: f.name, size: f.size, state: 'uploading', previewUrl }])
      uploadAttachment(f, me.userId, convId ?? null)
        .then(({ attachment, note }) => setItems((p) => p.map((i) => (i.key === key ? { ...i, state: 'ready', attachment, note } : i))))
        .catch((e) => { if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrls.current.delete(previewUrl) } toast('error', (e as Error).message); setItems((p) => p.filter((i) => i.key !== key)) })
    }
    if (fileRef.current) fileRef.current.value = ''
  }

  async function removeItem(i: Item) {
    setItems((p) => p.filter((x) => x.key !== i.key))
    if (i.previewUrl) { URL.revokeObjectURL(i.previewUrl); previewUrls.current.delete(i.previewUrl) }
    if (i.attachment) {
      await supabase.from('cr_attachments').delete().eq('id', i.attachment.id)
      await supabase.storage.from('cr-attachments').remove([i.attachment.storage_path])
    }
  }

  async function toggleWebSearch() {
    const next = !web
    setWeb(next)
    try {
      await saveSettings({ web_search_default: next })
    } catch {
      setWeb(!next)
      toast('error', 'No se pudo guardar tu preferencia de búsqueda web.')
    }
  }

  async function submitDraft(content: string) {
    const draft = { text: content, items, web, images }
    const attachments = items.filter((i) => i.state === 'ready').map((i) => i.attachment!)
    setText(''); setItems([])
    const ok = await onSubmit(draft.text, attachments, draft.web, draft.images)
    if (!ok) { setText(draft.text); setItems(draft.items) }
    else {
      for (const url of previewUrls.current) URL.revokeObjectURL(url)
      previewUrls.current.clear()
    }
  }

  async function submit() {
    if (!canSend) return
    await submitDraft(text)
  }

  async function finishDictation(sendNow = false) {
    const capture = micRef.current
    if (!capture || finishingDictation.current) return
    finishingDictation.current = true
    setRec('transcribing')
    capture.recognition?.stop()
    liveSpeechRef.current = null
    capture.stop()
    try {
      const blob = await capture.done
      capture.mic.close()
      micRef.current = null
      setMicLevel(0)
      setSpectrum(Array.from({ length: 36 }, () => 0))
      let finalTranscript = capture.liveFinal.trim()
      if (blob && blob.size >= 1200) {
        try { finalTranscript = (await transcribe(blob)).trim() || finalTranscript }
        catch (e) {
          if (!finalTranscript) throw e
          toast('info', 'Se conservó la transcripción en vivo del navegador.')
        }
      }
      const combined = [capture.baseText.trimEnd(), finalTranscript].filter(Boolean).join(capture.baseText.trim() ? ' ' : '')
      setLiveFinalText(''); setLiveInterimText('')
      setText(combined)
      setRec('idle')
      finishingDictation.current = false
      if (sendNow && combined.trim()) await submitDraft(combined)
      else if (combined.trim()) requestAnimationFrame(() => taRef.current?.focus())
      else toast('info', 'No se pudo entender el audio.')
    } catch (e) {
      capture.mic.close()
      micRef.current = null
      liveSpeechRef.current = null
      setMicLevel(0); setSpectrum(Array.from({ length: 36 }, () => 0)); setLiveFinalText(''); setLiveInterimText(''); setRec('idle')
      finishingDictation.current = false
      toast('error', (e as Error).message || 'No se pudo completar la transcripción.')
    }
  }

  function cancelDictation() {
    const capture = micRef.current
    if (!capture) return
    capture.recognition?.stop()
    liveSpeechRef.current = null
    capture.stop()
    void capture.done.finally(() => capture.mic.close())
    micRef.current = null
    setMicLevel(0); setSpectrum(Array.from({ length: 36 }, () => 0)); setLiveFinalText(''); setLiveInterimText(''); setRec('idle')
  }

  async function toggleRecording() {
    if (rec === 'recording') { void finishDictation(false); return }
    if (!MicSession.supported) return toast('error', 'Tu navegador no permite grabar audio.')
    const mic = new MicSession()
    try { await mic.open() } catch (e) { return toast('error', (e as Error).message || micErrorMessage(e)) }
    const baseText = text
    const SpeechRecognitionApi = (window as Window & { SpeechRecognition?: LiveSpeechConstructor; webkitSpeechRecognition?: LiveSpeechConstructor }).SpeechRecognition
      ?? (window as Window & { webkitSpeechRecognition?: LiveSpeechConstructor }).webkitSpeechRecognition
    let recognition: LiveSpeechRecognition | null = null
    const capture = { mic, stop: () => {}, done: Promise.resolve(null) as Promise<Blob | null>, baseText, liveFinal: '', recognition: null as LiveSpeechRecognition | null }
    if (SpeechRecognitionApi) {
      try {
        recognition = new SpeechRecognitionApi()
        recognition.lang = 'es-AR'; recognition.continuous = true; recognition.interimResults = true
        recognition.onresult = (event) => {
          let finalText = '', interimText = ''
          for (let i = 0; i < event.results.length; i++) {
            const part = event.results[i][0]?.transcript ?? ''
            if (event.results[i].isFinal) finalText += part
            else interimText += part
          }
          capture.liveFinal = finalText
          setLiveFinalText(finalText.trim())
          setLiveInterimText(interimText.trim())
        }
        recognition.onerror = () => { /* La transcripción del servidor sigue disponible como respaldo. */ }
        recognition.start()
        capture.recognition = recognition
        liveSpeechRef.current = recognition
      } catch { capture.recognition = null; liveSpeechRef.current = null }
    }
    const r = mic.record({
      vad: false,
      onLevel: (level) => setMicLevel(Math.min(1, level * 8)),
      onSpectrum: (values) => setSpectrum(values),
    })
    capture.stop = r.stop
    capture.done = r.done
    micRef.current = capture
    setLiveFinalText(''); setLiveInterimText('')
    setSpectrum(Array.from({ length: 36 }, () => 0))
    setRec('recording')
  }

  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  const liveBaseText = micRef.current?.baseText.trimEnd() ?? ''
  const hasLiveTranscript = !!(liveBaseText || liveFinalText || liveInterimText)
  return (
    <div className="composer">
      {items.length > 0 && (
        <div className="attachment-previews" aria-label="Archivos seleccionados">
          {items.map((i) => i.previewUrl ? (
            <div className="attachment-preview-card" key={i.key} title={i.name}>
              <img src={i.previewUrl} alt={i.name} />
              <div className="attachment-preview-meta"><span>{i.name}</span><small>{i.state === 'uploading' ? 'Subiendo…' : i.attachment?.status === 'processed' ? 'Lista para enviar' : (i.note ?? 'Imagen adjunta')}</small></div>
              <button className="icon-btn" onClick={() => removeItem(i)} aria-label={`Quitar ${i.name}`}><X className="sm" /></button>
            </div>
          ) : (
            <span key={i.key} className={`chip ${i.attachment && i.attachment.status !== 'processed' ? 'warn' : ''}`} title={i.note}>
              <File className="sm" /><span className="n">{i.name}</span>
              <small>{i.state === 'uploading' ? 'subiendo…' : i.attachment?.status === 'processed' ? `${formatBytes(i.size)} · leído` : (i.note ?? 'solo adjunto')}</small>
              <button className="icon-btn" style={{ width: 22, height: 22 }} onClick={() => removeItem(i)} aria-label={`Quitar ${i.name}`}><X className="sm" /></button>
            </span>
          ))}
        </div>
      )}
      <div className="composer-box">
        {rec === 'recording' ? (
          <div className="dictation-live" role="group" aria-label="Dictado por voz">
            <div className="dictation-visualizer" aria-hidden="true">
              {spectrum.map((value, index) => {
                const energy = Math.max(0.08, Math.min(1, value * 0.92 + micLevel * 0.22))
                return <i key={index} style={{ height: `${Math.max(3, Math.round(energy * 34))}px`, opacity: 0.32 + energy * 0.68 }} />
              })}
            </div>
            <div className="dictation-text" aria-live="polite" aria-label="Texto reconocido">
              {liveBaseText && <span className="dictation-base">{liveBaseText}{' '}</span>}
              {liveFinalText && <span className="dictation-final">{liveFinalText.split(/(\s+)/).map((word, index) => word.trim() ? <span className="dictation-word" key={`final-${index}-${word}`}>{word}</span> : word)}</span>}
              {liveFinalText && liveInterimText && ' '}
              {liveInterimText && <span className="dictation-interim">{liveInterimText.split(/(\s+)/).map((word, index) => word.trim() ? <span className="dictation-word" key={`interim-${index}-${word}`}>{word}</span> : word)}</span>}
              {!hasLiveTranscript && <span className="dictation-placeholder">La transcripción aparecerá acá</span>}
              <span className="dictation-caret" aria-hidden="true" />
            </div>
          </div>
        ) : <textarea
          ref={taRef} rows={1} value={text} placeholder="Escribí tu mensaje…" aria-label="Mensaje" maxLength={20000}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const pasted = Array.from(e.clipboardData.files)
            const itemFiles = Array.from(e.clipboardData.items).filter((item) => item.kind === 'file').map((item) => item.getAsFile()).filter((file): file is File => !!file)
            const files = pasted.length ? pasted : itemFiles
            if (files.length) {
              e.preventDefault()
              const transfer = new DataTransfer()
              files.forEach((file) => transfer.items.add(file))
              void addFiles(transfer.files)
              toast('info', files.length === 1 ? 'Archivo pegado y adjuntado al mensaje.' : files.length + ' archivos pegados y adjuntados al mensaje.')
            }
          }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !coarse && !e.nativeEvent.isComposing) { e.preventDefault(); void submit() } }}
        />}
        <div className="tools">
          {rec === 'idle' && <>
            <input ref={fileRef} type="file" accept={ACCEPT} multiple hidden onChange={(e) => addFiles(e.target.files)} />
            <button className="icon-btn" title="Adjuntar archivos" aria-label="Adjuntar archivos" onClick={() => fileRef.current?.click()}><Paperclip /></button>
            <button className={`icon-btn${web ? ' on' : ''}`} title={web ? 'Búsqueda web activada' : 'Activar búsqueda web'} aria-pressed={web} aria-label="Búsqueda web" onClick={() => void toggleWebSearch()}><Globe /></button>
            <button className={`icon-btn${images ? ' on' : ''}`} title={images ? 'Búsqueda de imágenes activada' : 'Buscar imágenes (también se activa al pedirlas)' } aria-pressed={images} aria-label="Buscar imágenes" onClick={() => setImages((value) => !value)}><ImageSearch /></button>
            <button className="icon-btn" title="Dictar por voz" aria-label="Dictar por voz" onClick={toggleRecording}><Mic /></button>
          </>}
          {rec === 'recording' && <span className="dictation-active-mark" aria-hidden="true"><Waves className="sm" /></span>}
          {rec === 'transcribing' && <span className="rec" style={{ color: 'var(--muted)' }}>Preparando mensaje…</span>}
          <span className="grow" />
          {rec === 'recording' ? (
            <div className="dictation-controls" aria-label="Controles de transcripción">
              <button className="dictation-action dictation-cancel" onClick={cancelDictation} title="Cancelar transcripción" aria-label="Cancelar transcripción"><X /></button>
              <button className="dictation-action dictation-pause" onClick={() => void finishDictation(false)} title="Pausar y editar transcripción" aria-label="Pausar y editar transcripción"><Pause /></button>
              <button className="send dictation-send" onClick={() => void finishDictation(true)} disabled={!canSendLive} title="Enviar transcripción" aria-label="Enviar transcripción"><ArrowUp /></button>
            </div>
          ) : rec === 'transcribing' ? (
            <button className="send" disabled title="Preparando transcripción" aria-label="Preparando transcripción"><span className="dictation-spinner" /></button>
          ) : generating ? <button className="send stop" onClick={onStop} title="Detener generación" aria-label="Detener generación"><Stop /></button>
            : <button className="send" onClick={submit} disabled={!canSend} title="Enviar" aria-label="Enviar mensaje"><ArrowUp /></button>}
        </div>
      </div>
      <p className="fine">{images ? "Búsqueda de imágenes activada · consulta imágenes existentes en Internet." : "Podés pedirle a Cut-real que busque fotos o imágenes en Internet; también podés activar esta búsqueda con el botón de imágenes. Verificá la información importante."}</p>
    </div>
  )
}
