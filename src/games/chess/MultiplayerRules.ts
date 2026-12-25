/**
 * Independent multi-seat chess rules for Qt Real 2.
 *
 * These are documented house variants: 3/5/6 seats use regular polygon masks
 * and 4 seats use the standard 14x14 cross footprint. Rules are intentionally
 * separate from chess.js and the Stockfish 19 single-player worker.
 */
export type Seat = 0 | 1 | 2 | 3 | 4 | 5
export type VariantPlayers = 3 | 4 | 5 | 6
export type PieceKind = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn'
export interface Cell { x: number; y: number }
export interface MultiPiece extends Cell { seat: Seat; kind: PieceKind; hasMoved?: boolean }
export interface MultiMove { from: Cell; to: Cell; promotion?: 'queen' | 'rook' | 'bishop' | 'knight' }
export interface MultiState {
  variant: VariantPlayers
  size: number
  cells: string[]
  pieces: MultiPiece[]
  seats: Seat[]
  turn: Seat
  eliminated: Seat[]
  ply: number
  lastMove: MultiMove | null
  winner: Seat | null
}
const key = (c: Cell) => c.x + ',' + c.y
const same = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y
const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]] as const
const hexDirs = [[1,0],[-1,0],[0,1],[0,-1],[1,-1],[-1,1]] as const
const hexBishopDirs = [[1,1],[-1,-1],[2,-1],[-2,1],[-1,2],[1,-2]] as const
const inside = (size: number, c: Cell) => c.x >= 0 && c.y >= 0 && c.x < size && c.y < size
function pointInPolygon(x:number,y:number,poly:Array<[number,number]>) {
  let hit=false
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [xi,yi]=poly[i], [xj,yj]=poly[j]
    if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/(yj-yi)+xi))hit=!hit
  }
  return hit
}
function boardCells(players:VariantPlayers,size:number):string[] {
  const out:string[]=[]
  if(players===4){
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      if((x>=3&&x<=10)||(y>=3&&y<=10))out.push(key({x,y}))
    }
    return out
  }
  if(players===3){
    // Compact axial hexagon: 15 staggered rows, 169 contiguous hex cells.
    const radius=10
    for(let r=-radius;r<=radius;r++){
      const qMin=Math.max(-radius,-r-radius),qMax=Math.min(radius,-r+radius)
      for(let q=qMin;q<=qMax;q++)out.push(key({x:q+radius,y:r+radius}))
    }
    return out
  }
  const center=(size-1)/2, radius=center-0.15
  const poly=Array.from({length:players},(_,i)=>{
    const a=-Math.PI/2+i*2*Math.PI/players
    return [center+Math.cos(a)*radius,center+Math.sin(a)*radius] as [number,number]
  })
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(pointInPolygon(x,y,poly))out.push(key({x,y}))
  return out
}
function edgeRanks(players:VariantPlayers,size:number,seat:number,cells:Set<string>,occupied:Set<string>) {
  if(players===4){
    if(seat===0)return {major:Array.from({length:8},(_,i)=>({x:i+3,y:0})),pawns:Array.from({length:8},(_,i)=>({x:i+3,y:1}))}
    if(seat===1)return {major:Array.from({length:8},(_,i)=>({x:size-1,y:i+3})),pawns:Array.from({length:8},(_,i)=>({x:size-2,y:i+3}))}
    if(seat===2)return {major:Array.from({length:8},(_,i)=>({x:size-1-(i+3),y:size-1})),pawns:Array.from({length:8},(_,i)=>({x:size-1-(i+3),y:size-2}))}
    return {major:Array.from({length:8},(_,i)=>({x:0,y:size-1-(i+3)})),pawns:Array.from({length:8},(_,i)=>({x:1,y:size-1-(i+3)}))}
  }
  if(players===3){
    const radius=10
    const major=Array.from({length:8},(_,index)=>{
      const i=index+1
      if(seat===0)return {x:i+radius,y:0}
      if(seat===1)return {x:i+radius,y:2*radius-i}
      return {x:0,y:i+radius}
    })
    major.forEach(p=>occupied.add(key(p)))
    const forward=forwardFor(players,seat,size)
    const pawns=major.map(p=>{
      const candidates=[{x:p.x+forward.x,y:p.y+forward.y},{x:p.x+forward.x*2,y:p.y+forward.y*2}]
      const best=candidates.find(q=>cells.has(key(q))&&!occupied.has(key(q)))
      if(!best)return p
      occupied.add(key(best));return best
    })
    return {major,pawns}
  }
  const center=(size-1)/2, radius=center-0.15
  const a1=-Math.PI/2+seat*2*Math.PI/players, a2=-Math.PI/2+(seat+1)*2*Math.PI/players
  const p1={x:center+Math.cos(a1)*radius,y:center+Math.sin(a1)*radius}
  const p2={x:center+Math.cos(a2)*radius,y:center+Math.sin(a2)*radius}
  const dx=p2.x-p1.x,dy=p2.y-p1.y,len2=dx*dx+dy*dy
  const edge=[...cells].map(s=>{const [x,y]=s.split(',').map(Number);const t=Math.max(0,Math.min(1,((x-p1.x)*dx+(y-p1.y)*dy)/len2));const ex=p1.x+t*dx,ey=p1.y+t*dy;return {x,y,d:Math.hypot(x-ex,y-ey),t}}).filter(p=>p.d<1.15&&p.t>0.08&&p.t<0.92&&!occupied.has(key(p))).sort((a,b)=>a.t-b.t)
  const chosen=Array.from({length:8},(_,i)=>edge[Math.round(i*(edge.length-1)/7)]).filter(Boolean)
  const ux=center-(p1.x+p2.x)/2,uy=center-(p1.y+p2.y)/2,ul=Math.hypot(ux,uy)||1
  const inward={x:ux/ul,y:uy/ul}
  const major=chosen.map(p=>({x:p.x,y:p.y}))
  major.forEach(p=>occupied.add(key(p)))
  const pawns=chosen.map(p=>{
    const candidates=[...cells].map(s=>{const [x,y]=s.split(',').map(Number);const t=Math.max(0,Math.min(1,((x-p1.x)*dx+(y-p1.y)*dy)/len2));const ex=p1.x+t*dx,ey=p1.y+t*dy;const d=Math.hypot(x-ex,y-ey);const ideal={x:p.x+inward.x*1.6,y:p.y+inward.y*1.6};return {x,y,t,d,score:Math.hypot(x-ideal.x,y-ideal.y)+Math.abs(t-p.t)*3+Math.abs(d-1.6)*0.4}}).filter(q=>!occupied.has(key(q))&&q.d>0.65&&q.d<2.8&&Math.abs(q.t-p.t)<0.14).sort((a,b)=>a.score-b.score)
    const best=candidates[0]
    if(!best)return p
    const pawn={x:best.x,y:best.y};occupied.add(key(pawn));return pawn
  })
  return {major,pawns}
}
function forwardFor(players:VariantPlayers,seat:number,size:number):Cell {
  if(players===4)return seat===0?{x:0,y:1}:seat===1?{x:-1,y:0}:seat===2?{x:0,y:-1}:{x:1,y:0}
  if(players===3)return seat===0?{x:0,y:1}:seat===1?{x:-1,y:0}:{x:1,y:0}
  const center=(size-1)/2,a=-Math.PI/2+(seat+.5)*2*Math.PI/players
  const vx=center-Math.cos(a)*(center-.15),vy=center-Math.sin(a)*(center-.15),l=Math.hypot(vx,vy)||1
  const dx=vx/l,dy=vy/l
  if(Math.abs(dx)>Math.abs(dy))return {x:Math.sign(dx),y:0}
  return {x:0,y:Math.sign(dy)}
}
export function createMultiGame(players:VariantPlayers):MultiState {
  const size=players===4?14:players===3?21:25,cells=boardCells(players,size),cellSet=new Set(cells),pieces:MultiPiece[]=[],occupied=new Set<string>()
  const order:PieceKind[]=['rook','knight','bishop','queen','king','bishop','knight','rook']
  for(let seat=0;seat<players;seat++){
    const ranks=edgeRanks(players,size,seat,cellSet,occupied)
    ranks.major.forEach((c,i)=>{if(cellSet.has(key(c))&&!pieces.some(p=>same(p,c))){occupied.add(key(c));pieces.push({...c,seat:seat as Seat,kind:order[i]})}})
    ranks.pawns.forEach(c=>{if(cellSet.has(key(c))&&!pieces.some(p=>same(p,c))){occupied.add(key(c));pieces.push({...c,seat:seat as Seat,kind:'pawn',hasMoved:false})}})
  }
  return {variant:players,size,cells,pieces,seats:Array.from({length:players},(_,i)=>i as Seat),turn:0,eliminated:[],ply:0,lastMove:null,winner:null}
}
function rayMoves(state:MultiState,p:MultiPiece,vectors:readonly (readonly [number,number])[],max=state.size):Cell[] {
  const result:Cell[]=[]
  for(const [dx,dy] of vectors)for(let n=1;n<=max;n++){
    const c={x:p.x+dx*n,y:p.y+dy*n},k=key(c)
    if(!inside(state.size,c)||!state.cells.includes(k))break
    const target=state.pieces.find(q=>same(q,c))
    if(target){if(target.seat!==p.seat)result.push(c);break}
    result.push(c)
  }
  return result
}
function pseudoMoves(state:MultiState,p:MultiPiece):Cell[] {
  const orth=[[1,0],[-1,0],[0,1],[0,-1]] as const,diag=[[1,1],[1,-1],[-1,1],[-1,-1]] as const
  if(state.variant===3){
    if(p.kind==='rook')return rayMoves(state,p,[[1,0],[-1,0],[0,1],[0,-1],[1,-1],[-1,1]])
    if(p.kind==='bishop')return rayMoves(state,p,hexBishopDirs)
    if(p.kind==='queen')return [...rayMoves(state,p,hexDirs),...rayMoves(state,p,hexBishopDirs)]
    if(p.kind==='king')return rayMoves(state,p,hexDirs,1)
    if(p.kind==='knight')return [[2,1],[1,2],[-1,3],[-2,1],[-1,-2],[1,-3],[2,-1],[1,-2],[-1,-1],[-2,2],[-1,1],[2,-2]].map(([x,y])=>({x:p.x+x,y:p.y+y})).filter(c=>inside(state.size,c)&&state.cells.includes(key(c))&&state.pieces.every(q=>!same(q,c)||q.seat!==p.seat))
  }
  if(p.kind==='rook')return rayMoves(state,p,orth)
  if(p.kind==='bishop')return rayMoves(state,p,diag)
  if(p.kind==='queen')return rayMoves(state,p,dirs)
  if(p.kind==='king')return rayMoves(state,p,dirs,1)
  if(p.kind==='knight')return [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]].map(([x,y])=>({x:p.x+x,y:p.y+y})).filter(c=>inside(state.size,c)&&state.cells.includes(key(c))&&state.pieces.every(q=>!same(q,c)||q.seat!==p.seat))
  const f=forwardFor(state.variant,p.seat,state.size),side={x:-f.y,y:f.x}
  const one={x:p.x+f.x,y:p.y+f.y},two={x:p.x+f.x*2,y:p.y+f.y*2}
  const moves:Cell[]=[]
  if(state.cells.includes(key(one))&&!state.pieces.some(q=>same(q,one))){moves.push(one);if(!p.hasMoved&&state.cells.includes(key(two))&&!state.pieces.some(q=>same(q,two)))moves.push(two)}
  if(state.variant===3){
    const attacks=p.seat===0?[[1,0],[-1,1]]:p.seat===1?[[-1,1],[0,-1]]:[[0,1],[1,-1]]
    for(const [dx,dy] of attacks){const c={x:p.x+dx,y:p.y+dy};if(state.cells.includes(key(c))&&state.pieces.some(q=>same(q,c)&&q.seat!==p.seat))moves.push(c)}
  }else{
    for(const sign of [-1,1]){const c={x:p.x+f.x+side.x*sign,y:p.y+f.y+side.y*sign};if(state.cells.includes(key(c))&&state.pieces.some(q=>same(q,c)&&q.seat!==p.seat))moves.push(c)}
  }
  return moves
}
function attacked(state:MultiState,target:Cell,bySeat:Seat):boolean {
  return state.pieces.some(p=>{
    if(p.seat!==bySeat)return false
    if(p.kind==='pawn'){
      if(state.variant===3){
        const attacks=p.seat===0?[[1,0],[-1,1]]:p.seat===1?[[-1,1],[0,-1]]:[[0,1],[1,-1]]
        return attacks.some(([dx,dy])=>same({x:p.x+dx,y:p.y+dy},target))
      }
      const f=forwardFor(state.variant,p.seat,state.size),side={x:-f.y,y:f.x}
      return [-1,1].some(sign=>same({x:p.x+f.x+side.x*sign,y:p.y+f.y+side.y*sign},target))
    }
    return pseudoMoves(state,p).some(c=>same(c,target))
  })
}
export function isKingInCheck(state:MultiState,seat:Seat):boolean {
  const king=state.pieces.find(p=>p.seat===seat&&p.kind==='king')
  return !!king&&state.pieces.some(p=>p.seat!==seat&&!state.eliminated.includes(p.seat)&&attacked(state,king,p.seat))
}
export function getLegalMoves(state:MultiState,seat:Seat):MultiMove[] {
  if(state.winner!==null||state.eliminated.includes(seat))return []
  const result:MultiMove[]=[]
  for(const p of state.pieces.filter(q=>q.seat===seat)){
    for(const to of pseudoMoves(state,p)){
      const captured=state.pieces.find(q=>same(q,to))
      const eliminated=captured?.kind==='king'?[...state.eliminated,captured.seat]:state.eliminated
      const nextPieces=state.pieces.filter(q=>!same(q,p)&&!same(q,to)&&!eliminated.includes(q.seat)).concat({...p,...to})
      const next:MultiState={...state,pieces:nextPieces,eliminated}
      const king=next.pieces.find(q=>q.seat===seat&&q.kind==='king')
      if(king&&!next.seats.some(rival=>rival!==seat&&!next.eliminated.includes(rival)&&attacked(next,king,rival)))result.push({from:{x:p.x,y:p.y},to})
    }
  }
  return result
}
export function applyMultiMove(state:MultiState,seat:Seat,move:MultiMove):MultiState {
  if(state.turn!==seat)throw new Error('No es el turno de este jugador.')
  if(!getLegalMoves(state,seat).some(m=>same(m.from,move.from)&&same(m.to,move.to)))throw new Error('Movimiento ilegal.')
  const moving=state.pieces.find(p=>same(p,move.from)&&p.seat===seat)
  if(!moving)throw new Error('No existe esa pieza.')
  const captured=state.pieces.find(p=>same(p,move.to))
  const eliminated=[...state.eliminated]
  if(captured?.kind==='king'&&!eliminated.includes(captured.seat))eliminated.push(captured.seat)
  let pieces=state.pieces.filter(p=>!same(p,move.from)&&!same(p,move.to)&&!eliminated.includes(p.seat))
  const center=(state.size-1)/2,forward=forwardFor(state.variant,seat,state.size)
  const progress=(move.to.x-center)*forward.x+(move.to.y-center)*forward.y
  const promoted=moving.kind==='pawn'?(move.promotion??(progress>center-1?'queen':undefined)??'pawn'):moving.kind
  pieces=[...pieces,{...move.to,seat,kind:promoted,hasMoved:true}]
  const active=state.seats.filter(s=>!eliminated.includes(s))
  const winner=active.length===1?active[0]:null
  let turn=seat
  if(!winner){const start=state.seats.indexOf(seat);for(let i=1;i<=state.seats.length;i++){const candidate=state.seats[(start+i)%state.seats.length];if(!eliminated.includes(candidate)){turn=candidate;break}}}
  const next:MultiState={...state,pieces,seats:state.seats,turn,eliminated,ply:state.ply+1,lastMove:move,winner}
  if(!winner&&getLegalMoves(next,turn).length===0){
    const mateEliminated=[...next.eliminated,turn]
    const remaining=next.seats.filter(s=>!mateEliminated.includes(s))
    let following=turn
    const start=next.seats.indexOf(turn)
    for(let i=1;i<=next.seats.length;i++){const candidate=next.seats[(start+i)%next.seats.length];if(!mateEliminated.includes(candidate)){following=candidate;break}}
    return {...next,pieces:next.pieces.filter(p=>p.seat!==turn),eliminated:mateEliminated,winner:remaining.length===1?remaining[0]:null,turn:remaining.length?following:turn}
  }
  return next
}
const VALUE:Record<PieceKind,number>={king:10000,queen:900,rook:500,bishop:335,knight:325,pawn:100}
/**
 * Multiplayer evaluator: tactical capture search, king safety, exposure to every
 * rival, mobility and development. Kept isolated from the single-player engine.
 */
