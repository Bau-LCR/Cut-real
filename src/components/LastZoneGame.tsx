import { useEffect, useRef, useState } from 'react'

type Character={id:string;name:string;accent:string;body:string}
const CHARACTERS:Character[]=[
 {id:'scout',name:'NOVA',accent:'#8ce5d0',body:'#315f65'},
 {id:'ember',name:'EMBER',accent:'#ffbd78',body:'#87503c'},
 {id:'echo',name:'ECHO',accent:'#b6a5ff',body:'#4c4779'},
]
type Hud={health:number;shield:number;ammo:number;reserve:number;weapon:string;bots:number;materials:number;message:string}
const initialHud:Hud={health:100,shield:100,ammo:30,reserve:150,weapon:'RIFLE',bots:8,materials:300,message:'Preparado. ¡Entrá en la zona!'}

export function LastZoneGame({onExit}:{onExit:()=>void}){
 const host=useRef<HTMLDivElement>(null)
 const pausedRef=useRef(false)
 const [character,setCharacter]=useState(CHARACTERS[0])
 const [started,setStarted]=useState(false)
 const [hud,setHud]=useState(initialHud)
 const [paused,setPaused]=useState(false)
 const [ended,setEnded]=useState<'win'|'loss'|null>(null)
 const [fullscreen,setFullscreen]=useState(false)
 const [help,setHelp]=useState(false)

 useEffect(()=>{
  if(!started||!host.current)return
  let disposed=false,frame=0
  let renderer:any,scene:any,camera:any,player:any,THREE:any
  const keys=new Set<string>(),bots:any[]=[],walls:any[]=[],pickups:any[]=[],bullets:any[]=[]
  let health=100,shield=100,ammo=30,reserve=150,materials=300,weapon='RIFLE',lastShot=0,lastBotShot=0,playerSpeed=0,jumpV=0,grounded=true,crouch=false,slide=0,alive=true
  let pointerLocked=false,mouseX=0,mouseY=0,yaw=0,pitch=.12,elapsed=0,raf=0
  const hostEl=host.current
  const update=(message='')=>{if(disposed)return;setHud({health,shield,ammo,reserve,weapon,bots:bots.filter(b=>b.hp>0).length,materials,message})}
  const end=(result:'win'|'loss')=>{if(!alive)return;alive=false;setEnded(result);document.exitPointerLock?.();update(result==='win'?'¡Sos la última persona en pie!':'Te eliminaron. Probá otra vez.')}
  const cleanup=()=>{cancelAnimationFrame(raf);window.removeEventListener('keydown',keyDown);window.removeEventListener('keyup',keyUp);window.removeEventListener('mousemove',mouseMove);window.removeEventListener('mousedown',mouseDown);window.removeEventListener('resize',resize);document.removeEventListener('pointerlockchange',lockChange);document.removeEventListener('fullscreenchange',fullChange);if(renderer){renderer.dispose();renderer.domElement.remove()}document.exitPointerLock?.()}
  const keyDown=(e:KeyboardEvent)=>{keys.add(e.code);if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();if(e.code==='Escape'){pausedRef.current=!pausedRef.current;setPaused(pausedRef.current);document.exitPointerLock?.()}if(e.code==='KeyF'){if(document.fullscreenElement)document.exitFullscreen?.();else hostEl?.requestFullscreen?.()}if(e.code==='KeyR'&&ammo<30&&reserve>0){const n=Math.min(30-ammo,reserve);ammo+=n;reserve-=n;update('Recargando…')}if(e.code==='KeyQ'&&materials>=10)buildWall();if(e.code==='KeyC')crouch=true;if(e.code==='Digit1')weapon='RIFLE';if(e.code==='Digit2')weapon='ESCOPETA'}
  const keyUp=(e:KeyboardEvent)=>{keys.delete(e.code);if(e.code==='KeyC')crouch=false}
  const mouseMove=(e:MouseEvent)=>{if(!pointerLocked||paused||!alive)return;yaw-=e.movementX*.0022;pitch=Math.max(-.18,Math.min(.55,pitch+e.movementY*.0018))}
  const lockChange=()=>{pointerLocked=document.pointerLockElement===renderer?.domElement}
  const mouseDown=(e:MouseEvent)=>{if(e.button!==0||!alive||paused||!pointerLocked)return;shoot()}
  const resize=()=>{if(!renderer||!camera||!hostEl)return;const w=hostEl.clientWidth,h=hostEl.clientHeight;camera.aspect=w/Math.max(1,h);camera.updateProjectionMatrix();renderer.setSize(w,h,false)}
  const fullChange=()=>setFullscreen(!!document.fullscreenElement)
  function buildWall(){if(!THREE||!player||materials<10)return;const forward=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));const pos=player.position.clone().add(forward.multiplyScalar(3));const wall=new THREE.Mesh(new THREE.BoxGeometry(4,3,.28),new THREE.MeshStandardMaterial({color:0x8aa8a1,roughness:.6,metalness:.12,transparent:true,opacity:.88}));wall.position.set(pos.x,1.5,pos.z);wall.castShadow=true;wall.receiveShadow=true;scene.add(wall);walls.push({mesh:wall,hp:220});materials-=10;update('¡Construcción colocada!')}
  function shoot(){const now=performance.now();const delay=weapon==='ESCOPETA'?680:145;if(now-lastShot<delay)return;lastShot=now;if(ammo<=0){update('Sin munición. Recargá con R.');return}ammo--;const origin=camera.position.clone();const dir=new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion).normalize();const ray=new THREE.Raycaster(origin,dir,0,95);const targets=bots.filter(b=>b.hp>0).map(b=>b.hit);const hits=ray.intersectObjects(targets,false);if(hits.length){const bot=bots.find(b=>b.hit===hits[0].object);if(bot){bot.hp-=weapon==='ESCOPETA'?78:34;if(bot.hp<=0){bot.root.visible=false;materials=Math.min(500,materials+20);if(Math.random()>.55)spawnPickup(bot.root.position.clone(), 'shield')}update('Impacto confirmado.')}}const spark=new THREE.Mesh(new THREE.SphereGeometry(.07,8,8),new THREE.MeshBasicMaterial({color:0xffd38b}));spark.position.copy(origin.add(dir.multiplyScalar(2.1)));scene.add(spark);bullets.push({mesh:spark,life:.09});update()}
  function spawnPickup(pos:any,type:string){const color=type==='health'?0x50d58a:type==='ammo'?0xf0b84f:0x4e9cff;const mesh=new THREE.Mesh(new THREE.OctahedronGeometry(.48),new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.28,roughness:.3,metalness:.2}));mesh.position.copy(pos);mesh.position.y=.8;scene.add(mesh);pickups.push({mesh,type})}
  function makeBot(x:number,z:number,index:number){const root=new THREE.Group();root.position.set(x,0,z);const suit=new THREE.Mesh(new THREE.CapsuleGeometry(.48,.85,4,8),new THREE.MeshStandardMaterial({color:[0xb85b4d,0x597fb9,0x8c70b7,0x9a9c5b][index%4],roughness:.82}));suit.position.y=1.05;suit.castShadow=true;root.add(suit);const head=new THREE.Mesh(new THREE.SphereGeometry(.31,12,10),new THREE.MeshStandardMaterial({color:0xd6b89d}));head.position.y=1.88;head.castShadow=true;root.add(head);const hit=new THREE.Mesh(new THREE.SphereGeometry(.76,8,8),new THREE.MeshBasicMaterial({visible:false}));hit.position.y=1.2;root.add(hit);scene.add(root);bots.push({root,hit,hp:100,speed:1.1+Math.random()*.45,fire:Math.random()*2})}
  const init=async()=>{try{
   // @ts-ignore - Three.js se carga como módulo ESM externo para no sumar peso al paquete principal.
   THREE=await import(/* @vite-ignore */ 'https://esm.sh/three@0.170.0')
   if(disposed)return
   scene=new THREE.Scene();scene.background=new THREE.Color(0x9bb8c6);scene.fog=new THREE.Fog(0x9bb8c6,42,125)
   camera=new THREE.PerspectiveCamera(70,1,.1,220)
   renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.7));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;hostEl.appendChild(renderer.domElement);resize()
   scene.add(new THREE.HemisphereLight(0xe6f4ff,0x56634f,2.0));const sun=new THREE.DirectionalLight(0xffe2b8,3.1);sun.position.set(-24,38,18);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-55;sun.shadow.camera.right=55;sun.shadow.camera.top=55;sun.shadow.camera.bottom=-55;scene.add(sun)
   const ground=new THREE.Mesh(new THREE.PlaneGeometry(180,180),new THREE.MeshStandardMaterial({color:0x718c65,roughness:1}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground)
   const grid=new THREE.GridHelper(180,45,0x738c77,0x829681);grid.position.y=.015;scene.add(grid)
   const mat=(color:number)=>new THREE.MeshStandardMaterial({color,roughness:.85})
   for(let i=0;i<48;i++){const a=i*2.399,rad=13+Math.sqrt(i)*6,x=Math.cos(a)*rad,z=Math.sin(a)*rad;const h=2+Math.random()*7;const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.25,.42,h*.36,7),mat(0x73543b));trunk.position.set(x,h*.18,z);trunk.castShadow=true;scene.add(trunk);const crown=new THREE.Mesh(new THREE.IcosahedronGeometry(1.2+Math.random()*1.4,1),mat([0x527b55,0x638a58,0x79935e][i%3]));crown.position.set(x,h*.55+1,z);crown.scale.y=1.05;crown.castShadow=true;scene.add(crown)}
   for(let i=0;i<15;i++){const x=(Math.random()-.5)*85,z=(Math.random()-.5)*85;if(Math.hypot(x,z)<12)continue;const box=new THREE.Mesh(new THREE.BoxGeometry(2+Math.random()*2,1.5+Math.random()*2,2+Math.random()*2),mat(0x8a8d88));box.position.set(x,.8,z);box.castShadow=true;box.receiveShadow=true;scene.add(box)}
   player=new THREE.Group();player.position.set(0,0,0);const body=new THREE.Mesh(new THREE.CapsuleGeometry(.42,.85,5,10),mat(Number(character.body.replace('#','0x'))));body.position.y=1.05;body.castShadow=true;player.add(body);const head=new THREE.Mesh(new THREE.SphereGeometry(.29,16,12),mat(0xe2c2a6));head.position.y=1.9;head.castShadow=true;player.add(head);const backpack=new THREE.Mesh(new THREE.BoxGeometry(.5,.62,.24),mat(0x27333b));backpack.position.set(0,1.12,.42);player.add(backpack);const gun=new THREE.Mesh(new THREE.BoxGeometry(.16,.15,.8),mat(0x222b31));gun.position.set(.48,1.35,-.35);player.add(gun);scene.add(player)
   for(let i=0;i<8;i++){const a=i*Math.PI/4+Math.random()*.2,r=30+Math.random()*27;makeBot(Math.cos(a)*r,Math.sin(a)*r,i)}
   for(let i=0;i<12;i++){const a=Math.random()*Math.PI*2,r=7+Math.random()*54;spawnPickup(new THREE.Vector3(Math.cos(a)*r,0,Math.sin(a)*r),Math.random()>.66?'health':Math.random()>.5?'shield':'ammo')}
   update('¡Sobreviví y sé la última persona en pie!')
   const clock=new THREE.Clock()
   const tick=()=>{if(disposed)return;raf=requestAnimationFrame(tick);const dt=Math.min(clock.getDelta(),.04);elapsed+=dt
    if(!pausedRef.current&&alive){const forward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw)),right=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));const move=new THREE.Vector3();if(keys.has('KeyW'))move.add(forward);if(keys.has('KeyS'))move.sub(forward);if(keys.has('KeyD'))move.add(right);if(keys.has('KeyA'))move.sub(right);if(move.lengthSq()>0)move.normalize();const sprint=keys.has('ShiftLeft')||keys.has('ShiftRight');const sliding=keys.has('KeyC')&&sprint;const speed=sliding?10:sprint?8:5;playerSpeed+=(speed-playerSpeed)*Math.min(1,dt*8);player.position.addScaledVector(move,playerSpeed*dt);player.position.x=Math.max(-82,Math.min(82,player.position.x));player.position.z=Math.max(-82,Math.min(82,player.position.z));if(move.lengthSq()>.01)player.rotation.y=Math.atan2(move.x,move.z)
     if(keys.has('Space')&&grounded){jumpV=8;grounded=false}jumpV-=19*dt;player.position.y=Math.max(0,player.position.y+jumpV*dt);if(player.position.y===0){grounded=true;jumpV=0}player.children[0].scale.y=(crouch||sliding)?0.72:1
     const camTarget=player.position.clone().add(new THREE.Vector3(Math.sin(yaw)*8,3.6+pitch*5,Math.cos(yaw)*8));camera.position.lerp(camTarget,Math.min(1,dt*7));const look=player.position.clone().add(new THREE.Vector3(0,1.45,0));camera.lookAt(look)
     for(const bot of bots){if(bot.hp<=0)continue;const delta=player.position.clone().sub(bot.root.position);const distance=delta.length();if(distance>2.8){delta.normalize();bot.root.position.addScaledVector(delta,bot.speed*dt);bot.root.rotation.y=Math.atan2(delta.x,delta.z)}bot.fire-=dt;if(distance<27&&bot.fire<=0){bot.fire=1.25+Math.random()*1.5;const damage=5+Math.random()*5;if(shield>0){const absorbed=Math.min(shield,damage);shield-=absorbed;health-=damage-absorbed}else health-=damage;if(health<=0){health=0;end('loss')}update()}}
     for(const p of pickups){if(!p.mesh.visible)continue;p.mesh.rotation.y+=dt*1.5;p.mesh.position.y=.8+Math.sin(elapsed*2+p.mesh.position.x)*.16;if(p.mesh.position.distanceTo(player.position)<1.7){p.mesh.visible=false;if(p.type==='health')health=Math.min(100,health+35);else if(p.type==='ammo')reserve=Math.min(300,reserve+36);else shield=Math.min(100,shield+30);update(p.type==='health'?'Botiquín: +35 vida':p.type==='ammo'?'Munición recogida: +36':'Escudo: +30')}}
     if(bots.every(b=>b.hp<=0))end('win')
    }
    for(const b of bullets){b.life-=dt;if(b.life<=0){scene.remove(b.mesh);bullets.splice(bullets.indexOf(b),1)}}
    renderer.render(scene,camera)
   };tick()
   renderer.domElement.addEventListener('click',()=>{if(!paused&&!ended)renderer.domElement.requestPointerLock?.()})
   window.addEventListener('keydown',keyDown);window.addEventListener('keyup',keyUp);window.addEventListener('mousemove',mouseMove);window.addEventListener('mousedown',mouseDown);window.addEventListener('resize',resize);document.addEventListener('pointerlockchange',lockChange);document.addEventListener('fullscreenchange',fullChange)
  }catch(err){console.error('[Última Zona] No se pudo iniciar el motor 3D',err);update('No se pudo cargar el motor 3D. Revisá tu conexión y recargá.')}};void init()
  return()=>{disposed=true;cleanup()}
 },[started,character])
 const begin=()=>{setHud(initialHud);setEnded(null);pausedRef.current=false;setPaused(false);setStarted(true)}
 const toggleFullscreen=()=>{if(document.fullscreenElement)document.exitFullscreen?.();else host.current?.requestFullscreen?.()}
 return <div className="lastzone-shell">
  {!started?<div className="lastzone-lobby"><div className="lastzone-brand">CUT-REAL ORIGINAL · SUPERVIVENCIA</div><h1>ÚLTIMA ZONA</h1><p>Una isla. Ocho rivales. Solo queda una persona en pie.</p><div className="lastzone-character-row">{CHARACTERS.map(c=><button key={c.id} className={character.id===c.id?'selected':''} onClick={()=>setCharacter(c)}><span className="lastzone-avatar" style={{background:c.body,borderColor:c.accent}}><i style={{background:c.accent}}/></span><b>{c.name}</b></button>)}</div><button className="lastzone-start" onClick={begin}>ENTRAR A LA ISLA <span>→</span></button><button className="lastzone-back" onClick={onExit}>Volver a la zona de juegos</button><small>Personajes y escenario originales de Cut-real. No utiliza recursos de Fortnite.</small></div>:<><div className="lastzone-stage" ref={host}><div className="lastzone-top-hud"><span className="lastzone-logo">ÚLTIMA ZONA</span><span>RIVALES <b>{hud.bots}</b></span><button onClick={toggleFullscreen}>{fullscreen?'Salir de pantalla completa':'Pantalla completa'}</button><button onClick={()=>setHelp(v=>!v)}>?</button></div><div className="lastzone-crosshair">+</div><div className="lastzone-bottom-hud"><div className="lastzone-vitals"><span>♥ {Math.ceil(hud.health)} VIDA</span><div><i style={{width:`${hud.health}%`}}/></div><span>⬡ {Math.ceil(hud.shield)} ESCUDO</span><div><i className="shield" style={{width:`${hud.shield}%`}}/></div></div><div className="lastzone-weapon"><b>{hud.weapon}</b><strong>{hud.ammo}<small> / {hud.reserve}</small></strong><span>1 RIFLE · 2 ESCOPETA</span></div><div className="lastzone-material">▧ {hud.materials}</div></div>{hud.message&&<div className="lastzone-message">{hud.message}</div>}{help&&<div className="lastzone-help"><b>CONTROLES</b><p>WASD moverse · Mouse apuntar · Clic disparar</p><p>Espacio saltar · Shift correr/deslizar · C agacharse</p><p>R recargar · Q construir pared · 1/2 cambiar arma · F pantalla completa</p><button onClick={()=>setHelp(false)}>Entendido</button></div>}{(ended||paused)&&<div className="lastzone-overlay"><h2>{ended==='win'?'¡VICTORIA CAMPAL!':ended==='loss'?'TE ELIMINARON':'PAUSA'}</h2><p>{ended==='win'?'Dominaste la isla. ¡Excelente partida!':ended==='loss'?'La próxima partida puede ser tuya.':'La partida está pausada.'}</p><button onClick={()=>{setStarted(false);setEnded(null);setPaused(false)}}>{ended?'Volver al lobby':'Continuar al lobby'}</button><button onClick={onExit}>Volver a los juegos</button></div>}</div><div className="lastzone-mobile-controls">WASD · Espacio · Shift · C · Q · R · Mouse</div></>}
 </div>
}
