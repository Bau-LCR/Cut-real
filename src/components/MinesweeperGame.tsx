import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../store/auth'

const SIZE=25
const MINES=145
type Cell={mine:boolean;near:number;open:boolean;flag:boolean;exploded?:boolean}
function buildBoard(safe:number):Cell[][]{
 const safeR=Math.floor(safe/SIZE),safeC=safe%SIZE
 const cells=Array.from({length:SIZE*SIZE},()=>({mine:false,near:0,open:false,flag:false}))
 const candidates=Array.from({length:SIZE*SIZE},(_,i)=>i).filter(i=>i!==safe)
 for(let i=candidates.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]]}
 for(const index of candidates.slice(0,MINES))cells[index].mine=true
 for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++){
  if(cells[r*SIZE+c].mine)continue
  let n=0
  for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){const rr=r+dr,cc=c+dc;if(rr>=0&&rr<SIZE&&cc>=0&&cc<SIZE&&cells[rr*SIZE+cc].mine)n++}
  cells[r*SIZE+c].near=n
 }
 return Array.from({length:SIZE},(_,r)=>cells.slice(r*SIZE,(r+1)*SIZE))
}
function reveal(board:Cell[][],r:number,c:number):Cell[][]{
 const next=board.map(row=>row.map(cell=>({...cell})))
 const queue:[[number,number]]=[[r,c]],seen=new Set<string>()
 while(queue.length){const [y,x]=queue.shift()!,key=y+':'+x;if(seen.has(key))continue;seen.add(key)
  if(y<0||y>=SIZE||x<0||x>=SIZE)continue
  const cell=next[y][x];if(cell.open||cell.flag)continue;cell.open=true
  if(!cell.mine&&cell.near===0)for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(dy||dx)queue.push([y+dy,x+dx])
 }
 return next
}
export function MinesweeperGame({onExit}:{onExit:()=>void}){
 const user=useAuth(s=>s.me)!
 const [ranking,setRanking]=useState<Array<{player_name:string;avatar_url:string|null;wins:number;best_seconds:number|null}>>([])
 const [board,setBoard]=useState<Cell[][]>(()=>buildBoard(-1))
 const [started,setStarted]=useState(false),[result,setResult]=useState<'win'|'loss'|null>(null),[seconds,setSeconds]=useState(0),[flags,setFlags]=useState(0),[first,setFirst]=useState(true)
 const remaining=MINES-flags
 useEffect(()=>{let active=true;void supabase.from('cr_minesweeper_leaderboard').select('player_name,avatar_url,wins,best_seconds').order('wins',{ascending:false}).order('best_seconds',{ascending:true,nullsFirst:false}).limit(20).then(({data})=>{if(active&&data)setRanking(data as typeof ranking)});return()=>{active=false}},[])
 async function recordWin(){const {error}=await supabase.rpc('cr_record_minesweeper_win',{p_seconds:Math.max(1,seconds),p_avatar_url:user.avatar_url??null,p_display_name:user.display_name??null});if(error)return;const {data}=await supabase.from('cr_minesweeper_leaderboard').select('player_name,avatar_url,wins,best_seconds').order('wins',{ascending:false}).order('best_seconds',{ascending:true,nullsFirst:false}).limit(20);if(data)setRanking(data as typeof ranking)}
 useEffect(()=>{if(!started||result)return;const t=window.setInterval(()=>setSeconds(s=>s+1),1000);return()=>window.clearInterval(t)},[started,result])
 const finish=(next:Cell[][])=>{const lost=next.flat().some(cell=>cell.mine&&cell.open);if(lost){setBoard(next.map(row=>row.map(cell=>cell.mine?{...cell,open:true,exploded:cell.open}:cell)));setResult('loss');return}setBoard(next);if(next.flat().every(cell=>cell.mine||cell.open)){setResult('win');void recordWin()}}
 const openCell=(r:number,c:number)=>{if(result||board[r][c].open||board[r][c].flag)return;let current=board
  if(first){current=buildBoard(r*SIZE+c);setFirst(false);setStarted(true)}
  const next=reveal(current,r,c);finish(next)
 }
 const toggleFlag=(e:React.MouseEvent,r:number,c:number)=>{e.preventDefault();if(result||board[r][c].open)return;const next=board.map(row=>row.map(cell=>({...cell})));next[r][c].flag=!next[r][c].flag;setFlags(v=>v+(next[r][c].flag?1:-1));setBoard(next)}
 const reset=()=>{setBoard(buildBoard(-1));setStarted(false);setResult(null);setSeconds(0);setFlags(0);setFirst(true)}
 const numberColors=['','#5b9bdf','#4c9a64','#db6a58','#8272c5','#b97843','#3aa8a5','#b0b8c4','#78818c']
 return <div className="mines-wrap">
  <header className="mines-head"><div><span className="chess-kicker">ZONA DE JUEGOS</span><h1>Buscaminas</h1><p>Un tablero de 25 × 25. Cada casilla cuenta.</p></div><div className="mines-stats"><span>💣 {remaining}</span><span>◷ {Math.floor(seconds/60).toString().padStart(2,'0')}:{(seconds%60).toString().padStart(2,'0')}</span></div></header>
  <div className="mines-toolbar"><span>Click izquierdo: revelar</span><span>Click derecho: bandera</span><button className="btn sm" onClick={reset}>↻ Reiniciar</button><button className="btn sm" onClick={onExit}>Volver a juegos</button></div>
  <div className="mines-scroll"><div className="mines-board" role="grid" aria-label="Buscaminas de 25 por 25">{board.map((row,r)=>row.map((cell,c)=><button key={r*SIZE+c} role="gridcell" aria-label={`Fila ${r+1}, columna ${c+1}`} onClick={()=>openCell(r,c)} onContextMenu={e=>toggleFlag(e,r,c)} disabled={!!result} className={`mine-cell ${cell.open?'opened':''} ${cell.exploded?'exploded':cell.mine&&cell.open?'mine-revealed':''}`}>{cell.flag&&!cell.open?'🚩':cell.open?(cell.mine?'✹':cell.near>0?<b style={{color:numberColors[cell.near]}}>{cell.near}</b>:''):''}</button>))}</div></div>
  {result&&<div className={`mines-result ${result}`} role="status"><b>{result==='win'?'¡GANASTE!':'PERDISTE'}</b><span>{result==='win'?'Limpiaste el campo completo. Excelente trabajo.':'Encontraste una mina. El campo te ganó esta vez.'}</span><button className="btn primary" onClick={reset}>Jugar otra vez</button></div>}
  <section className="mines-ranking"><header><span className="chess-kicker">CLASIFICACIÓN</span><h2>Top Buscaminas</h2><p>Ordenado por victorias y, en caso de empate, por mejor tiempo.</p></header>{ranking.length?ranking.map((entry,i)=><div className="mines-rank-row" key={entry.player_name+'-'+i}><b className="mines-rank-number">{i+1}</b><span className="mines-rank-avatar">{entry.avatar_url?<img src={entry.avatar_url} alt="" referrerPolicy="no-referrer"/>:entry.player_name.slice(0,1).toUpperCase()}</span><b className="mines-rank-name">{entry.player_name}</b><span>{entry.wins} wins</span><strong>{entry.best_seconds===null?'—':Math.floor(entry.best_seconds/60).toString().padStart(2,'0')+':'+(entry.best_seconds%60).toString().padStart(2,'0')}</strong></div>):<p className="mines-ranking-empty">Todavía no hay victorias registradas.</p>}</section><p className="mines-foot">25 × 25 casillas · 145 minas · Una cifra por casilla</p>
 </div>
}
