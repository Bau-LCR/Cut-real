import { useEffect, useMemo, useState } from 'react'
import './GardenWeb.css'

type PlantKind = 'sunflower' | 'pea' | 'wall' | 'cherry' | 'snow'
type Plant = { id: number; kind: PlantKind; row: number; col: number; hp: number; cooldown: number; age: number }
type ZombieKind = 'basic' | 'cone' | 'bucket' | 'runner'
type Zombie = { id: number; kind: ZombieKind; row: number; x: number; hp: number; maxHp: number; bite: number; speed: number; attack: number }
type Shot = { id: number; row: number; x: number; kind: 'pea' | 'snow' }
type Sun = { id: number; row: number; col: number; value: number; ttl: number }
type Phase = 'intro' | 'playing' | 'won' | 'lost'
type State = { plants: Plant[]; zombies: Zombie[]; shots: Shot[]; suns: Sun[]; sun: number; tick: number; spawned: number; defeated: number; mowers: boolean[]; phase: Phase; level: number }
const ROWS = 5, COLS = 9, LEVELS = 10
const PLANTS: { id: PlantKind; name: string; icon: string; cost: number; hp: number; recharge: number; description: string }[] = [
  { id: 'sunflower', name: 'Girasol', icon: '🌻', cost: 50, hp: 260, recharge: 35, description: 'Produce soles' },
  { id: 'pea', name: 'Lanzaguisantes', icon: '🌱', cost: 100, hp: 220, recharge: 10, description: 'Dispara proyectiles' },
  { id: 'wall', name: 'Nuez guardiana', icon: '🥔', cost: 50, hp: 950, recharge: 18, description: 'Resiste mordiscos' },
  { id: 'cherry', name: 'Bomba cereza', icon: '🍒', cost: 150, hp: 1, recharge: 30, description: 'Explota en área' },
  { id: 'snow', name: 'Hielaguisantes', icon: '🫛', cost: 175, hp: 220, recharge: 14, description: 'Disparo ralentizador' },
]
const LEVEL_NAMES = ['Un día tranquilo', 'Más visitantes', 'Cono de peligro', 'Jardín concurrido', 'La horda crece', 'Noche de caminantes', 'Casco resistente', 'Doble problema', 'Última defensa', 'El gran asedio']
const fresh = (level: number, unlocked: number): State => ({ plants: [], zombies: [], shots: [], suns: [], sun: 150, tick: 0, spawned: 0, defeated: 0, mowers: Array(ROWS).fill(true), phase: 'intro', level })
let uid = 1