export function chooseMoisesMove(state:MultiState,seat:Seat):MultiMove|null {
  const legal=getLegalMoves(state,seat)
  if(!legal.length)return null
  let best:MultiMove|null=null,bestScore=-Infinity
  const center=(state.size-1)/2
  for(const move of legal){
    const moving=state.pieces.find(p=>same(p,move.from))
    if(!moving)continue
    const captured=state.pieces.find(p=>same(p,move.to))
    const eliminated=captured?.kind==='king'?[...state.eliminated,captured.seat]:state.eliminated
    const nextPieces=state.pieces.filter(p=>!same(p,move.from)&&!same(p,move.to)&&!eliminated.includes(p.seat)).concat({...moving,...move.to,hasMoved:true})
    const next:MultiState={...state,pieces:nextPieces,eliminated}
    let score=captured?VALUE[captured.kind]+(captured.kind==='king'?30000:0):0
    // Keep the king safe and avoid offering valuable pieces to any opponent.
    let worstThreat=0,threatCount=0
    const ownPieces=nextPieces.filter(p=>p.seat===seat)
    for(const rival of state.seats){
      if(rival===seat||eliminated.includes(rival))continue
      const rivals=nextPieces.filter(p=>p.seat===rival)
      for(const rivalPiece of rivals){
        for(const square of pseudoMoves(next,rivalPiece)){
          const victim=ownPieces.find(p=>same(p,square))
          if(victim){
            threatCount++
            const loss=VALUE[victim.kind]*(victim.kind==='king'?2.5:1)
            worstThreat=Math.max(worstThreat,loss)
          }
        }
      }
    }
    score-=worstThreat*0.82+Math.max(0,threatCount-1)*18
    // Reward checks and immediate tactical pressure on every remaining rival.
    let checks=0,pressure=0
    for(const rival of state.seats){
      if(rival===seat||eliminated.includes(rival))continue
      const king=nextPieces.find(p=>p.seat===rival&&p.kind==='king')
      if(king&&ownPieces.some(piece=>pseudoMoves(next,piece).some(square=>same(square,king))))checks++
      for(const piece of ownPieces){
        const targets=pseudoMoves(next,piece)
        pressure+=targets.reduce((n,square)=>n+(nextPieces.some(p=>p.seat===rival&&same(p,square))?1:0),0)
      }
    }
    score+=checks*175+pressure*9
    // Prefer active development and central squares without abandoning safety.
    const fromCenter=Math.hypot(move.from.x-center,move.from.y-center)
    const toCenter=Math.hypot(move.to.x-center,move.to.y-center)
    score+=(fromCenter-toCenter)*2.4
    if(moving.kind==='pawn')score+=Math.max(0,((move.to.x-center)*forwardFor(state.variant,seat,state.size).x+(move.to.y-center)*forwardFor(state.variant,seat,state.size).y))*0.8
    // Small deterministic tie-break so identical positions behave consistently.
    score+=((move.from.x*17+move.from.y*31+move.to.x*13+move.to.y*7+state.ply)%19)/100
    if(score>bestScore){bestScore=score;best=move}
  }
  return best
}

