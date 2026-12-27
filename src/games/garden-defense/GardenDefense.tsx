import { useEffect, useMemo, useRef, useState } from 'react'
import './GardenDefense.css'

type PlantId = 'sunflower'|'peashooter'|'wallnut'|'cherry'|'snowpea'|'repeater'|'potato'|'chomper'|'torchwood'|'cactus'
type PlantDef = { id: PlantId; name: string; emoji: string; cost: number; hp: number; rate: number; damage: number; role: string; unlock: number }
type Plant = { id:number; type:PlantId; row:number; col:number; hp:number; timer:number }
type Zombie = { id:number; kind:number; row:number; x:number; hp:number; max:number; speed:number; bite:number; attack:number; slow:number }
type Shot = { id:number; row:number; x:number; damage:number; slow:number; color:string }
type Sun = { id:number; x:number; y:number; life:number; value?:number }
type State = { plants:Plant[]; zombies:Zombie[]; shots:Shot[]; suns:Sun[]; sun:number; elapsed:number; spawned:number; kills:number; mowers:boolean[]; status:'ready'|'playing'|'won'|'lost'; message:string }
const PLANTS:PlantDef[] = [
 {id:'sunflower',name:'Girasol',emoji:'🌻',cost:50,hp:100,rate:6000,damage:0,role:'Produce soles',unlock:1},
 {id:'peashooter',name:'Lanzaguisantes',emoji:'🌱',cost:100,hp:100,rate:1700,damage:20,role:'Ataque básico',unlock:1},
 {id:'wallnut',name:'Nuez',emoji:'🥔',cost:50,hp:650,rate:0,damage:0,role:'Defensa resistente',unlock:2},
 {id:'cherry',name:'Cereza explosiva',emoji:'🍒',cost:150,hp:1,rate:0,damage:190,role:'Explosión de área',unlock:3},
 {id:'snowpea',name:'Hielaguisantes',emoji:'🫛',cost:175,hp:100,rate:2100,damage:16,role:'Ralentiza zombis',unlock:4},
 {id:'repeater',name:'Doble disparo',emoji:'🌿',cost:200,hp:110,rate:1850,damage:18,role:'Dos proyectiles',unlock:6},
 {id:'potato',name:'Patatapulta',emoji:'🥔',cost:25,hp:120,rate:0,damage:160,role:'Trampa de un uso',unlock:8},
 {id:'chomper',name:'Mordedora',emoji:'🪴',cost:150,hp:180,rate:7000,damage:130,role:'Atrapa al zombi cercano',unlock:10},
 {id:'torchwood',name:'Leño ardiente',emoji:'🪵',cost:175,hp:250,rate:0,damage:0,role:'Potencia disparos',unlock:13},
 {id:'cactus',name:'Cactus',emoji:'🌵',cost:125,hp:140,rate:2300,damage:26,role:'Ataque de largo alcance',unlock:16}
]
const ENEMIES = [
 {name:'Zombi común',emoji:'🧟',hp:100,speed:.012,bite:18,armor:0},
 {name:'Zombi resistente',emoji:'🧟‍♂️',hp:190,speed:.009,bite:17,armor:0},
 {name:'Zombi con cono',emoji:'🧟',hp:270,speed:.010,bite:18,armor:80},
 {name:'Zombi veloz',emoji:'🏃‍♂️',hp:85,speed:.023,bite:15,armor:0},
 {name:'Zombi blindado',emoji:'🪣',hp:390,speed:.007,bite:23,armor:190},
 {name:'Zombi saltador',emoji:'🤸',hp:160,speed:.016,bite:19,armor:0},
 {name:'Zombi gigante',emoji:'👹',hp:680,speed:.005,bite:38,armor:120},
 {name:'Zombi nocturno',emoji:'🧛',hp:230,speed:.012,bite:22,armor:35}
]
const ROWS=5, COLS=9
const emptyState=():State=>({plants:[],zombies:[],shots:[],suns:[],sun:150,elapsed:0,spawned:0,kills:0,mowers:Array(ROWS).fill(true),status:'ready',message:'Prepará tu defensa.'})
const countFor=(n:number)=>7+n*2
const stage=(n:number)=>n<=5?'Jardín soleado':n<=10?'Atardecer':n<=15?'Niebla en el jardín':'La última defensa'
const unlockedFromStorage=()=>{try{return Math.max(1,Math.min(20,Number(localStorage.getItem('cutreal.garden.unlocked')||1)))}catch{return 1}}