export function GardenWeb({ onExit }: { onExit: () => void }) {
  const [unlocked, setUnlocked] = useState(() => {
    try { return Math.max(1, Math.min(LEVELS, Number(localStorage.getItem('cutreal-garden-level') || 1))) } catch { return 1 }
  })
  const [level, setLevel] = useState(1)
  const [game, setGame] = useState<State>(() => fresh(1, 1))
  const [selected, setSelected] = useState<PlantKind>('pea')
  const [message, setMessage] = useState('Prepará tu defensa: elegí plantas y empezá el nivel.')
  const [cooldowns, setCooldowns] = useState<Record<PlantKind, number>>({ sunflower: 0, pea: 0, wall: 0, cherry: 0, snow: 0 })
  const total = 8 + level * 3
  const selectedCard = PLANTS.find(p => p.id === selected)!
  const progress = Math.min(100, Math.round(game.spawned / total * 100))

  useEffect(() => {
    if (game.phase !== 'playing') return
    const timer = window.setInterval(() => {
      setGame(prev => {
        if (prev.phase !== 'playing') return prev
        const tick = prev.tick + 1
        let sun = prev.sun
        let spawned = prev.spawned
        let defeated = prev.defeated
        let plants = prev.plants.map(p => ({ ...p, age: p.age + 1, cooldown: Math.max(0, p.cooldown - 1) }))
        let zombies = prev.zombies.map(z => ({ ...z, attack: Math.max(0, z.attack - 1) }))
        let shots = prev.shots.map(s => ({ ...s, x: s.x + 0.12 }))
        let suns = prev.suns.map(s => ({ ...s, ttl: s.ttl - 1 }))
        const mowers = [...prev.mowers]

        plants.forEach(p => {
          if (p.kind === 'sunflower' && p.age > 0 && p.age % 90 === 0) suns.push({ id: uid++, row: p.row, col: p.col, value: 25, ttl: 120 })
          if ((p.kind === 'pea' || p.kind === 'snow') && p.cooldown === 0 && zombies.some(z => z.row === p.row && z.x > p.col + 0.25)) {
            shots.push({ id: uid++, row: p.row, x: p.col + 0.8, kind: p.kind }); p.cooldown = p.kind === 'pea' ? 22 : 28
          }
          if (p.kind === 'cherry' && p.age >= 5) {
            zombies.forEach(z => { if (z.row >= p.row - 1 && z.row <= p.row + 1 && Math.abs(z.x - p.col) < 1.8) z.hp = 0 })
            p.hp = 0
          }
        })
        if (tick % Math.max(16, 56 - level * 3) === 0 && spawned < total) {
          const row = Math.floor(Math.random() * ROWS)
          const n = spawned
          const kind: ZombieKind = level >= 7 && n % 7 === 6 ? 'bucket' : level >= 3 && n % 4 === 2 ? 'cone' : level >= 5 && n % 6 === 4 ? 'runner' : 'basic'
          const hp = kind === 'bucket' ? 520 : kind === 'cone' ? 260 : kind === 'runner' ? 95 : 150
          zombies.push({ id: uid++, kind, row, x: 9.2, hp, maxHp: hp, bite: kind === 'runner' ? 24 : 14, speed: (kind === 'runner' ? 0.018 : 0.009) * (1 + level * 0.035), attack: 0 })
          spawned++
        }
        shots = shots.filter(s => {
          const target = zombies.find(z => z.row === s.row && Math.abs(z.x - s.x) < 0.28 && z.hp > 0)
          if (target) { target.hp -= s.kind === 'snow' ? 24 : 30; if (s.kind === 'snow') target.speed = Math.max(0.004, target.speed * 0.72); return false }
          return s.x < 9.5
        })
        const before = zombies.filter(z => z.hp > 0).length
        zombies = zombies.filter(z => z.hp > 0)
        defeated += before - zombies.length
        zombies.forEach(z => {
          const col = Math.floor(z.x)
          const blocker = plants.find(p => p.row === z.row && p.col === col && p.hp > 0)
          if (blocker) {
            if (z.attack <= 0) { blocker.hp -= z.bite; z.attack = 8 }
          } else z.x -= z.speed
          if (z.x <= 0.15 && mowers[z.row]) { mowers[z.row] = false; z.x = -2 }
        })
        plants = plants.filter(p => p.hp > 0)
        zombies = zombies.filter(z => z.x > -2.5)
        suns = suns.filter(s => s.ttl > 0)
        const lost = zombies.some(z => z.x <= 0.15 && !mowers[z.row])
        const won = spawned >= total && zombies.length === 0
        return { ...prev, plants, zombies, shots, suns, sun, tick, spawned, defeated, mowers, phase: lost ? 'lost' : won ? 'won' : 'playing' }
      })
      setCooldowns(old => Object.fromEntries(Object.entries(old).map(([k, v]) => [k, Math.max(0, v - 1)])) as Record<PlantKind, number>)
    }, 100)
    return () => window.clearInterval(timer)
  }, [game.phase, level])

  const start = () => { uid = 1; setCooldowns({ sunflower: 0, pea: 0, wall: 0, cherry: 0, snow: 0 }); setGame({ ...fresh(level, unlocked), phase: 'playing' }); setMessage('¡Que no lleguen a la casa!') }
  const place = (row: number, col: number) => {
    if (game.phase !== 'playing') return
    if (game.plants.some(p => p.row === row && p.col === col)) { setMessage('Ese lugar ya tiene una planta.'); return }
    const card = PLANTS.find(p => p.id === selected)!
    if (game.sun < card.cost || cooldowns[selected] > 0) return
    setGame(g => ({ ...g, sun: g.sun - card.cost, plants: [...g.plants, { id: uid++, kind: selected, row, col, hp: card.hp, cooldown: 0, age: 0 }] }))
    setCooldowns(old => ({ ...old, [selected]: card.recharge }))
    setMessage(card.name + ' plantado.')
  }
  const collect = (id: number) => setGame(g => {
    const sun = g.suns.find(s => s.id === id)
    return sun ? { ...g, sun: g.sun + sun.value, suns: g.suns.filter(s => s.id !== id) } : g
  })
  const nextLevel = () => {
    const next = Math.min(LEVELS, level + 1)
    setLevel(next); setUnlocked(old => {
      const value = Math.max(old, next)
      try { localStorage.setItem('cutreal-garden-level', String(value)) } catch {}
      return value
    })
    setGame(fresh(next, next)); setMessage('Nuevo nivel desbloqueado. ¡Prepará tu jardín!')
  }
  const chooseLevel = (n: number) => { setLevel(n); setGame(fresh(n, unlocked)); setMessage('Nivel ' + n + ': ' + LEVEL_NAMES[n - 1]) }

  return <main className="garden-web">
    <header className="garden-web-head"><div><span className="garden-web-kicker">CUT-REAL ARCADE · CAMPAÑA DE ESTRATEGIA</span><h1>El jardín contraataca</h1><p>Defendé tu casa en una campaña de diez niveles, directamente en el navegador.</p></div><button className="garden-web-back" onClick={onExit}>← Volver a juegos</button></header>
    <section className="garden-web-panel">
      <div className="garden-web-campaign"><div><b>CAMPAÑA</b><span>Nivel {level} · {LEVEL_NAMES[level - 1]}</span></div><div className="garden-web-levels">{LEVEL_NAMES.map((name, i) => <button key={name} className={level === i + 1 ? 'current' : ''} disabled={i + 1 > unlocked} onClick={() => chooseLevel(i + 1)} title={name}>{i + 1}</button>)}</div></div>
      <div className="garden-web-toolbar">
        <div className="garden-web-sun">☀ <b>{game.sun}</b><small>SOLES</small></div>
        <div className="garden-web-cards">{PLANTS.map(card => <button key={card.id} className={'garden-web-card ' + (selected === card.id ? 'active' : '') + (game.sun < card.cost || cooldowns[card.id] > 0 ? ' unavailable' : '')} onClick={() => setSelected(card.id)} disabled={game.phase !== 'playing'}><span>{card.icon}</span><b>{card.name}</b><small>{card.cost} ☀</small><em>{cooldowns[card.id] > 0 ? 'Recarga…' : card.description}</em></button>)}</div>
        <div className="garden-web-progress"><b>{game.spawned}/{total}</b><small>OLEADA</small><b>{game.defeated}</b><small>VENCIDOS</small></div>
      </div>
      <div className="garden-web-board-wrap"><div className="garden-web-lawn">
        {Array.from({ length: ROWS }, (_, row) => <div className="garden-web-row" key={row}>
          <div className="garden-web-mower">{game.mowers[row] ? '🚜' : ''}</div>
          {Array.from({ length: COLS }, (_, col) => {
            const plant = game.plants.find(p => p.row === row && p.col === col)
            return <button key={col} className="garden-web-cell" onClick={() => place(row, col)} aria-label={'Fila ' + (row + 1) + ', casilla ' + (col + 1)}>
              {plant && <span className={'garden-web-plant ' + plant.kind}>{PLANTS.find(p => p.id === plant.kind)?.icon}<i style={{ width: Math.max(5, plant.hp / (PLANTS.find(p => p.id === plant.kind)?.hp || 1) * 100) + '%' }} /></span>}
            </button>
          })}
          <div className="garden-web-enemy-lane">{game.zombies.filter(z => z.row === row).map(z => <span key={z.id} className={'garden-web-zombie ' + z.kind} style={{ left: (z.x / 9.1 * 100) + '%' }} title={z.kind}><span>{z.kind === 'bucket' ? '🪣' : z.kind === 'cone' ? '🔺' : ''}</span>🧟<i style={{ width: Math.max(0, z.hp / z.maxHp * 100) + '%' }} /></span>)}</div>
          {game.shots.filter(s => s.row === row).map(s => <span key={s.id} className={'garden-web-shot ' + s.kind} style={{ left: ((s.x / 9.1) * 100) + '%' }} />)}
          {game.suns.filter(s => s.row === row).map(s => <button key={s.id} className="garden-web-sun-drop" style={{ left: (s.col / 9 * 100) + '%' }} onClick={() => collect(s.id)}>☀</button>)}
        </div>)}
      </div></div>
      <div className="garden-web-footer"><p>{message}</p>
        {game.phase === 'intro' && <button onClick={start}>▶ Jugar nivel {level}</button>}
        {game.phase === 'playing' && <><div className="garden-web-wave"><span style={{ width: progress + '%' }} /></div><span className="garden-web-live">● EN PARTIDA</span></>}
        {game.phase === 'won' && <><strong>¡Nivel superado!</strong>{level < LEVELS ? <button onClick={nextLevel}>Siguiente nivel →</button> : <button onClick={() => chooseLevel(1)}>Volver al inicio</button>}</>}
        {game.phase === 'lost' && <><strong>¡La casa está en peligro!</strong><button onClick={start}>↻ Reintentar nivel</button></>}
      </div>
    </section>
    <p className="garden-web-note">Juego independiente creado para Cut-real. Usa personajes, nombres y gráficos originales; no incluye archivos del juego comercial de PopCap/EA.</p>
  </main>
}
