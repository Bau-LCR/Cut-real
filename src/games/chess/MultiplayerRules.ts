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
  lastMoveQuality?: 'brilliant' | null
  winner: Seat | null
  drawn?: boolean
  drawReason?: string | null
  drawOffer?: Seat | null
  drawVotes?: Seat[]
  drawnSeats?: Seat[]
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
    // Three-sided axial triangle: 21 rows, 231 connected hex cells.
    // Its three edges are the home edges for seats 0, 1 and 2.
    const radius=10
    for(let y=0;y<=2*radius;y++){
      for(let x=0;x<=2*radius-y;x++)out.push(key({x,y}))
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
      if(seat===0)return {x:i,y:0}
      if(seat===1)return {x:2*radius-i,y:i}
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
  // Five- and six-seat boards use a regular polygon footprint. Build each
  // player's complete back rank from eight distinct cells on their own edge,
  // then place a parallel pawn rank toward the center. This avoids sparse or
  // duplicated placements caused by sampling a short/diagonal edge.
  const center=(size-1)/2, radius=center-0.15
  const a1=-Math.PI/2+seat*2*Math.PI/players, a2=-Math.PI/2+(seat+1)*2*Math.PI/players
  const p1={x:center+Math.cos(a1)*radius,y:center+Math.sin(a1)*radius}
  const p2={x:center+Math.cos(a2)*radius,y:center+Math.sin(a2)*radius}
  const dx=p2.x-p1.x,dy=p2.y-p1.y,len2=dx*dx+dy*dy
  const edge=[...cells].map(s=>{
    const [x,y]=s.split(',').map(Number)
    const t=((x-p1.x)*dx+(y-p1.y)*dy)/len2
    const ex=p1.x+t*dx,ey=p1.y+t*dy
    return {x,y,t,d:Math.hypot(x-ex,y-ey)}
  }).filter(p=>p.t>0.055&&p.t<0.945&&p.d<1.05&&!occupied.has(key(p)))
    .sort((a,b)=>a.t-b.t||a.d-b.d)
  const major:Array<Cell>=[]
  for(let i=0;i<8;i++){
    const targetT=0.09+i*0.82/7
    const candidate=edge.filter(p=>!major.some(q=>same(q,p)))
      .sort((a,b)=>Math.abs(a.t-targetT)-Math.abs(b.t-targetT)||a.d-b.d)[0]
    if(candidate)major.push({x:candidate.x,y:candidate.y})
  }
  // If a polygon raster edge is unusually short, fill missing back-rank
  // positions from the closest unused boundary cells instead of duplicating.
  if(major.length<8){
    const fallback=[...cells].map(s=>{const [x,y]=s.split(',').map(Number);const t=((x-p1.x)*dx+(y-p1.y)*dy)/len2;const ex=p1.x+t*dx,ey=p1.y+t*dy;return {x,y,t,d:Math.hypot(x-ex,y-ey)}})
      .filter(p=>p.t>0.04&&p.t<0.96&&p.d<1.8&&!occupied.has(key(p))&&!major.some(q=>same(q,p)))
      .sort((a,b)=>a.d-b.d||a.t-b.t)
    for(const p of fallback){if(major.length===8)break;major.push({x:p.x,y:p.y})}
  }
  major.sort((a,b)=>((a.x-p1.x)*dx+(a.y-p1.y)*dy)-((b.x-p1.x)*dx+(b.y-p1.y)*dy))
  major.forEach(p=>occupied.add(key(p)))
  const ux=center-(p1.x+p2.x)/2,uy=center-(p1.y+p2.y)/2,ul=Math.hypot(ux,uy)||1
  const inward={x:ux/ul,y:uy/ul}
  const pawns:Cell[]=[]
  for(const back of major){
    const ideal={x:back.x+inward.x*1.65,y:back.y+inward.y*1.65}
    const candidates=[...cells].map(s=>{const [x,y]=s.split(',').map(Number);const t=((x-p1.x)*dx+(y-p1.y)*dy)/len2;const ex=p1.x+t*dx,ey=p1.y+t*dy;return {x,y,t,d:Math.hypot(x-ex,y-ey),score:Math.hypot(x-ideal.x,y-ideal.y)}})
      .filter(p=>!occupied.has(key(p))&&!pawns.some(q=>same(q,p))&&p.t>0.035&&p.t<0.965&&p.d>0.7&&p.d<3.1)
      .sort((a,b)=>a.score-b.score)
    const best=candidates[0]
    if(best){const pawn={x:best.x,y:best.y};pawns.push(pawn);occupied.add(key(pawn))}
  }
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
  return {variant:players,size,cells,pieces,seats:Array.from({length:players},(_,i)=>i as Seat),turn:0,eliminated:[],ply:0,lastMove:null,winner:null,drawn:false,drawReason:null,drawOffer:null,drawVotes:[],drawnSeats:[]}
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
        const attacks=p.seat===0?[[1,0],[-1,1]]:p.seat===1?[[-1,0],[0,1]]:[[0,1],[1,-1]]
        return attacks.some(([dx,dy])=>same({x:p.x+dx,y:p.y+dy},target))
      }
      const f=forwardFor(state.variant,p.seat,state.size),side={x:-f.y,y:f.x}
      return [-1,1].some(sign=>same({x:p.x+f.x+side.x*sign,y:p.y+f.y+side.y*sign},target))
    }
    return pseudoMoves(state,p).some(c=>same(c,target))
  })
}
export function getCheckingPieces(state:MultiState,seat:Seat):MultiPiece[] {
  const king=state.pieces.find(p=>p.seat===seat&&p.kind==='king')
  if(!king)return []
  return state.pieces.filter(p=>p.seat!==seat&&!state.eliminated.includes(p.seat)&&attacked(state,king,p.seat)&&pseudoMoves(state,p).some(square=>same(square,king)))
}
export function isKingInCheck(state:MultiState,seat:Seat):boolean {
  const king=state.pieces.find(p=>p.seat===seat&&p.kind==='king')
  return !!king&&state.pieces.some(p=>p.seat!==seat&&!state.eliminated.includes(p.seat)&&attacked(state,king,p.seat))
}
function attackedByAny(state:MultiState,target:Cell,seat:Seat):boolean {
  return state.seats.some(rival=>rival!==seat&&!state.eliminated.includes(rival)&&attacked(state,target,rival))
}
function castleMoves(state:MultiState,king:MultiPiece):Cell[] {
  if(king.kind!=='king'||king.hasMoved||attackedByAny(state,king,king.seat))return []
  const vectors=state.variant===3?hexDirs:dirs
  const result:Cell[]=[]
  for(const [dx,dy] of vectors){
    let distance=1,rook:MultiPiece|undefined
    while(distance<state.size){
      const cell={x:king.x+dx*distance,y:king.y+dy*distance}
      if(!state.cells.includes(key(cell)))break
      const occupant=state.pieces.find(p=>same(p,cell))
      if(occupant){if(occupant.seat===king.seat&&occupant.kind==='rook'&&!occupant.hasMoved)rook=occupant;break}
      distance++
    }
    if(!rook||distance<3)continue
    const destination={x:king.x+dx*2,y:king.y+dy*2}
    const rookDestination={x:king.x+dx,y:king.y+dy}
    if(!state.cells.includes(key(destination))||!state.cells.includes(key(rookDestination)))continue
    let clear=true
    for(let step=1;step<distance;step++){
      const cell={x:king.x+dx*step,y:king.y+dy*step}
      if(!state.cells.includes(key(cell))||state.pieces.some(p=>same(p,cell))){clear=false;break}
      if(step<=2&&attackedByAny(state,cell,king.seat)){clear=false;break}
    }
    if(clear&&!attackedByAny(state,destination,king.seat))result.push(destination)
  }
  return result
}
export function isPromotionMove(state:MultiState,seat:Seat,from:Cell,to:Cell):boolean {
  const pawn=state.pieces.find(p=>p.seat===seat&&p.kind==='pawn'&&same(p,from))
  if(!pawn)return false
  if(state.variant===3){
    if(seat===0)return to.x+to.y>=state.size-1
    if(seat===1)return to.x<=0
    return to.x+to.y>=state.size-1
  }
  if(state.variant===4){
    if(seat===0)return to.y>=state.size-1
    if(seat===1)return to.x<=0
    if(seat===2)return to.y<=0
    return to.x>=state.size-1
  }
  const forward=forwardFor(state.variant,seat,state.size)
  const projections=state.cells.map(value=>{const [x,y]=value.split(',').map(Number);return (x-(state.size-1)/2)*forward.x+(y-(state.size-1)/2)*forward.y})
  const farthest=Math.max(...projections)
  const progress=(to.x-(state.size-1)/2)*forward.x+(to.y-(state.size-1)/2)*forward.y
  return progress>=farthest-1.01
}
export function offerMultiDraw(state:MultiState,seat:Seat,automaticSeats:Seat[]=[]):MultiState {
  if(state.winner!==null||state.drawn||state.eliminated.includes(seat))return state
  const votes=Array.from(new Set([seat,...automaticSeats]))
  const active=state.seats.filter(s=>!state.eliminated.includes(s))
  const accepted=active.every(s=>votes.includes(s))
  return {...state,drawOffer:seat,drawVotes:votes,drawn:accepted,drawReason:accepted?'Tablas acordadas':null}
}
export function rejectMultiDraw(state:MultiState,seat:Seat):MultiState {
  if(state.drawOffer===null||state.winner!==null||state.drawn||state.eliminated.includes(seat))return state
  if(seat===state.drawOffer)return {...state,drawOffer:null,drawVotes:[]}
  return {...state,drawOffer:null,drawVotes:[]}
}
export function acceptMultiDraw(state:MultiState,seat:Seat):MultiState {
  if(state.drawOffer===null||state.winner!==null||state.drawn||state.eliminated.includes(seat))return state
  const votes=Array.from(new Set([...(state.drawVotes??[]),seat]))
  const active=state.seats.filter(s=>!state.eliminated.includes(s))
  const accepted=active.every(s=>votes.includes(s))
  return {...state,drawVotes:votes,drawn:accepted,drawReason:accepted?'Tablas acordadas':null}
}
export function getLegalMoves(state:MultiState,seat:Seat):MultiMove[] {
  if(state.winner!==null||state.drawn||state.eliminated.includes(seat))return []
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
  const castleDx=move.to.x-move.from.x,castleDy=move.to.y-move.from.y
  if(moving.kind==='king'&&Math.max(Math.abs(castleDx),Math.abs(castleDy))===2){
    const dx=Math.sign(castleDx),dy=Math.sign(castleDy)
    const rook=state.pieces.filter(p=>p.seat===seat&&p.kind==='rook').map(p=>({piece:p,distance:(p.x-move.from.x)*dx+(p.y-move.from.y)*dy,cross:(p.x-move.from.x)*dy-(p.y-move.from.y)*dx})).filter(item=>item.distance>2&&item.cross===0).sort((a,b)=>a.distance-b.distance)[0]?.piece
    if(rook){const rookTo={x:move.from.x+dx,y:move.from.y+dy};pieces=[...pieces.filter(p=>!same(p,rook)),{...rook,...rookTo,hasMoved:true}]}
  }
  let promoted:PieceKind=moving.kind
  if(moving.kind==='pawn'&&isPromotionMove(state,seat,move.from,move.to)){
    if(!move.promotion)throw new Error('Elegí en qué pieza querés transformar el peón.')
    if(!(['queen','rook','bishop','knight'] as string[]).includes(move.promotion))throw new Error('La pieza de promoción no es válida.')
    promoted=move.promotion
  }else if(moving.kind==='pawn'&&move.promotion)throw new Error('La promoción no corresponde a este movimiento.')
  pieces=[...pieces,{...move.to,seat,kind:promoted,hasMoved:true}]
  const active=state.seats.filter(s=>!eliminated.includes(s))
  const winner=active.length===1?active[0]:null
  let turn=seat
  if(!winner){const start=state.seats.indexOf(seat);for(let i=1;i<=state.seats.length;i++){const candidate=state.seats[(start+i)%state.seats.length];if(!eliminated.includes(candidate)){turn=candidate;break}}}
  const pieceValue:Record<PieceKind,number>={king:100,queen:9,rook:5,bishop:3,knight:3,pawn:1}
  const brilliant=!!(moving.kind==='pawn'&&promoted!=='pawn' || captured&&pieceValue[captured.kind]>=5&&pieceValue[moving.kind]<=3)
  let next:MultiState={...state,pieces,seats:state.seats,turn,eliminated,ply:state.ply+1,lastMove:move,lastMoveQuality:brilliant?'brilliant':null,winner,drawOffer:null,drawVotes:[]}
  if(!winner){
    let currentTurn=turn
    let eliminatedNow=[...eliminated]
    let piecesNow=[...pieces]
    let drawnSeats=[...(state.drawnSeats??[])]
    for(let attempt=0;attempt<state.seats.length;attempt++){
      const candidateState:MultiState={...next,pieces:piecesNow,eliminated:eliminatedNow,turn:currentTurn}
      if(getLegalMoves(candidateState,currentTurn).length>0)break
      const checked=isKingInCheck(candidateState,currentTurn)
      eliminatedNow=[...eliminatedNow,currentTurn]
      if(!checked)drawnSeats=[...drawnSeats,currentTurn]
      piecesNow=piecesNow.filter(p=>p.seat!==currentTurn)
      const remaining=state.seats.filter(s=>!eliminatedNow.includes(s))
      if(remaining.length<=1){
        next={...next,pieces:piecesNow,eliminated:eliminatedNow,drawnSeats,winner:remaining[0]??null,drawn:remaining.length===0,drawReason:remaining.length===0?'Sin jugadores activos':null,turn:remaining[0]??currentTurn}
        break
      }
      const start=state.seats.indexOf(currentTurn)
      const following=Array.from({length:state.seats.length},(_,i)=>state.seats[(start+i+1)%state.seats.length]).find(s=>!eliminatedNow.includes(s))
      if(following===undefined){next={...next,pieces:piecesNow,eliminated:eliminatedNow,drawnSeats,drawn:true,drawReason:'Sin movimientos legales',winner:null,turn:currentTurn};break}
      currentTurn=following
      next={...next,pieces:piecesNow,eliminated:eliminatedNow,drawnSeats,turn:currentTurn}
    }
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
    const promotion=isPromotionMove(state,seat,move.from,move.to)?'queen':undefined
    const chosenMove:MultiMove=promotion?{...move,promotion}:move
    const eliminated=captured?.kind==='king'?[...state.eliminated,captured.seat]:state.eliminated
    const nextPieces=state.pieces.filter(p=>!same(p,move.from)&&!same(p,move.to)&&!eliminated.includes(p.seat)).concat({...moving,...move.to,kind:promotion??moving.kind,hasMoved:true})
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
    if(score>bestScore){bestScore=score;best=chosenMove}
  }
  return best
}

