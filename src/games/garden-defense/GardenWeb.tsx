import { useEffect, useRef, useState } from 'react'
import './GardenWeb.css'

type PlantKind = 'sunbud' | 'peashoot' | 'barkwall'
type Plant = { id: number; kind: PlantKind; row: number; col: number; hp: number; timer: number }
type Zombie = { id: number; row: number; x: number; hp: number; bite: number; speed: number; kind: 'walker' | 'cone' }
type Shot = { id: number; row: number; x: number; damage: number }
type GameState = { plants: Plant[]; zombies: Zombie[]; shots: Shot[]; sun: number; spawned: number; kills: number; tick: number; mowers: boolean[]; status: 'ready' | 'playing' | 'won' | 'lost' }
const ROWS = 5, COLS = 9, TOTAL = 12
const CARDS: { id: PlantKind; name: string; cost: number; icon: string; desc: string }[] = [
  { id: 'sunbud', name: 'Brotesol', cost: 50, icon: '☀️', desc: 'Genera energía solar' },
  { id: 'peashoot', name: 'Lanzabrote', cost: 100, icon: '🌱', desc: 'Dispara semillas' },
  { id: 'barkwall', name: 'Troncomuro', cost: 50, icon: '🪵', desc: 'Detiene a los caminantes' },
]
const fresh = (): GameState => ({ plants: [], zombies: [], shots: [], sun: 150, spawned: 0, kills: 0, tick: 0, mowers: Array(ROWS).fill(true), status: 'ready' })
let nextId = 1

