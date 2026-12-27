import '../games/garden-defense/GardenCard.css'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChessGame } from '../components/ChessGame'
import { MinesweeperGame } from '../components/MinesweeperGame'
import { LastZoneGame } from '../games/last-zone'
import { GardenOpenSource } from '../games/garden-defense/GardenOpenSource'
import { MultiplayerChess } from '../games/chess/MultiplayerChess'

type Game = 'chess' | 'minesweeper' | 'lastzone' | 'garden' | null

export function GamesPage() {
  const navigate = useNavigate()
  const [selected, setSelected] = useState<Game>(null)
  const [instance, setInstance] = useState(0)
  const [chessMode, setChessMode] = useState<'single'|'multi'|null>(null)
  const back = () => { setSelected(null); setChessMode(null) }
  const newChess = () => setInstance(v => v + 1)
  const backChessMode = () => setChessMode(null)
  return <main className={'games-page ' + (selected === 'chess' ? 'games-page-chess' : '')}>
    {selected !== 'chess' && <header className="games-page-head">
      <div><span className="chess-kicker">CUT-REAL ARCADE</span><h1>{selected ? 'Zona de juegos' : 'Elegí tu juego'}</h1><p>Las partidas se guardan en tu biblioteca de juegos, no en el historial de conversaciones.</p></div>
      <div className="games-page-nav">{selected && <button className="btn" onClick={back}>← Todos los juegos</button>}<button className="btn" onClick={() => navigate('/')}>← Volver a los chats</button></div>
    </header>}
    {!selected ? <section className="games-page-grid">
      <button className="games-page-card" onClick={() => setSelected('chess')}><span className="games-page-art chess-art">♟</span><span><b>Ajedrez</b><small>Jugá contra Moisés, elegí dificultad y recuperá tus partidas.</small></span><i>→</i></button>
      <button className="games-page-card" onClick={() => setSelected('minesweeper')}><span className="games-page-art mines-art">▦</span><span><b>Buscaminas</b><small>Competí por victorias y por el mejor tiempo.</small></span><i>→</i></button>
      <button className="games-page-card" onClick={() => setSelected('lastzone')}><span className="games-page-art lastzone-art">◈</span><span><b>Última Zona</b><small>Supervivencia 3D contra bots.</small></span><i>→</i></button>
      <button className="games-page-card garden-card" onClick={() => setSelected('garden')}><span className="games-page-art garden-art">🌻</span><span><b>El jardín contraataca</b><small>Defendé el jardín en una partida de estrategia dentro de Cut-real.</small></span><i>→</i></button>
    </section> : selected === 'chess' ? !chessMode ? <section className="games-page-grid chess-mode-picker">
      <button className="games-page-card" onClick={() => setChessMode('single')}><span className="games-page-art chess-art">♟</span><span><b>Single Player</b><small>Jugá contra Moisés con Stockfish 19. Tu historial y dificultad permanecen sin cambios.</small></span><i>→</i></button>
      <button className="games-page-card" onClick={() => setChessMode('multi')}><span className="games-page-art chess-art">♟♟</span><span><b>Multiplayer</b><small>Creá salas de 3 a 6 participantes y jugá con amigos.</small></span><i>→</i></button>
      <button className="btn" onClick={back}>← Todos los juegos</button>
    </section> : chessMode === 'single' ? <ChessGame key={instance} conversationId="" onExit={backChessMode} onNewGame={newChess} onBackToChats={() => navigate('/')}/> : <MultiplayerChess onExit={backChessMode}/> : selected === 'minesweeper' ? <MinesweeperGame onExit={back}/> : selected === 'garden' ? <GardenOpenSource onExit={back}/> : <LastZoneGame onExit={back}/>}
  </main>
}
