import { useEffect, useMemo, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Sidebar } from '../components/Sidebar'

type Note = { id: string; title: string; body: string; folder: string; tags: string[]; createdAt: number; updatedAt: number; favorite?: boolean }
type View = 'files' | 'graph' | 'bases'
const STORAGE_KEY = 'cutreal.nexo.v2'
const STARTER: Note[] = [{ id: 'welcome', title: 'Bienvenido a Nexo', body: '# Tu segundo cerebro\n\nNexo es tu espacio privado para pensar, escribir y relacionar ideas.\n\n- Enlazá notas con [[otra nota]].\n- Usá etiquetas como #ideas o #proyectos.\n- Organizá el conocimiento en carpetas.\n- Escribí en Markdown y cambiá a Vista previa.\n\n> Tus notas se guardan localmente en este navegador.', folder: 'Inicio', tags: ['guía'], createdAt: Date.now(), updatedAt: Date.now(), favorite: true }]
function readVault(): Note[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return STARTER
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return STARTER
    return parsed.filter((n) => n && typeof n.id === 'string' && typeof n.title === 'string' && typeof n.body === 'string').map((n) => ({ ...n, folder: typeof n.folder === 'string' ? n.folder : 'Inicio', tags: Array.isArray(n.tags) ? n.tags.filter((t: unknown) => typeof t === 'string') : [], createdAt: Number(n.createdAt) || Date.now(), updatedAt: Number(n.updatedAt) || Date.now() }))
  } catch { return STARTER }
}
const noteLinks = (body: string) => [...body.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1].trim()).filter(Boolean)
const noteTags = (body: string) => [...new Set([...body.matchAll(/(^|\s)#([\p{L}\p{N}_/-]+)/gu)].map((m) => m[2]))]
const slug = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'nota'
const stamp = (value: number) => new Date(value).toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: 'numeric' })

export function NexoPage() {
  const [notes, setNotes] = useState<Note[]>(readVault)
  const [activeId, setActiveId] = useState(notes[0]?.id ?? '')
  const [filter, setFilter] = useState('')
  const [folder, setFolder] = useState('Todas')
  const [view, setView] = useState<View>('files')
  const [preview, setPreview] = useState(false)
  const [splitView, setSplitView] = useState(false)
  const [saved, setSaved] = useState(true)
  const [showProperties, setShowProperties] = useState(true)
  const [showBacklinks, setShowBacklinks] = useState(true)
  const [showGraph, setShowGraph] = useState(true)
  const [graphScale, setGraphScale] = useState(1)
  const [newFolder, setNewFolder] = useState('')
  const [showNewFolder, setShowNewFolder] = useState(false)
  const [importError, setImportError] = useState('')
  const importRef = useRef<HTMLInputElement>(null)
  const active = notes.find((n) => n.id === activeId) ?? null
  const folders = useMemo(() => ['Todas', ...new Set(notes.map((n) => n.folder || 'Inicio'))], [notes])
  const tags = useMemo(() => [...new Set(notes.flatMap((n) => [...n.tags, ...noteTags(n.body)]))].sort(), [notes])
  const filtered = useMemo(() => notes.filter((n) => (folder === 'Todas' || n.folder === folder) && (n.title + ' ' + n.body + ' ' + n.tags.join(' ')).toLocaleLowerCase().includes(filter.toLocaleLowerCase())), [notes, folder, filter])
  const outgoing = useMemo(() => active ? noteLinks(active.body).map((title) => notes.find((n) => n.title.toLocaleLowerCase() === title.toLocaleLowerCase())).filter((n): n is Note => !!n) : [], [active, notes])
  const unresolved = useMemo(() => active ? [...new Set(noteLinks(active.body).filter((title) => !notes.some((n) => n.title.toLocaleLowerCase() === title.toLocaleLowerCase())))] : [], [active, notes])
  const backlinks = useMemo(() => active ? notes.filter((n) => n.id !== active.id && noteLinks(n.body).some((title) => title.toLocaleLowerCase() === active.title.toLocaleLowerCase())) : [], [active, notes])
  const wordCount = active ? active.body.trim().split(/\s+/).filter(Boolean).length : 0
  useEffect(() => {
    setSaved(false)
    const timer = window.setTimeout(() => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(notes)); setSaved(true) } catch { setSaved(false) } }, 180)
    return () => window.clearTimeout(timer)
  }, [notes])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); document.getElementById('nexo-search')?.focus() }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') { event.preventDefault(); createNote() }
      if (event.key === 'Escape') setPreview(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const updateActive = (patch: Partial<Note>) => {
    if (!active) return
    setNotes((all) => all.map((n) => n.id === active.id ? { ...n, ...patch, updatedAt: Date.now() } : n))
  }
  function createNote(title = 'Nueva nota', inFolder = folder === 'Todas' ? 'Inicio' : folder) {
    const note: Note = { id: crypto.randomUUID(), title, body: '', folder: inFolder, tags: [], createdAt: Date.now(), updatedAt: Date.now() }
    setNotes((all) => [note, ...all]); setActiveId(note.id); setView('files'); setPreview(false)
  }
  function createDaily() {
    const title = new Date().toLocaleDateString('en-CA')
    const existing = notes.find((n) => n.title === title)
    if (existing) { setActiveId(existing.id); setView('files'); return }
    createNote(title, 'Diario')
  }
  function exportVault() {
    const blob = new Blob([JSON.stringify({ format: 'cutreal-nexo-v2', exportedAt: new Date().toISOString(), notes }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'nexo-vault.json'; a.click(); URL.revokeObjectURL(url)
  }
  function exportMarkdown(note: Note) {
    const blob = new Blob([note.body], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = slug(note.title) + '.md'; a.click(); URL.revokeObjectURL(url)
  }
  async function importVault(file?: File) {
    if (!file) return
    try {
      const raw = JSON.parse(await file.text())
      const incoming = Array.isArray(raw) ? raw : raw.notes
      if (!Array.isArray(incoming)) throw new Error('El archivo no contiene una bóveda Nexo válida.')
      const safe = incoming.filter((n) => n && typeof n.title === 'string' && typeof n.body === 'string').map((n) => ({ id: crypto.randomUUID(), title: n.title.slice(0, 120), body: n.body, folder: typeof n.folder === 'string' ? n.folder : 'Importadas', tags: Array.isArray(n.tags) ? n.tags.filter((t: unknown) => typeof t === 'string') : [], createdAt: Date.now(), updatedAt: Date.now() }))
      setNotes((all) => [...safe, ...all]); setActiveId(safe[0]?.id ?? activeId); setImportError('')
    } catch (error) { setImportError(error instanceof Error ? error.message : 'No se pudo importar el archivo.') }
    if (importRef.current) importRef.current.value = ''
  }
  function deleteActive() {
    if (!active || !confirm('¿Eliminar esta nota? Los enlaces a ella quedarán sin destino.')) return
    const rest = notes.filter((n) => n.id !== active.id); setNotes(rest); setActiveId(rest[0]?.id ?? '')
  }
  const graphNodes = notes.slice(0, 80)
  const graphPositions = graphNodes.map((note, i) => {
    const angle = i * 2.399963; const radius = i === 0 ? 0 : 42 + Math.sqrt(i) * 30
    return { note, x: 400 + Math.cos(angle) * radius, y: 300 + Math.sin(angle) * radius }
  })
  const graphEdges = graphNodes.flatMap((note) => noteLinks(note.body).flatMap((title) => {
    const a = graphPositions.find((p) => p.note.id === note.id), b = graphPositions.find((p) => p.note.title.toLowerCase() === title.toLowerCase())
    return a && b ? [{ a, b, key: note.id + title }] : []
  }))
  return <div className="app nexo-app"><Sidebar /><main className="nexo-page nexo-workspace">
    <header className="nexo-header"><div><span className="search-eyebrow">CUT-REAL · ESPACIO DE CONOCIMIENTO</span><h1>Nexo</h1><p>Un entorno local para capturar ideas, enlazarlas y construir conocimiento propio.</p></div><div className="nexo-header-actions"><span className="nexo-save-state">{saved ? '● Guardado localmente' : 'Guardando…'}</span><button className="btn sm" onClick={exportVault}>Exportar bóveda</button><button className="btn sm" onClick={() => importRef.current?.click()}>Importar</button><input ref={importRef} type="file" accept=".json,application/json" hidden onChange={(e) => void importVault(e.target.files?.[0])} /></div></header>
    {importError && <div className="notice error">{importError}</div>}
    <div className="nexo-toolbar"><div className="nexo-tabs"><button className={view === 'files' ? 'active' : ''} onClick={() => setView('files')}>⌘ Archivos</button><button className={view === 'graph' ? 'active' : ''} onClick={() => setView('graph')}>◎ Grafo</button><button className={view === 'bases' ? 'active' : ''} onClick={() => setView('bases')}>▤ Colecciones</button></div><div className="nexo-toolbar-actions"><button className="btn sm" onClick={createDaily}>＋ Nota diaria</button><button className="btn sm primary" onClick={() => createNote()}>＋ Nueva nota</button></div></div>
    {view === 'files' && <div className="nexo-layout nexo-layout-advanced">
      <aside className="nexo-vault"><div className="nexo-vault-head"><b>EXPLORADOR</b><button className="icon-btn" title="Nueva carpeta" onClick={() => setShowNewFolder((v) => !v)}>＋</button></div>
        <input id="nexo-search" className="field" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Buscar notas…  Ctrl K" aria-label="Buscar notas" />
        {showNewFolder && <form className="nexo-new-folder" onSubmit={(e) => { e.preventDefault(); const name = newFolder.trim(); if (name) { setFolder(name); setShowNewFolder(false); setNewFolder('') } }}><input className="field" value={newFolder} onChange={(e) => setNewFolder(e.target.value)} placeholder="Nombre de carpeta" autoFocus /><button className="btn sm" type="submit">Crear</button></form>}
        <div className="nexo-folder-list">{folders.map((name) => <button key={name} className={folder === name ? 'active' : ''} onClick={() => setFolder(name)}><span>▸</span>{name}<small>{name === 'Todas' ? notes.length : notes.filter((n) => n.folder === name).length}</small></button>)}</div>
        <div className="nexo-section-label">NOTAS {filtered.length}</div>
        {filtered.map((note) => <button key={note.id} className={'nexo-note-item' + (activeId === note.id ? ' active' : '')} onClick={() => { setActiveId(note.id); setPreview(false) }}><b>{note.favorite ? '★ ' : ''}{note.title || 'Sin título'}</b><small>{note.body.replace(/[#*\[\]]/g, '').slice(0, 78) || 'Nota vacía'} · {stamp(note.updatedAt)}</small></button>)}
        {!filtered.length && <p className="hint">No hay notas en esta vista.</p>}
        <div className="nexo-section-label">ETIQUETAS</div><div className="nexo-tag-cloud">{tags.slice(0, 24).map((tag) => <button key={tag} onClick={() => setFilter('#' + tag)}>#{tag}</button>)}</div>
      </aside>
      <section className="nexo-editor nexo-editor-advanced">{active ? <>
        <div className="nexo-editor-top"><span>{active.folder.toUpperCase()} / {stamp(active.updatedAt)} · {wordCount} PALABRAS</span><div className="nexo-editor-actions"><button className={active.favorite ? 'btn sm selected' : 'btn sm'} onClick={() => updateActive({ favorite: !active.favorite })}>{active.favorite ? '★ Fijada' : '☆ Fijar'}</button><button className="btn sm" onClick={() => { setPreview((v) => !v); setSplitView(false) }}>{preview ? 'Editar' : 'Vista previa'}</button><button className={'btn sm' + (splitView ? ' selected' : '')} onClick={() => { setSplitView((v) => !v); setPreview(false) }}>▥ Vista dividida</button><button className="btn sm" onClick={() => setShowBacklinks((v) => !v)}>{showBacklinks ? "Ocultar enlaces entrantes" : "Mostrar enlaces entrantes"}</button><button className="btn sm" onClick={() => exportMarkdown(active)}>Exportar .md</button><button className="btn sm danger" onClick={deleteActive}>Eliminar</button></div></div>
        <input className="nexo-title" value={active.title} onChange={(e) => updateActive({ title: e.target.value })} placeholder="Título de la nota" aria-label="Título de la nota" maxLength={120} />
        {showProperties && <div className="nexo-properties"><label>Carpeta <select className="field" value={active.folder} onChange={(e) => updateActive({ folder: e.target.value })}>{folders.filter((n) => n !== 'Todas').map((n) => <option key={n}>{n}</option>)}</select></label><label>Etiquetas <input className="field" value={active.tags.join(', ')} onChange={(e) => updateActive({ tags: e.target.value.split(',').map((s) => s.trim().replace(/^#/, '')).filter(Boolean) })} placeholder="ideas, proyecto, referencia" /></label><button className="icon-btn" onClick={() => setShowProperties(false)} title="Ocultar propiedades">⌃</button></div>}
        {!showProperties && <button className="nexo-show-properties" onClick={() => setShowProperties(true)}>＋ Mostrar propiedades</button>}
        {splitView ? <div className="nexo-split-editor"><textarea className="nexo-body" value={active.body} onChange={(e) => updateActive({ body: e.target.value, tags: [...new Set([...active.tags, ...noteTags(e.target.value)])] })} placeholder={'Escribí en Markdown…\n\nEnlazá notas con [[título]].\nUsá #etiquetas para clasificar ideas.'} aria-label="Editor Markdown" /><article className="nexo-markdown"><ReactMarkdown remarkPlugins={[remarkGfm]}>{active.body || '_Nota vacía_'}</ReactMarkdown></article></div> : preview ? <article className="nexo-markdown"><ReactMarkdown remarkPlugins={[remarkGfm]}>{active.body || '_Nota vacía_'}</ReactMarkdown></article> : <textarea className="nexo-body" value={active.body} onChange={(e) => updateActive({ body: e.target.value, tags: [...new Set([...active.tags, ...noteTags(e.target.value)])] })} placeholder={'Escribí en Markdown…\n\nEnlazá notas con [[título]].\nUsá #etiquetas para clasificar ideas.'} aria-label="Contenido Markdown" />}
        <div className="nexo-links"><b>ENLACES SALIENTES</b>{outgoing.map((n) => <button key={n.id} onClick={() => setActiveId(n.id)}>↗ {n.title}</button>)}{unresolved.map((title) => <button key={title} onClick={() => createNote(title, active.folder)}>＋ Crear “{title}”</button>)}{!outgoing.length && !unresolved.length && <span className="hint">Escribí [[título]] para conectar esta nota con otra.</span>}</div>
        {showBacklinks && <div className="nexo-links nexo-backlinks"><b>ENLACES ENTRANTES · {backlinks.length}</b>{backlinks.map((n) => <button key={n.id} onClick={() => setActiveId(n.id)}>← {n.title}</button>)}{!backlinks.length && <span className="hint">Todavía no hay notas que enlacen aquí.</span>}</div>}
      </> : <div className="nexo-empty"><h2>Tu bóveda está lista</h2><p>Creá una nota para empezar a construir tu red de conocimiento.</p><button className="btn primary" onClick={() => createNote()}>Crear primera nota</button></div>}</section>
      <aside className="nexo-graph-panel"><div className="nexo-side-panel-head"><b>VISTA DE GRAFO</b><button className="icon-btn" onClick={() => setShowGraph((v) => !v)}>{showGraph ? '−' : '+'}</button></div>{showGraph && <><svg className="nexo-graph nexo-graph-large" viewBox="0 0 800 600" role="img" aria-label="Relaciones entre notas"><g transform={`translate(${400 * (1 - graphScale)} ${300 * (1 - graphScale)}) scale(${graphScale})`}>{graphEdges.map((e) => <line key={e.key} x1={e.a.x} y1={e.a.y} x2={e.b.x} y2={e.b.y} />)}{graphPositions.map(({ note, x, y }) => <g key={note.id} className={note.id === activeId ? 'active' : ''} onClick={() => setActiveId(note.id)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setActiveId(note.id) }}><circle cx={x} cy={y} r={note.id === activeId ? 11 : 7} /><text x={x} y={y + 23}>{note.title.slice(0, 18)}</text></g>)}</g></svg><div className="nexo-graph-controls"><button className="btn sm" onClick={() => setGraphScale((v) => Math.max(.6, v - .1))}>−</button><span>{Math.round(graphScale * 100)}%</span><button className="btn sm" onClick={() => setGraphScale((v) => Math.min(1.6, v + .1))}>＋</button><button className="btn sm" onClick={() => setActiveId(notes[0]?.id ?? '')}>Centrar</button></div><p className="hint">{notes.length} notas · {graphEdges.length} conexiones visibles</p></>}</aside>
    </div>}
    {view === 'graph' && <section className="nexo-full-graph"><div className="nexo-full-graph-head"><div><h2>Grafo de conocimiento</h2><p>Explorá las conexiones creadas con enlaces [[nota]]. Seleccioná un nodo para abrirlo.</p></div><span>{notes.length} notas · {graphEdges.length} enlaces</span></div><svg viewBox="0 0 800 600" role="img" aria-label="Grafo completo de la bóveda">{graphEdges.map((e) => <line key={e.key} x1={e.a.x} y1={e.a.y} x2={e.b.x} y2={e.b.y} />)}{graphPositions.map(({ note, x, y }) => <g key={note.id} className={note.id === activeId ? 'active' : ''} onClick={() => { setActiveId(note.id); setView('files') }} role="button" tabIndex={0}><circle cx={x} cy={y} r={note.id === activeId ? 12 : 8} /><text x={x} y={y + 25}>{note.title.slice(0, 20)}</text></g>)}</svg></section>}
    {view === 'bases' && <section className="nexo-bases"><div><h2>Colecciones</h2><p>Vista organizada de tus notas y sus propiedades locales.</p></div><div className="nexo-bases-stats"><article><b>{notes.length}</b><span>Notas</span></article><article><b>{folders.length - 1}</b><span>Carpetas</span></article><article><b>{tags.length}</b><span>Etiquetas</span></article><article><b>{graphEdges.length}</b><span>Enlaces</span></article></div><div className="nexo-base-table"><div className="nexo-base-row head"><span>Título</span><span>Carpeta</span><span>Etiquetas</span><span>Modificada</span></div>{notes.map((n) => <button className="nexo-base-row" key={n.id} onClick={() => { setActiveId(n.id); setView('files') }}><span>{n.title}</span><span>{n.folder}</span><span>{[...new Set([...n.tags, ...noteTags(n.body)])].map((t) => '#' + t).join(' ') || '—'}</span><span>{stamp(n.updatedAt)}</span></button>)}</div></section>}
    <footer className="nexo-footer">Almacenamiento local de este navegador · Exportá la bóveda periódicamente para tener una copia de seguridad · Atajos: Ctrl/⌘ K buscar, Ctrl/⌘ N nueva nota.</footer>
  </main></div>
}