export function chooseMoisesMove(state:MultiState,seat:Seat):MultiMove|null {
  const legal=getLegalMoves(state,seat)
  if(!legal.length)return null
  let best=legal[0],bestScore=-Infinity
  for(const move of legal){
    const target=state.pieces.find(p=>same(p,move.to))
    const moving=state.pieces.find(p=>same(p,move.from))!
    const captured=state.pieces.find(p=>same(p,move.to))
    const eliminated=captured?.kind==='king'?[...state.eliminated,captured.seat]:state.eliminated
    const nextPieces=state.pieces.filter(p=>!same(p,move.from)&&!same(p,move.to)&&!eliminated.includes(p.seat)).concat({...moving,...move.to})
    const next={...state,pieces:nextPieces,eliminated}
    let score=(target?VALUE[target.kind]+(target.kind==='king'?20000:0):0)-VALUE[moving.kind]*.035
    let exposure=0
    const ownPieces=nextPieces.filter(p=>p.seat===seat)
    for(const rival of state.seats){
      if(rival===seat||state.eliminated.includes(rival))continue
      const rivals=nextPieces.filter(p=>p.seat===rival)
      for(const rivalPiece of rivals){
        const targets=pseudoMoves(next,rivalPiece)
        for(const own of ownPieces)if(targets.some(square=>same(square,own)))exposure=Math.max(exposure,VALUE[own.kind]*.72)
      }
    }
    score-=exposure
    score+=(state.size/2-Math.hypot(move.to.x-(state.size-1)/2,move.to.y-(state.size-1)/2))*1.5
    score+=((move.from.x*17+move.from.y*31+move.to.x*13+move.to.y*7+state.ply)%19)/100
    if(score>bestScore){bestScore=score;best=move}
  }
  return best
}