export function GardenDefense({onExit}:{onExit:()=>void}) {
 const [unlocked,setUnlocked]=useState(unlockedFromStorage)
 const [level,setLevel]=useState(1)
 const [seeds,setSeeds]=useState<PlantId[]>(['sunflower','peashooter','wallnut','cherry','snowpea','repeater'])
 const [active,setActive]=useState<PlantId>('peashooter')
 const [shovel,setShovel]=useState(false)
 const [game,setGame]=useState<State>(emptyState)
 const [paused,setPaused]=useState(false)
 const [help,setHelp]=useState(false)
 const id=useRef(1)
 const current=useRef(game); current.current=game
 const available=useMemo(()=>PLANTS.filter(p=>p.unlock<=level),[level])
 const total=countFor(level)
 const start=()=>{id.current=1;setGame({...emptyState(),status:'playing',message:'¡Comienza la defensa!'});setPaused(false);setShovel(false)}
 const toggle=(key:PlantId)=>setSeeds(old=>old.includes(key)?(old.length>1?old.filter(x=>x!==key):old):old.length<6?[...old,key]:old)
 const place=(row:number,col:number)=>{
  if(game.status!=='playing'||paused)return
  const old=current.current, existing=old.plants.find(p=>p.row===row&&p.col===col)
  if(shovel){if(existing)setGame(g=>({...g,plants:g.plants.filter(p=>p.id!==existing.id),message:'Planta retirada.'}));setShovel(false);return}
  if(existing)return
  const def=PLANTS.find(p=>p.id===active)!
  if(old.sun<def.cost){setGame(g=>({...g,message:'No hay suficientes soles.'}));return}
  const pid=id.current++
  if(active==='cherry'||active==='potato'){
   const victims=old.zombies.filter(z=>Math.abs(z.row-row)<=(active==='cherry'?1:0)&&z.x>col-.3&&z.x<col+(active==='cherry'?2:1))
   setGame(g=>({...g,sun:g.sun-def.cost,zombies:g.zombies.filter(z=>!victims.some(v=>v.id===z.id)),kills:g.kills+victims.length,message:active==='cherry'?'¡BOOM!':'¡Trampa activada!'}))
   return
  }
  setGame(g=>({...g,sun:g.sun-def.cost,plants:[...g.plants,{id:pid,type:active,row,col,hp:def.hp,timer:0}],message:def.name+' plantada.'}))
 }
 const collect=(sid:number)=>setGame(g=>{const found=g.suns.find(s=>s.id===sid);return found?{...g,sun:Math.min(9990,g.sun+25),suns:g.suns.filter(s=>s.id!==sid)}:g})
 useEffect(()=>{
  if(game.status!=='playing'||paused)return
  const timer=window.setInterval(()=>{
   setGame(prev=>{
    if(prev.status!=='playing')return prev
    const dt=150,elapsed=prev.elapsed+dt
    let suns=prev.suns.map(s=>({...s,y:s.y+.006,life:s.life-dt}))
    if(Math.floor(elapsed/5200)>Math.floor(prev.elapsed/5200))suns=[...suns,{id:id.current++,x:.5+Math.random()*7.8,y:.4+Math.random()*2,value:25,life:11000}]
    const plants=prev.plants.map(p=>({...p,timer:p.timer+dt}))
    const zombies=prev.zombies.map(z=>({...z,x:z.x-(z.slow>0?z.speed*.42:z.speed)*dt,slow:Math.max(0,z.slow-dt)}))
    let shots=[...prev.shots],kills=prev.kills,spawned=prev.spawned
    for(const p of plants){
     const def=PLANTS.find(d=>d.id===p.type)!
     if(p.type==='sunflower'&&p.timer>=def.rate){suns.push({id:id.current++,x:p.col+.5,y:p.row+.4,life:12000});p.timer=0}
     if(['peashooter','snowpea','repeater','cactus'].includes(p.type)&&p.timer>=def.rate&&zombies.some(z=>z.row===p.row&&z.x>p.col)){
      const torch=plants.some(t=>t.type==='torchwood'&&t.row===p.row&&t.col>p.col&&t.col<p.col+2)
      shots.push({id:id.current++,row:p.row,x:p.col+.7,damage:def.damage*(torch?1.7:1),slow:p.type==='snowpea'?1700:0,color:p.type==='snowpea'?'#9be8ff':torch?'#ffb15e':'#a7ee65'})
      if(p.type==='repeater')shots.push({id:id.current++,row:p.row,x:p.col+.9,damage:def.damage*(torch?1.7:1),slow:0,color:'#a7ee65'})
      p.timer=0
     }
     if(p.type==='chomper'&&p.timer>=def.rate){const target=zombies.find(z=>z.row===p.row&&z.x>=p.col-.2&&z.x<=p.col+1.1);if(target){target.hp=0;p.timer=0}}
    }
    shots=shots.map(s=>({...s,x:s.x+.075}))
    for(const s of shots){const target=zombies.find(z=>z.row===s.row&&z.x>=s.x&&z.x<s.x+.5&&z.hp>0);if(target){target.hp-=s.damage;target.slow=Math.max(target.slow,s.slow);s.x=99}}
    shots=shots.filter(s=>s.x<9.6)
    const alive=zombies.filter(z=>{if(z.hp<=0){kills++;return false}return true})
    for(const z of alive){const p=plants.find(p=>p.row===z.row&&z.x<=p.col+.72&&z.x>=p.col-.25&&p.hp>0);if(p){z.attack+=dt;if(z.attack>=850){p.hp-=z.bite;z.attack=0}}}
    const keptPlants=plants.filter(p=>p.hp>0),mowers=[...prev.mowers],kept:Zombie[]=[]
    for(const z of alive){if(z.x<-.1&&mowers[z.row]){mowers[z.row]=false;kills++;continue}if(z.x<-.1)return {...prev,status:'lost',elapsed,message:'Los zombis llegaron a casa.'};kept.push(z)}
    const interval=Math.max(1150,3300-level*95)
    if(elapsed>3600+level*450&&spawned<total&&Math.floor(elapsed/interval)>Math.floor(prev.elapsed/interval)){
     const pool=ENEMIES.slice(0,Math.min(ENEMIES.length,1+Math.floor(level/2))),e=pool[Math.floor(Math.random()*pool.length)]
     kept.push({id:id.current++,kind:ENEMIES.indexOf(e),row:Math.floor(Math.random()*ROWS),x:9.15,hp:e.hp+level*7,max:e.hp+level*7,speed:e.speed*(1+level*.025),bite:e.bite,attack:0,slow:0});spawned++
    }
    if(spawned>=total&&kept.length===0)return {...prev,status:'won',elapsed,spawned,kills,message:'¡Jardín protegido!'}
    return {...prev,elapsed,spawned,kills,plants:keptPlants,zombies:kept,shots,suns:suns.filter(s=>s.life>0),mowers}
   })
  },150)
  return()=>window.clearInterval(timer)
 },[game.status,paused,level,total])
 useEffect(()=>{if(game.status==='won'){setUnlocked(old=>{const n=Math.max(old,Math.min(20,level+1));try{localStorage.setItem('cutreal.garden.unlocked',String(n))}catch{}return n})}},[game.status,level])
 const def=(key:PlantId)=>PLANTS.find(p=>p.id===key)!
 return <main className="garden-shell">
  <header className="garden-header"><button onClick={onExit} className="garden-back">← Juegos</button><div><span>CUT-REAL ARCADE · SINGLE PLAYER</span><h1>Jardín contra zombis</h1></div><button className="garden-help" onClick={()=>setHelp(v=>!v)}>?</button></header>
  {game.status==='ready'?<section className="garden-prep">
   <div className="garden-hero"><span>DEFENSA BOTÁNICA</span><h2>¡Protegé el jardín!</h2><p>Elegí tus semillas, reuní soles y detené las oleadas antes de que lleguen a casa.</p></div>
   <div className="garden-levels"><b>CAMPAÑA · {unlocked}/20 NIVELES</b><div>{Array.from({length:20},(_,i)=>i+1).map(n=><button key={n} disabled={n>unlocked} className={level===n?'active':''} onClick={()=>setLevel(n)}>{n}</button>)}</div></div>
   <div className="garden-seed-title"><b>SELECCIONÁ HASTA 6 PLANTAS</b><span>{seeds.length}/6</span></div>
   <div className="garden-seed-grid">{available.map(p=><button key={p.id} className={seeds.includes(p.id)?'chosen':''} onClick={()=>toggle(p.id)}><span>{p.emoji}</span><b>{p.name}</b><small>☀ {p.cost} · {p.role}</small></button>)}</div>
   <div className="garden-prep-foot"><span>🌤 {stage(level)} · Nivel {level}</span><button onClick={start}>COMENZAR NIVEL <b>→</b></button></div>
  </section>:<section className="garden-play">
   <div className="garden-hud"><div className="garden-sun">☀ <b>{game.sun}</b></div><div className="garden-progress"><span>NIVEL {level} · {stage(level)}</span><div><i style={{width:String(Math.min(100,game.spawned/total*100))+'%'}}/></div><small>{game.spawned}/{total} enviados · {game.kills} detenidos</small></div><button onClick={()=>setPaused(v=>!v)}>{paused?'▶ Seguir':'Ⅱ Pausa'}</button><button onClick={()=>{setGame(emptyState());setPaused(false)}}>↻ Reiniciar</button></div>
   <div className="garden-seedbar">{seeds.map(key=>{const p=def(key);return <button key={key} className={active===key&&!shovel?'active':''} onClick={()=>{setActive(key);setShovel(false)}} disabled={game.sun<p.cost}><span>{p.emoji}</span><b>{p.name}</b><small>☀ {p.cost}</small></button>})}<button className={shovel?'active shovel':'shovel'} onClick={()=>setShovel(v=>!v)}>🪏<small>Pala</small></button></div>
   <div className={'garden-board '+(level>10?'mist':'')}><div className="garden-house">🏡</div><div className="garden-lanes">
    {Array.from({length:ROWS},(_,row)=><div className="garden-lane" key={row}>{Array.from({length:COLS},(_,col)=>{const p=game.plants.find(x=>x.row===row&&x.col===col);return <button key={col} className={'garden-cell '+((row+col)%2?'alt':'')} onClick={()=>place(row,col)} aria-label={'Fila '+(row+1)+', columna '+(col+1)}>{p&&<span className={'garden-plant '+p.type} title={def(p.type).name}>{def(p.type).emoji}<i style={{width:String(Math.max(0,p.hp/def(p.type).hp*100))+'%'}}/></span>}</button>})}</div>)}
    {game.shots.map(s=><span key={s.id} className="garden-shot" style={{top:String((s.row+.5)*20)+'%',left:String(s.x/COLS*100)+'%',background:s.color}}/>)}
    {game.zombies.map(z=><span key={z.id} className="garden-zombie" style={{top:String(z.row*20+1)+'%',left:String(z.x/COLS*100)+'%'}} title={ENEMIES[z.kind].name+' · '+Math.ceil(z.hp)+' HP'}>{ENEMIES[z.kind].emoji}<i style={{width:String(Math.max(0,z.hp/z.max*100))+'%'}}/></span>)}
    {game.suns.map(s=><button key={s.id} className="garden-sun-drop" style={{left:String(s.x/COLS*100)+'%',top:String(s.y*16)+'%'}} onClick={()=>collect(s.id)}>☀</button>)}
    {game.mowers.map((ready,row)=>ready&&<span key={row} className="garden-mower" style={{top:String(row*20+5)+'%'}}>🚜</span>)}
   </div></div>
   <div className="garden-tip">{game.message} {paused?'Partida pausada.':'Elegí una semilla y tocá una casilla para plantar.'}</div>
   {paused&&<div className="garden-pause"><h2>PAUSA</h2><button onClick={()=>setPaused(false)}>CONTINUAR</button></div>}
   {(game.status==='won'||game.status==='lost')&&<div className="garden-result"><span>{game.status==='won'?'🌼':'🏡'}</span><h2>{game.status==='won'?'¡NIVEL COMPLETADO!':'¡EL JARDÍN CAYÓ!'}</h2><p>{game.status==='won'?'Detuviste '+game.kills+' zombis.':'Reorganizá tus plantas y probá otra estrategia.'}</p><button onClick={()=>setGame(emptyState())}>VOLVER A NIVELES</button>{game.status==='won'&&level<20&&<button onClick={()=>{setLevel(level+1);setGame(emptyState())}}>SIGUIENTE NIVEL →</button>}</div>}
  </section>}
  {help&&<aside className="garden-help-panel"><button onClick={()=>setHelp(false)}>×</button><b>Cómo jugar</b><p>Recolectá los soles. Elegí una planta y tocá una casilla libre. Los girasoles producen soles; las plantas ofensivas disparan automáticamente. Usá la pala para retirar plantas. Los cortacéspedes protegen una vez cada fila. Cada nivel suma enemigos y nuevas variantes.</p></aside>}
 </main>
}
