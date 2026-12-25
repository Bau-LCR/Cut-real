import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChessGame } from '../components/ChessGame'
import { MinesweeperGame } from '../components/MinesweeperGame'
import { LastZoneGame } from '../games/last-zone'

type Game = 'chess' | 'minesweeper' | 'lastzone' | null

export function GamesPage() {
  const navigate = useNavigate()
  const [selected, setSelected] = useState<Game>(null)
  const [instance, setInstance] = useState(0)
  const back = () => setSelected(null)
  const newChess = () => setInstance(v => v + 1)
  return <main className={`games-page ${selected === 'chess' ? 'games-page-chess' : ''}`}>
    {selected !== 'chess' && <header className="games-page-head">
      <div><span className="chess-kicker">CUT-REAL ARCADE</span><h1>{selected ? 'Zona de juegos' : 'Elegí tu juego'}</h1><p>Las partidas se guardan en tu biblioteca de juegos, no en el historial de conversaciones.</p></div>
      <div className="games-page-nav">{selected && <button className="btn" onClick={back}>← Todos los juegos</button>}<button className="btn" onClick={() => navigate('/')}>← Volver a los chats</button></div>
    </header>}
    {!selected ? <section className="games-page-grid">
      <button className="games-page-card" onClick={() => setSelected('chess')}><span className="games-page-art chess-art">♟</span><span><b>Ajedrez</b><small>Jugá contra Moisés, elegí dificultad y recuperá tus partidas.</small></span><i>→</i></button>
      <button className="games-page-card" onClick={() => setSelected('minesweeper')}><span className="games-page-art mines-art">▦</span><span><b>Buscaminas</b><small>Competí por victorias y por el mejor tiempo.</small></span><i>→</i></button>
      <button className="games-page-card" onClick={() => setSelected('lastzone')}><span className="games-page-art lastzone-art">◈</span><span><b>Última Zona</b><small>Supervivencia 3D contra bots.</small></span><i>→</i></button>
    </section> : selected === 'chess' ? <ChessGame key={instance} conversationId="" onExit={back} onNewGame={newChess} onBackToChats={() => navigate('/')}/> : selected === 'minesweeper' ? <MinesweeperGame onExit={back}/> : <LastZoneGame onExit={back}/>}
  </main>
}
