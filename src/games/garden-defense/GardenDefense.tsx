import { useEffect, useMemo, useRef, useState } from 'react'
import './GardenDefense.css'

type PlantId = string
type PlantDef = { id: PlantId; name: string; emoji: string; cost: number; hp: number; rate: number; damage: number; role: string; unlock: number; action:'sun'|'shoot'|'block'|'instant'|'support'|'trap' }
type Plant = { id:number; type:PlantId; row:number; col:number; hp:number; timer:number }
type Zombie = { id:number; kind:number; row:number; x:number; hp:number; max:number; speed:number; bite:number; attack:number; slow:number }
type Shot = { id:number; row:number; x:number; damage:number; slow:number; color:string }
type Sun = { id:number; x:number; y:number; life:number; value?:number }
type State = { plants:Plant[]; zombies:Zombie[]; shots:Shot[]; suns:Sun[]; sun:number; elapsed:number; spawned:number; kills:number; mowers:boolean[]; status:'ready'|'playing'|'won'|'lost'; message:string }
const PLANTS:PlantDef[] = [
 {id:'peashooter',name:'Lanzaguisantes',emoji:'🌱',cost:100,hp:300,rate:1700,damage:20,role:'Dispara guisantes',unlock:1,action:'shoot'},
 {id:'sunflower',name:'Girasol',emoji:'🌻',cost:50,hp:300,rate:6000,damage:0,role:'Produce soles',unlock:1,action:'sun'},
 {id:'cherry',name:'Cereza explosiva',emoji:'🍒',cost:150,hp:1,rate:0,damage:180,role:'Explosión en área',unlock:1,action:'instant'},
 {id:'wallnut',name:'Nuez',emoji:'🥔',cost:50,hp:4000,rate:0,damage:0,role:'Gran resistencia',unlock:1,action:'block'},
 {id:'potato',name:'Mina patata',emoji:'🥔',cost:25,hp:300,rate:0,damage:180,role:'Trampa explosiva',unlock:1,action:'trap'},
 {id:'snowpea',name:'Hielaguisantes',emoji:'🫛',cost:175,hp:300,rate:1900,damage:20,role:'Dispara y ralentiza',unlock:1,action:'shoot'},
 {id:'chomper',name:'Comeplantas',emoji:'🪴',cost:150,hp:300,rate:6500,damage:140,role:'Devora al zombi cercano',unlock:1,action:'shoot'},
 {id:'repeater',name:'Repetidora',emoji:'🌿',cost:200,hp:300,rate:1700,damage:40,role:'Doble disparo',unlock:1,action:'shoot'},
 {id:'puffshroom',name:'Seta miedica',emoji:'🍄',cost:0,hp:250,rate:1900,damage:20,role:'Disparo de corto alcance',unlock:1,action:'shoot'},
 {id:'sunshroom',name:'Seta solar',emoji:'🍄',cost:25,hp:250,rate:6500,damage:0,role:'Produce soles',unlock:1,action:'sun'},
 {id:'fumeshroom',name:'Seta f fumigadora',emoji:'🍄',cost:75,hp:300,rate:2200,damage:35,role:'Nube que atraviesa defensas',unlock:1,action:'shoot'},
 {id:'gravebuster',name:'Come-tumbas',emoji:'🪴',cost:75,hp:300,rate:0,damage:0,role:'Elimina tumbas',unlock:1,action:'support'},
 {id:'hypnoshroom',name:'Seta hipnótica',emoji:'🍄',cost:75,hp:250,rate:0,damage:0,role:'Confunde al zombi',unlock:1,action:'support'},
 {id:'scaredyshroom',name:'Seta asustadiza',emoji:'🍄',cost:25,hp:250,rate:1900,damage:25,role:'Dispara desde lejos',unlock:1,action:'shoot'},
 {id:'iceshroom',name:'Hielo-seta',emoji:'❄️',cost:75,hp:250,rate:0,damage:55,role:'Congela la oleada',unlock:1,action:'instant'},
 {id:'doomshroom',name:'Bomba-seta',emoji:'💣',cost:125,hp:1,rate:0,damage:360,role:'Gran explosión',unlock:1,action:'instant'},
 {id:'lilypad',name:'Lirio acuático',emoji:'🪷',cost:25,hp:300,rate:0,damage:0,role:'Base para plantas acuáticas',unlock:1,action:'support'},
 {id:'squash',name:'Calabaza aplastante',emoji:'🎃',cost:50,hp:300,rate:0,damage:190,role:'Aplasta al enemigo cercano',unlock:1,action:'instant'},
 {id:'threepeater',name:'Tripitidora',emoji:'🌿',cost:325,hp:300,rate:1900,damage:20,role:'Dispara en tres filas',unlock:1,action:'shoot'},
 {id:'tanglekelp',name:'Alga enredadera',emoji:'🌿',cost:25,hp:300,rate:0,damage:120,role:'Atrapa zombis acuáticos',unlock:1,action:'trap'},
 {id:'jalapeno',name:'Jalapeño',emoji:'🌶️',cost:125,hp:1,rate:0,damage:260,role:'Limpia una fila',unlock:1,action:'instant'},
 {id:'spikeweed',name:'Pinchohierba',emoji:'🌵',cost:100,hp:300,rate:900,damage:18,role:'Daña al pasar',unlock:1,action:'shoot'},
 {id:'torchwood',name:'Leño ardiente',emoji:'🪵',cost:175,hp:300,rate:0,damage:0,role:'Potencia proyectiles',unlock:1,action:'support'},
 {id:'tallnut',name:'Nuez-cascarota',emoji:'🥜',cost:125,hp:8000,rate:0,damage:0,role:'Muro muy resistente',unlock:1,action:'block'},
 {id:'seashroom',name:'Seta marina',emoji:'🍄',cost:0,hp:250,rate:2100,damage:20,role:'Disparo acuático',unlock:1,action:'shoot'},
 {id:'plantern',name:'Linterna',emoji:'🏮',cost:25,hp:300,rate:0,damage:0,role:'Disipa la niebla',unlock:1,action:'support'},
 {id:'cactus',name:'Cactus',emoji:'🌵',cost:125,hp:300,rate:2000,damage:28,role:'Disparo perforante',unlock:1,action:'shoot'},
 {id:'blover',name:'Blover',emoji:'🍃',cost:100,hp:1,rate:0,damage:0,role:'Disipa globos y niebla',unlock:1,action:'instant'},
 {id:'splitpea',name:'Guisantralladora doble',emoji:'🌱',cost:125,hp:300,rate:1900,damage:22,role:'Ataca hacia ambos lados',unlock:1,action:'shoot'},
 {id:'starfruit',name:'Carambola',emoji:'⭐',cost:125,hp:300,rate:2200,damage:24,role:'Dispara en cinco direcciones',unlock:1,action:'shoot'},
 {id:'pumpkin',name:'Calabaza',emoji:'🎃',cost:125,hp:4000,rate:0,damage:0,role:'Protege otra planta',unlock:1,action:'block'},
 {id:'magnetshroom',name:'Seta imán',emoji:'🧲',cost:100,hp:300,rate:0,damage:0,role:'Retira objetos metálicos',unlock:1,action:'support'},
 {id:'cabbagepult',name:'Coltapulta',emoji:'🥬',cost:100,hp:300,rate:2100,damage:35,role:'Lanza coles',unlock:1,action:'shoot'},
 {id:'flowerpot',name:'Maceta',emoji:'🪴',cost:25,hp:300,rate:0,damage:0,role:'Base para el tejado',unlock:1,action:'support'},
 {id:'kernelpult',name:'Maíz-pulta',emoji:'🌽',cost:100,hp:300,rate:2300,damage:28,role:'Lanza maíz y mantequilla',unlock:1,action:'shoot'},
 {id:'coffeebean',name:'Grano de café',emoji:'☕',cost:75,hp:1,rate:0,damage:0,role:'Despierta setas',unlock:1,action:'support'},
 {id:'garlic',name:'Ajo',emoji:'🧄',cost:50,hp:400,rate:0,damage:0,role:'Desvía zombis a otra fila',unlock:1,action:'block'},
 {id:'umbrellaleaf',name:'Hoja paraguas',emoji:'☂️',cost:100,hp:300,rate:0,damage:0,role:'Protege de ataques aéreos',unlock:1,action:'support'},
 {id:'marigold',name:'Caléndula',emoji:'🌼',cost:50,hp:300,rate:7000,damage:0,role:'Produce monedas y soles',unlock:1,action:'sun'},
 {id:'melonpult',name:'Sandía-pulta',emoji:'🍉',cost:300,hp:300,rate:2600,damage:75,role:'Daño de área',unlock:1,action:'shoot'},
 {id:'gatlingpea',name:'Guisantralladora',emoji:'🌿',cost:250,hp:300,rate:1900,damage:80,role:'Ráfaga de cuatro guisantes',unlock:1,action:'shoot'},
 {id:'twinsunflower',name:'Girasol doble',emoji:'🌻',cost:150,hp:300,rate:6000,damage:0,role:'Produce soles dobles',unlock:1,action:'sun'},
 {id:'gloomshroom',name:'Seta de humo',emoji:'🍄',cost:150,hp:300,rate:2400,damage:55,role:'Ataque circular cercano',unlock:1,action:'shoot'},
 {id:'cattail',name:'Cola de gato',emoji:'🐱',cost:225,hp:300,rate:1800,damage:32,role:'Proyectiles teledirigidos',unlock:1,action:'shoot'},
 {id:'wintermelon',name:'Sandía invernal',emoji:'🍈',cost:200,hp:300,rate:2700,damage:75,role:'Daño de área y ralentización',unlock:1,action:'shoot'},
 {id:'goldmagnet',name:'Imán dorado',emoji:'🧲',cost:50,hp:300,rate:6500,damage:0,role:'Atrae recompensas',unlock:1,action:'sun'},
 {id:'spikerock',name:'Pinchorroca',emoji:'🪨',cost:125,hp:300,rate:900,damage:42,role:'Pinchos reforzados',unlock:1,action:'shoot'},
 {id:'cobcannon',name:'Cañón de mazorca',emoji:'🌽',cost:500,hp:300,rate:5000,damage:240,role:'Proyectil explosivo',unlock:1,action:'shoot'},
 {id:'imitater',name:'Imitadora',emoji:'🎭',cost:0,hp:250,rate:1900,damage:20,role:'Copia una planta seleccionada',unlock:1,action:'shoot'}
]
const ENEMIES = [
 {name:'Zombi común',emoji:'🧟',hp:100,speed:.012,bite:18},
 {name:'Zombi abanderado',emoji:'🚩',hp:110,speed:.015,bite:18},
 {name:'Zombi con cono',emoji:'🚧',hp:220,speed:.010,bite:18},
 {name:'Zombi saltador con pértiga',emoji:'🏃',hp:160,speed:.018,bite:22},
 {name:'Zombi con cubeta',emoji:'🪣',hp:360,speed:.008,bite:22},
 {name:'Zombi periodista',emoji:'📰',hp:190,speed:.010,bite:18},
 {name:'Zombi con puerta mosquitera',emoji:'🚪',hp:300,speed:.008,bite:20},
 {name:'Zombi futbolista',emoji:'🏈',hp:440,speed:.018,bite:28},
 {name:'Zombi bailarín',emoji:'🕺',hp:260,speed:.012,bite:20},
 {name:'Bailarín de respaldo',emoji:'💃',hp:130,speed:.014,bite:16},
 {name:'Zombi con flotador',emoji:'🛟',hp:150,speed:.011,bite:18},
 {name:'Zombi buzo',emoji:'🤿',hp:230,speed:.009,bite:20},
 {name:'Zomboni',emoji:'🚜',hp:520,speed:.009,bite:30},
 {name:'Equipo de trineo',emoji:'🛷',hp:480,speed:.016,bite:24},
 {name:'Zombi delfín',emoji:'🐬',hp:240,speed:.020,bite:22},
 {name:'Zombi caja sorpresa',emoji:'🎁',hp:190,speed:.014,bite:35},
 {name:'Zombi con globo',emoji:'🎈',hp:160,speed:.014,bite:15},
 {name:'Zombi excavador',emoji:'⛏️',hp:280,speed:.013,bite:22},
 {name:'Zombi saltador pogo',emoji:'🦘',hp:240,speed:.020,bite:22},
 {name:'Yeti zombi',emoji:'❄️',hp:500,speed:.010,bite:26},
 {name:'Zombi puenting',emoji:'🪢',hp:260,speed:.012,bite:20},
 {name:'Zombi con escalera',emoji:'🪜',hp:340,speed:.009,bite:24},
 {name:'Zombi catapulta',emoji:'🏗️',hp:420,speed:.007,bite:25},
 {name:'Gargantuar',emoji:'👹',hp:900,speed:.005,bite:45},
 {name:'Diablillo',emoji:'👺',hp:120,speed:.020,bite:18},
 {name:'Dr. Zomboss',emoji:'🧟‍♂️',hp:1800,speed:.004,bite:55}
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
 const available=PLANTS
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
  if(['cherry','potato','iceshroom','doomshroom','jalapeno','blover','squash'].includes(active)){
   const victims=old.zombies.filter(z=>(active==='jalapeno'?z.row===row:Math.abs(z.row-row)<=(active==='doomshroom'?2:1))&&z.x>col-1.2&&z.x<col+2.5)
   setGame(g=>({...g,sun:g.sun-def.cost,zombies:g.zombies.filter(z=>!victims.some(v=>v.id===z.id)),kills:g.kills+victims.length,message:'¡Habilidad especial activada!'}))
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
     if(def.action==='sun'&&p.timer>=def.rate){suns.push({id:id.current++,x:p.col+.5,y:p.row+.4,life:12000});p.timer=0}
     if(def.action==='shoot'&&p.timer>=def.rate&&zombies.some(z=>z.row===p.row&&z.x>p.col)){
      const torch=plants.some(t=>t.type==='torchwood'&&t.row===p.row&&t.col>p.col&&t.col<p.col+2)
      shots.push({id:id.current++,row:p.row,x:p.col+.7,damage:def.damage*(torch?1.7:1),slow:p.type==='snowpea'?1700:0,color:p.type==='snowpea'?'#9be8ff':torch?'#ffb15e':'#a7ee65'})
      if(['repeater','gatlingpea','splitpea','threepeater','cattail','cobcannon'].includes(p.type)){const burst=p.type==='gatlingpea'?4:p.type==='cobcannon'?1:2;for(let i=1;i<burst;i++)shots.push({id:id.current++,row:p.row,x:p.col+.7+i*.12,damage:def.damage*(torch?1.7:1),slow:p.type==='wintermelon'?1700:0,color:'#a7ee65'})}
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
     const pool=ENEMIES.slice(0,Math.min(ENEMIES.length,1+Math.floor(level*1.3))),e=pool[Math.floor(Math.random()*pool.length)]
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
   <div className="garden-hero"><span>DEFENSA BOTÁNICA</span><h2>¡Protegé el jardín!</h2><p>Elegí entre las 49 plantas clásicas, reuní soles y detené las 26 clases de zombis.</p></div>
   <div className="garden-levels"><b>CAMPAÑA · {unlocked}/20 NIVELES</b><div>{Array.from({length:20},(_,i)=>i+1).map(n=><button key={n} disabled={n>unlocked} className={level===n?'active':''} onClick={()=>setLevel(n)}>{n}</button>)}</div></div>
   <div className="garden-seed-title"><b>49 PLANTAS DISPONIBLES · ELEGÍ HASTA 6</b><span>{seeds.length}/6</span></div>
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
  {help&&<aside className="garden-help-panel"><button onClick={()=>setHelp(false)}>×</button><b>Cómo jugar</b><p>Recolectá los soles. Elegí una planta y tocá una casilla libre. Los girasoles producen soles; las plantas ofensivas disparan automáticamente. Usá la pala para retirar plantas. Los cortacéspedes protegen una vez cada fila. La campaña incorpora progresivamente las 26 clases clásicas de zombis.</p></aside>}
 </main>
}