// Rufus uses a separate two-ply adversarial search. It deliberately does not
// share or modify Moisés' single-player Stockfish engine or multiplayer policy.
export function chooseRufusMove(state:MultiState,seat:Seat):MultiMove|null {
  const legal=getLegalMoves(state,seat)
  if(!legal.length)return null
  const material=(position:MultiState)=>{
    let score=0
    for(const p of position.pieces){
      const value=p.kind==='king'?50000:VALUE[p.kind]
      score+=p.seat===seat?value:-value*0.92
    }
    if(position.winner!==null)score+=position.winner===seat?100000:-100000
    return score
  }
  const ordered=legal.map(move=>{
    const victim=state.pieces.find(p=>same(p,move.to))
    return {move,priority:(victim?VALUE[victim.kind]+(victim.kind==='king'?50000:0):0)+(isPromotionMove(state,seat,move.from,move.to)?900:0)}
  }).sort((a,b)=>b.priority-a.priority).slice(0,12)
  let best:MultiMove|null=null,bestScore=-Infinity
  for(const candidate of ordered){
    const move=isPromotionMove(state,seat,candidate.move.from,candidate.move.to)?{...candidate.move,promotion:'queen' as const}:candidate.move
    let after:MultiState
    try{after=applyMultiMove({...state,turn:seat},seat,move)}catch{continue}
    let worst=material(after)
    if(after.winner===seat){best=move;break}
    for(const rival of state.seats){
      if(rival===seat||after.eliminated.includes(rival))continue
      const replies=getLegalMoves({...after,turn:rival},rival).sort((a,b)=>{const av=after.pieces.find(p=>same(p,a.to));const bv=after.pieces.find(p=>same(p,b.to));return (bv?VALUE[bv.kind]:0)-(av?VALUE[av.kind]:0)}).slice(0,8)
      let rivalBest=material(after)
      for(const reply of replies){
        try{
          const response=applyMultiMove({...after,turn:rival},rival,reply)
          rivalBest=Math.min(rivalBest,material(response))
          if(rivalBest<=-50000)break
        }catch{}
      }
      worst=Math.min(worst,rivalBest)
    }
    const moving=state.pieces.find(p=>same(p,candidate.move.from))
    if(moving){
      const center=(state.size-1)/2
      worst+=(Math.hypot(candidate.move.from.x-center,candidate.move.from.y-center)-Math.hypot(candidate.move.to.x-center,candidate.move.to.y-center))*1.8
    }
    if(worst>bestScore){bestScore=worst;best=move}
  }
  return best??(isPromotionMove(state,seat,ordered[0].move.from,ordered[0].move.to)?{...ordered[0].move,promotion:'queen'}:ordered[0].move)
}