export function GardenWeb({ onExit }: { onExit: () => void }) {
  const [game, setGame] = useState<GameState>(fresh)
  const [selected, setSelected] = useState<PlantKind>('peashoot')
  const [notice, setNotice] = useState('Elegí una planta y colocala en el jardín.')
  const gameRef = useRef(game)
  gameRef.current = game

  useEffect(() => {
    if (game.status !== 'playing') return
    const timer = window.setInterval(() => {
      setGame(prev => {
        if (prev.status !== 'playing') return prev
        const tick = prev.tick + 1
        let sun = prev.sun
        let spawned = prev.spawned
        let kills = prev.kills
        let plants = prev.plants.map(p => ({ ...p, timer: p.timer + 1 }))
        let zombies = prev.zombies.map(z => ({ ...z }))
        let shots = prev.shots.map(s => ({ ...s, x: s.x + 0.075 }))
        const mowers = [...prev.mowers]

        plants.forEach(p => {
          if (p.kind === 'sunbud' && p.timer >= 55) { sun += 25; p.timer = 0 }
          if (p.kind === 'peashoot' && p.timer >= 13 && zombies.some(z => z.row === p.row && z.x > p.col + 0.45)) {
            shots.push({ id: nextId++, row: p.row, x: p.col + 0.72, damage: 25 }); p.timer = 0
          }
        })

        if (spawned < TOTAL && tick % 34 === 0) {
          const row = Math.floor(Math.random() * ROWS)
          const cone = spawned > 5 && spawned % 3 === 0
          zombies.push({ id: nextId++, row, x: 9.15, hp: cone ? 145 : 80, bite: cone ? 18 : 12, speed: cone ? 0.008 : 0.011, kind: cone ? 'cone' : 'walker' })
          spawned++
        }

        shots = shots.filter(s => {
          const target = zombies.find(z => z.row === s.row && Math.abs(z.x - s.x) < 0.24)
          if (target) { target.hp -= s.damage; return false }
          return s.x < 9.6
        })
        const before = zombies.length
        zombies = zombies.filter(z => z.hp > 0)
        kills += before - zombies.length

        zombies.forEach(z => {
          const col = Math.floor(z.x)
          const blocker = plants.find(p => p.row === z.row && p.col === col)
          if (blocker) {
            blocker.hp -= z.bite * 0.1
          } else {
            z.x -= z.speed * 10
          }
          if (z.x < 0.12 && mowers[z.row]) {
            mowers[z.row] = false
            z.x = -3
          }
        })
        plants = plants.filter(p => p.hp > 0)
        zombies = zombies.filter(z => z.x > -2.5)
        const lost = zombies.some(z => z.x <= 0.12 && !mowers[z.row])
        const won = spawned >= TOTAL && zombies.length === 0
        return { ...prev, plants, zombies, shots, sun, spawned, kills, tick, mowers, status: lost ? 'lost' : won ? 'won' : 'playing' }
      })
    }, 100)
    return () => window.clearInterval(timer)
  }, [game.status])

  const start = () => { nextId = 1; setGame({ ...fresh(), status: 'playing' }); setNotice('¡Que no crucen el jardín!') }
  const plantAt = (row: number, col: number) => {
    if (game.status !== 'playing') return
    if (game.plants.some(p => p.row === row && p.col === col)) { setNotice('Ese espacio ya está ocupado.'); return }
    const card = CARDS.find(c => c.id === selected)!
    if (game.sun < card.cost) { setNotice('Necesitás más energía solar.'); return }
    const hp = selected === 'barkwall' ? 620 : 220
    setGame(g => ({ ...g, sun: g.sun - card.cost, plants: [...g.plants, { id: nextId++, kind: selected, row, col, hp, timer: 0 }] }))
  }
  const collectSun = () => { if (game.status === 'playing') setGame(g => ({ ...g, sun: g.sun + 25 })) }

  return <main className="garden-web">
    <header className="garden-web-head">
      <div><span className="garden-web-kicker">CUT-REAL ARCADE · DEFENSA DEL JARDÍN</span><h1>El jardín contraataca</h1><p>Una aventura de estrategia original, jugable directamente en tu navegador.</p></div>
      <button className="garden-web-back" onClick={onExit}>← Volver a juegos</button>
    </header>
    <section className="garden-web-panel">
      <div className="garden-web-toolbar">
        <div className="garden-web-sun" onClick={collectSun} role="button" tabIndex={0} title="Tocá para recoger energía">☀ <b>{game.sun}</b><small>ENERGÍA</small></div>
        <div className="garden-web-cards">{CARDS.map(card => <button key={card.id} className={'garden-web-card ' + (selected === card.id ? 'active' : '')} onClick={() => setSelected(card.id)} disabled={game.status !== 'playing' || game.sun < card.cost}><span>{card.icon}</span><b>{card.name}</b><small>{card.cost} ☀</small><em>{card.desc}</em></button>)}</div>
        <div className="garden-web-progress"><b>{Math.min(game.spawned, TOTAL)} / {TOTAL}</b><small>ENEMIGOS</small><b>{game.kills}</b><small>DETENIDOS</small></div>
      </div>
      <div className="garden-web-board-wrap">
        <div className="garden-web-lawn">
          {Array.from({ length: ROWS }, (_, row) => <div className="garden-web-row" key={row}>
            <div className="garden-web-mower">{game.mowers[row] ? '🚜' : ' '}</div>
            {Array.from({ length: COLS }, (_, col) => {
              const plant = game.plants.find(p => p.row === row && p.col === col)
              return <button key={col} className="garden-web-cell" onClick={() => plantAt(row, col)} aria-label={'Fila ' + (row + 1) + ', casilla ' + (col + 1)}>
                {plant && <span className={'garden-web-plant ' + plant.kind}>{plant.kind === 'sunbud' ? '🌻' : plant.kind === 'peashoot' ? '🌿' : '🪵'}<i style={{ width: Math.max(8, plant.hp / (plant.kind === 'barkwall' ? 620 : 220) * 100) + '%' }} /></span>}
              </button>
            })}
            <div className="garden-web-enemy-lane">{game.zombies.filter(z => z.row === row).map(z => <span key={z.id} className={'garden-web-zombie ' + z.kind} style={{ left: (100 - (z.x / 9.2) * 100) + '%' }}>{z.kind === 'cone' ? '🧟‍♂️' : '🧟'}</span>)}</div>
            {game.shots.filter(s => s.row === row).map(s => <span key={s.id} className="garden-web-shot" style={{ left: (s.x / 9.2) * 100 + '%' }} />)}
          </div>)}
        </div>
      </div>
      <div className="garden-web-footer">
        <p>{notice}</p>
        {game.status === 'ready' && <button onClick={start}>▶ Comenzar partida</button>}
        {game.status === 'playing' && <span className="garden-web-live">● PARTIDA EN CURSO</span>}
        {(game.status === 'won' || game.status === 'lost') && <><strong>{game.status === 'won' ? '¡Jardín protegido!' : '¡Los caminantes llegaron al final!'}</strong><button onClick={start}>↻ Volver a jugar</button></>}
      </div>
    </section>
    <p className="garden-web-note">Juego original de Cut-real. No utiliza archivos, música ni ilustraciones del videojuego Plants vs. Zombies.</p>
  </main>
}
