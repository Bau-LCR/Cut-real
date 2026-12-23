import { useEffect, useMemo, useState } from 'react'
import { Sidebar } from '../components/Sidebar'

type Note = { id: string; title: string; body: string; updatedAt: number }
const STORAGE_KEY = 'cutreal.nexo.notes.v1'
const starter: Note[] = [
  { id: 'welcome', title: 'Bienvenido a Nexo', body: '# Tu espacio de conocimiento\n\nCreá notas, conectá ideas y enlazá conceptos escribiendo [[nombre de otra nota]].\n\nTus notas se guardan localmente en este navegador. No se envían a un servicio externo.', updatedAt: Date.now() },
]
function readNotes(): Note[] {
  try { const raw = localStorage.getItem(STORAGE_KEY); if (!raw) return starter; const parsed = JSON.parse(raw); return Array.isArray(parsed) ? parsed.filter((n) => n && typeof n.id === 'string' && typeof n.title === 'string' && typeof n.body === 'string') : starter } catch { return starter }
}
function links(body: string) { return [...body.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1].trim()).filter(Boolean) }

export function NexoPage() {
  const [notes, setNotes] = useState<Note[]>(readNotes)
  const [activeId, setActiveId] = useState(notes[0]?.id ?? '')
  const [filter, setFilter] = useState('')
  const [graphOpen, setGraphOpen] = useState(true)
  const [saved, setSaved] = useState(true)
  const active = notes.find((n) => n.id === activeId) ?? null
  const related = useMemo(() => active ? links(active.body).map((title) => notes.find((n) => n.title.toLowerCase() === title.toLowerCase())).filter((n): n is Note => !!n) : [], [active, notes])
  const filtered = notes.filter((n) => (n.title + ' ' + n.body).toLowerCase().includes(filter.toLowerCase()))
  useEffect(() => { setSaved(false); const timer = window.setTimeout(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(notes)); setSaved(true) }, 250); return () => window.clearTimeout(timer) }, [notes])
  const update = (patch: Partial<Note>) => { if (!active) return; setNotes((all) => all.map((n) => n.id === active.id ? { ...n, ...patch, updatedAt: Date.now() } : n)) }
  const create = () => { const note = { id: crypto.randomUUID(), title: 'Nueva nota', body: '', updatedAt: Date.now() }; setNotes((all) => [note, ...all]); setActiveId(note.id) }
  const graphNodes = notes.slice(0, 16)
  const nodePositions = graphNodes.map((note, index) => { const angle = (index / Math.max(1, graphNodes.length)) * Math.PI * 2 - Math.PI / 2; const radius = index === 0 ? 0 : 105 + (index % 3) * 12; return { note, x: 180 + Math.cos(angle) * radius, y: 135 + Math.sin(angle) * radius } })
  const graphLinks = graphNodes.flatMap((note) => links(note.body).flatMap((target) => { const a = nodePositions.find((n) => n.note.id === note.id), b = nodePositions.find((n) => n.note.title.toLowerCase() === target.toLowerCase()); return a && b ? [{ a, b }] : [] }))
  return <div className="app nexo-app"><Sidebar /><main className="nexo-page">
    <header className="nexo-header"><div><span className="search-eyebrow">ESPACIO PERSONAL · CONOCIMIENTO</span><h1>Nexo</h1><p>Un espacio para escribir, enlazar ideas y descubrir relaciones entre tus notas.</p></div><div className="nexo-save-state">{saved ? '● Guardado en este dispositivo' : 'Guardando…'}</div></header>
    <div className="nexo-layout">
      <aside className="nexo-vault"><div className="nexo-vault-head"><b>Notas</b><button className="btn sm primary" onClick={create}>＋ Nueva</button></div><input className="field" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrar notas…" aria-label="Filtrar notas" />{filtered.map((note) => <button key={note.id} className={'nexo-note-item' + (activeId === note.id ? ' active' : '')} onClick={() => setActiveId(note.id)}><b>{note.title}</b><small>{note.body.replace(/[#*\[\]]/g, '').slice(0, 74) || 'Nota vacía'}</small></button>)}{!filtered.length && <p className="hint">No hay notas coincidentes.</p>}</aside>
      <section className="nexo-editor">{active ? <><div className="nexo-editor-top"><span>NOTA · {new Date(active.updatedAt).toLocaleDateString('es-AR')}</span><button className="btn sm danger" onClick={() => { if (confirm('¿Eliminar esta nota de Nexo?')) { const rest = notes.filter((n) => n.id !== active.id); setNotes(rest); setActiveId(rest[0]?.id ?? '') } }}>Eliminar</button></div><input className="nexo-title" value={active.title} onChange={(e) => update({ title: e.target.value })} aria-label="Título de la nota" maxLength={120} /><textarea className="nexo-body" value={active.body} onChange={(e) => update({ body: e.target.value })} placeholder={'Escribí tus ideas…\n\nEnlazá otra nota con [[su título]].'} aria-label="Contenido de la nota" /><div className="nexo-links"><b>Enlaces detectados</b>{related.length ? related.map((note) => <button key={note.id} onClick={() => setActiveId(note.id)}>↗ {note.title}</button>) : <span className="hint">Usá [[título de nota]] para crear conexiones.</span>}</div></> : <div className="nexo-empty"><h2>Tu espacio está listo</h2><p>Creá una nota para empezar a conectar ideas.</p><button className="btn primary" onClick={create}>Crear primera nota</button></div>}</section>
      <aside className="nexo-graph-panel"><button className="nexo-graph-toggle" onClick={() => setGraphOpen((v) => !v)}><b>Grafo de conocimiento</b><span>{graphOpen ? '−' : '+'}</span></button>{graphOpen && <><svg className="nexo-graph" viewBox="0 0 360 270" role="img" aria-label="Grafo de enlaces entre notas">{graphLinks.map((edge, i) => <line key={i} x1={edge.a.x} y1={edge.a.y} x2={edge.b.x} y2={edge.b.y} />)}{nodePositions.map(({ note, x, y }) => <g key={note.id} className={note.id === activeId ? 'active' : ''} onClick={() => setActiveId(note.id)} role="button" tabIndex={0}><circle cx={x} cy={y} r={note.id === activeId ? 9 : 6} /><text x={x} y={y + 20}>{note.title.slice(0, 14)}</text></g>)}</svg><p className="hint">{notes.length} notas · {graphLinks.length} enlaces internos</p></>}</aside>
    </div>
    <footer className="nexo-footer">Nexo guarda tus notas en el almacenamiento local del navegador. Exportación y sincronización en la nube todavía no están habilitadas.</footer>
  </main></div>
}
