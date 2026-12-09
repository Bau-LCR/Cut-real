import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../store/auth'
import { supabase } from '../lib/supabase'

type Character={id:string;name:string;accent:string;body:string;pants:string;shirt:string;hair:string;price:number;description:string}
const CHARACTERS:Character[]=[
 {id:'scout',name:'NOVA',accent:'#8ce5d0',body:'#315f65',pants:'#675b43',shirt:'#e4e2d9',hair:'#725b45',price:0,description:'Exploradora original'},
 {id:'ember',name:'EMBER',accent:'#ffbd78',body:'#87503c',pants:'#80603a',shirt:'#eee1ce',hair:'#4b332b',price:350,description:'Chaqueta de expedición'},
 {id:'echo',name:'ECHO',accent:'#b6a5ff',body:'#4c4779',pants:'#333b58',shirt:'#e4e2ed',hair:'#342e48',price:500,description:'Viajera nocturna'},
 {id:'moss',name:'MOSS',accent:'#b8d78c',body:'#526c42',pants:'#4a5140',shirt:'#d8dfc7',hair:'#6a513a',price:650,description:'Equipo de montaña'},
 {id:'coral',name:'CORAL',accent:'#ff9d9d',body:'#a65360',pants:'#55445c',shirt:'#f2d7d4',hair:'#49333b',price:800,description:'Estilo costero'},
 {id:'glacier',name:'GLACIER',accent:'#9bd9f5',body:'#477b9c',pants:'#344b60',shirt:'#e0edf3',hair:'#8a9eaa',price:950,description:'Uniforme polar'},
]
type Hud={health:number;shield:number;ammo:number;reserve:number;weapon:string;bots:number;materials:number;message:string}
const initialHud:Hud={health:100,shield:100,ammo:30,reserve:150,weapon:'RIFLE',bots:8,materials:300,message:'Preparado. ¡Entrá en la zona!'}

export function LastZoneGame({onExit}:{onExit:()=>void}){
 const host=useRef<HTMLDivElement>(null)
 const pausedRef=useRef(false)
 const me=useAuth(s=>s.me)
 const [playerName,setPlayerName]=useState(me?.display_name?.trim()||'Jugador')
 const [nameSaving,setNameSaving]=useState(false)
 const [character,setCharacter]=useState(CHARACTERS[0])
 const [started,setStarted]=useState(false)
 const [hud,setHud]=useState(initialHud)
 const [paused,setPaused]=useState(false)
 const [ended,setEnded]=useState<'win'|'loss'|null>(null)
 const [fullscreen,setFullscreen]=useState(false)
 const [help,setHelp]=useState(false)
 const [shopOpen,setShopOpen]=useState(false)
 const [coins,setCoins]=useState(500)
 const [ownedSkins,setOwnedSkins]=useState<string[]>(['scout'])
 const [economyReady,setEconomyReady]=useState(false)
 const coinsRef=useRef(500)
 useEffect(()=>{coinsRef.current=coins},[coins])
 const [economyError,setEconomyError]=useState('')
 useEffect(()=>{
  let cancelled=false
  const load=async()=>{
   if(!me?.userId){setEconomyReady(true);return}
   const {data,error}=await supabase.from('cr_lastzone_profiles').select('coins,unlocked_items,equipped_skin').eq('user_id',me.userId).maybeSingle()
   if(cancelled)return
   if(error){setEconomyError('No se pudo cargar tu progreso guardado.');setEconomyReady(true);return}
   if(data){setCoins(data.coins);setOwnedSkins(data.unlocked_items||['scout']);const selected=CHARACTERS.find(x=>x.id===data.equipped_skin);if(selected)setCharacter(selected)}
   else {
    const {error:insertError}=await supabase.from('cr_lastzone_profiles').insert({user_id:me.userId,coins:500,unlocked_items:['scout'],equipped_skin:'scout'})
    if(insertError&&!cancelled)setEconomyError('No se pudo crear tu perfil de la tienda.')
   }
   if(!cancelled)setEconomyReady(true)
  }
  void load()
  return()=>{cancelled=true}
 },[me?.userId])
 const saveEconomy=async(nextCoins:number,nextOwned:string[],equipped:string)=>{
  if(!me?.userId)return false
  const {error}=await supabase.from('cr_lastzone_profiles').update({coins:nextCoins,unlocked_items:nextOwned,equipped_skin:equipped,updated_at:new Date().toISOString()}).eq('user_id',me.userId)
  if(error){setEconomyError('No se pudo guardar el cambio. Intentá nuevamente.');return false}
  setEconomyError('');return true
 }
 const buyOrEquip=async(item:Character)=>{
  if(!ownedSkins.includes(item.id)){
   if(coins<item.price)return
   const nextCoins=coins-item.price,nextOwned=[...ownedSkins,item.id]
   if(!await saveEconomy(nextCoins,nextOwned,item.id))return
   setCoins(nextCoins);setOwnedSkins(nextOwned);setCharacter(item)
  }else{
   if(!await saveEconomy(coins,ownedSkins,item.id))return
   setCharacter(item)
  }
 }
 const addCoins=async(amount:number)=>{
  const next=coins+amount;setCoins(next)
  if(me?.userId)await saveEconomy(next,ownedSkins,character.id)
 }

 useEffect(()=>{
  if(!started||!host.current)return
  let disposed=false,frame=0
  let renderer:any,scene:any,camera:any,player:any,THREE:any
  const keys=new Set<string>(),bots:any[]=[],walls:any[]=[],pickups:any[]=[],bullets:any[]=[],solids:any[]=[],chests:any[]=[]
  let health=100,shield=100,ammo=30,reserve=150,materials=300,weapon='RIFLE',lastShot=0,lastBotShot=0,playerSpeed=0,jumpV=0,grounded=true,crouch=false,slide=0,alive=true
  let pointerLocked=false,yaw=0,pitch=.08,elapsed=0,raf=0
  const hostEl=host.current
  const update=(message='')=>{if(disposed)return;setHud({health,shield,ammo,reserve,weapon,bots:bots.filter(b=>b.hp>0).length,materials,message})}
  const end=(result:'win'|'loss')=>{if(!alive)return;alive=false;setEnded(result);document.exitPointerLock?.();update(result==='win'?'¡Sos la última persona en pie!':'Te eliminaron. Probá otra vez.')}
  const cleanup=()=>{cancelAnimationFrame(raf);window.removeEventListener('keydown',keyDown);window.removeEventListener('keyup',keyUp);window.removeEventListener('mousemove',mouseMove);window.removeEventListener('mousedown',mouseDown);window.removeEventListener('resize',resize);document.removeEventListener('pointerlockchange',lockChange);document.removeEventListener('fullscreenchange',fullChange);if(renderer){renderer.dispose();renderer.domElement.remove()}document.exitPointerLock?.()}
  const keyDown=(e:KeyboardEvent)=>{keys.add(e.code);if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();if(e.code==='Escape'){pausedRef.current=!pausedRef.current;setPaused(pausedRef.current);document.exitPointerLock?.()}if(e.code==='KeyF'){if(document.fullscreenElement)document.exitFullscreen?.();else hostEl?.requestFullscreen?.()}if(e.code==='KeyR'&&ammo<30&&reserve>0){const n=Math.min(30-ammo,reserve);ammo+=n;reserve-=n;update('Recargando…')}if(e.code==='KeyQ'&&materials>=10)buildWall();if(e.code==='KeyC')crouch=true;if(e.code==='KeyE'){let nearest:any=null,best=3.6;for(const chest of chests){if(chest.open)continue;const d=player?.position.distanceTo(chest.group.position)??99;if(d<best){best=d;nearest=chest}}if(nearest){nearest.open=true;nearest.lid.rotation.x=-1.15;const reward=75+Math.floor(Math.random()*76);const next=coinsRef.current+reward;coinsRef.current=next;setCoins(next);if(me?.userId)void saveEconomy(next,ownedSkins,character.id);update('¡Cofre abierto! +'+reward+' monedas')}}if(e.code==='Digit1')weapon='RIFLE';if(e.code==='Digit2')weapon='ESCOPETA'}
  const keyUp=(e:KeyboardEvent)=>{keys.delete(e.code);if(e.code==='KeyC')crouch=false}
  const mouseMove=(e:MouseEvent)=>{if(!pointerLocked||pausedRef.current||!alive)return;yaw-=e.movementX*.0022;pitch=Math.max(-.28,Math.min(.42,pitch-e.movementY*.0017))}
  const lockChange=()=>{pointerLocked=document.pointerLockElement===renderer?.domElement}
  const mouseDown=(e:MouseEvent)=>{if(e.button!==0||!alive||pausedRef.current||!pointerLocked)return;shoot()}
  const resize=()=>{if(!renderer||!camera||!hostEl)return;const w=hostEl.clientWidth,h=hostEl.clientHeight;camera.aspect=w/Math.max(1,h);camera.updateProjectionMatrix();renderer.setSize(w,h,false)}
  const fullChange=()=>setFullscreen(!!document.fullscreenElement)
  function buildWall(){if(!THREE||!player||materials<10)return;const forward=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));const pos=player.position.clone().add(forward.multiplyScalar(3));const wall=new THREE.Mesh(new THREE.BoxGeometry(4,3,.28),new THREE.MeshStandardMaterial({color:0x8aa8a1,roughness:.6,metalness:.12,transparent:true,opacity:.88}));wall.position.set(pos.x,1.5,pos.z);wall.castShadow=true;wall.receiveShadow=true;scene.add(wall);walls.push({mesh:wall,hp:220});materials-=10;update('¡Construcción colocada!')}
  function shoot(){const now=performance.now();const delay=weapon==='ESCOPETA'?680:145;if(now-lastShot<delay)return;lastShot=now;if(ammo<=0){update('Sin munición. Recargá con R.');return}ammo--;const origin=camera.position.clone();const dir=new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion).normalize();const ray=new THREE.Raycaster(origin,dir,0,95);const targets=bots.filter(b=>b.hp>0).map(b=>b.hit);const hits=ray.intersectObjects(targets,false);if(hits.length){const bot=bots.find(b=>b.hit===hits[0].object);if(bot){bot.hp-=weapon==='ESCOPETA'?78:34;if(bot.hp<=0){bot.root.visible=false;materials=Math.min(500,materials+20);if(Math.random()>.55)spawnPickup(bot.root.position.clone(), 'shield')}update('Impacto confirmado.')}}const muzzle=camera.position.clone().add(dir.clone().multiplyScalar(1.1));const spark=new THREE.Mesh(new THREE.SphereGeometry(.105,8,8),new THREE.MeshBasicMaterial({color:0xffd38b}));spark.position.copy(muzzle);scene.add(spark);const trailGeo=new THREE.BufferGeometry().setFromPoints([muzzle,origin.clone().add(dir.clone().multiplyScalar(75))]);const trail=new THREE.Line(trailGeo,new THREE.LineBasicMaterial({color:0xffe2a2,transparent:true,opacity:.9}));scene.add(trail);bullets.push({mesh:spark,trail,life:.1});update()}
  function spawnPickup(pos:any,type:string){const color=type==='health'?0x50d58a:type==='ammo'?0xf0b84f:type==='coin'?0xffd34f:0x4e9cff;const geometry=type==='coin'?new THREE.CylinderGeometry(.34,.34,.075,14):new THREE.OctahedronGeometry(.48);const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:type==='coin'?.42:.28,roughness:.3,metalness:type==='coin'?.72:.2}));if(type==='coin')mesh.rotation.x=Math.PI/2;mesh.position.copy(pos);mesh.position.y=.8;scene.add(mesh);pickups.push({mesh,type})}
  const makeHumanoid=(root:any,colors:{jacket:number;pants:number;shirt:number;skin?:number;hair?:number})=>{
   const material=(color:number)=>new THREE.MeshStandardMaterial({color,roughness:.86,flatShading:true});
   const part=(geometry:any,color:number)=>{const m=new THREE.Mesh(geometry,material(color));m.castShadow=true;m.receiveShadow=true;return m};
   const rig:any={legs:[],arms:[],root};
   const torso=new THREE.Group();torso.position.y=1.12;root.add(torso);
   const coat=part(new THREE.CylinderGeometry(.29,.43,.83,7,1),colors.jacket);coat.position.y=.1;torso.add(coat);
   const shirt=part(new THREE.CylinderGeometry(.16,.2,.68,7,1),colors.shirt);shirt.position.set(0,.1,-.018);torso.add(shirt);
   const collar=part(new THREE.TorusGeometry(.17,.045,5,8),0xe1d8c8);collar.rotation.x=Math.PI/2;collar.position.y=.48;torso.add(collar);
   const belt=part(new THREE.CylinderGeometry(.405,.405,.1,8),0x544632);belt.position.y=-.34;torso.add(belt);
   const headGroup=new THREE.Group();headGroup.position.y=1.91;root.add(headGroup);
   const head=part(new THREE.SphereGeometry(.285,9,7),colors.skin??0xe2c4a4);head.scale.set(.86,1.12,.86);headGroup.add(head);
   const hair=part(new THREE.SphereGeometry(.292,8,5,0,Math.PI*2,0,Math.PI*.58),colors.hair??0x765c43);hair.scale.set(.94,.7,.95);hair.position.y=.13;headGroup.add(hair);
   const backpack=part(new THREE.BoxGeometry(.43,.58,.22),0x303a3d);backpack.position.set(0,1.12,.31);root.add(backpack);
   const limb=(x:number,arm:boolean)=>{
    const pivot=new THREE.Group();pivot.position.set(x,arm?1.48:.83,0);root.add(pivot);
    const width=arm?.15:.19,upper=arm?.46:.43,lower=arm?.45:.43,color=arm?colors.jacket:colors.pants;
    const u=part(new THREE.CylinderGeometry(width*.78,width,upper,7),color);u.position.y=-upper/2;pivot.add(u);
    const joint=part(new THREE.SphereGeometry(width*.82,7,6),arm?(colors.skin??0xe2c4a4):color);joint.position.y=-upper;pivot.add(joint);
    const elbow=new THREE.Group();elbow.position.y=-upper;pivot.add(elbow);
    const l=part(new THREE.CylinderGeometry(width*.68,width*.82,lower,7),arm?(colors.skin??0xe2c4a4):color);l.position.y=-lower/2;elbow.add(l);
    const end=part(new THREE.SphereGeometry(arm?.105:.13,7,6),arm?(colors.skin??0xe2c4a4):0x242a2d);end.position.y=-lower-.04;elbow.add(end);
    rig[arm?'arms':'legs'].push({pivot,elbow,side:x<0?-1:1})
   };
   limb(-.43,true);limb(.43,true);limb(-.2,false);limb(.2,false);
   const shoulder=part(new THREE.SphereGeometry(.19,7,6),colors.jacket);shoulder.position.set(-.43,1.45,0);root.add(shoulder);
   const shoulder2=shoulder.clone();shoulder2.position.x=.43;root.add(shoulder2);
   rig.torso=torso;rig.head=headGroup;return rig;
  };
  function animateRig(rig:any,t:number,moving:boolean,speed=1){const swing=moving?Math.sin(t*9*speed)*.5:Math.sin(t*1.5)*.02;for(const l of rig.legs){l.pivot.rotation.x=swing*l.side;l.elbow.rotation.x=Math.max(0,-swing*l.side)*.8}for(const a of rig.arms){a.pivot.rotation.x=-swing*a.side*.7-.12;a.elbow.rotation.x=-.2}rig.torso.position.y=1.12+(moving?Math.abs(Math.sin(t*18))*.025:0);rig.head.rotation.y=Math.sin(t)*.04}
  function makeBot(x:number,z:number,index:number){const root=new THREE.Group();root.position.set(x,0,z);const palettes=[{jacket:0xb85b4d,pants:0x393f48,shirt:0xd8d2c4},{jacket:0x597fb9,pants:0x333d4c,shirt:0xd7dfe6},{jacket:0x8c70b7,pants:0x494052,shirt:0xe5dce9},{jacket:0x9a9c5b,pants:0x4d4938,shirt:0xe4ddc7}];const rig=makeHumanoid(root,palettes[index%4]);const hit=new THREE.Mesh(new THREE.SphereGeometry(.72,8,8),new THREE.MeshBasicMaterial({visible:false}));hit.position.y=1.15;root.add(hit);scene.add(root);bots.push({root,rig,hit,hp:100,speed:1.1+Math.random()*.45,fire:Math.random()*1.5})}
  const init=async()=>{try{
   // @ts-ignore - Three.js se carga como módulo ESM externo para no sumar peso al paquete principal.
   THREE=await import(/* @vite-ignore */ 'https://esm.sh/three@0.170.0')
   if(disposed)return
   scene=new THREE.Scene();scene.background=new THREE.Color(0x9bb8c6);scene.fog=new THREE.Fog(0x9bb8c6,42,125)
   camera=new THREE.PerspectiveCamera(70,1,.1,220)
   renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.7));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;hostEl.appendChild(renderer.domElement);resize()
   scene.add(new THREE.HemisphereLight(0xe6f4ff,0x56634f,2.0));const sun=new THREE.DirectionalLight(0xffe2b8,3.1);sun.position.set(-24,38,18);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-55;sun.shadow.camera.right=55;sun.shadow.camera.top=55;sun.shadow.camera.bottom=-55;scene.add(sun)
   const ground=new THREE.Mesh(new THREE.PlaneGeometry(180,180),new THREE.MeshStandardMaterial({color:0x718c65,roughness:1}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground)
   const mat=(color:number)=>new THREE.MeshStandardMaterial({color,roughness:.85})
   for(let i=0;i<48;i++){const a=i*2.399,rad=13+Math.sqrt(i)*6,x=Math.cos(a)*rad,z=Math.sin(a)*rad;const h=2+Math.random()*7;const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.25,.42,h*.36,7),mat(0x73543b));trunk.position.set(x,h*.18,z);trunk.castShadow=true;trunk.userData.solidRadius=.58;scene.add(trunk);solids.push({x,z,r:.62});const crown=new THREE.Mesh(new THREE.IcosahedronGeometry(1.2+Math.random()*1.4,1),mat([0x527b55,0x638a58,0x79935e][i%3]));crown.position.set(x,h*.55+1,z);crown.scale.y=1.05;crown.castShadow=true;scene.add(crown)}
   // Pequeño asentamiento low-poly con cabañas, caminos, rocas y un estanque.
   const roadMat=new THREE.MeshStandardMaterial({color:0xb6aa8d,roughness:1});
   const road=new THREE.Mesh(new THREE.PlaneGeometry(7,112),roadMat);road.rotation.x=-Math.PI/2;road.position.set(15,.025,0);scene.add(road);
   const crossRoad=new THREE.Mesh(new THREE.PlaneGeometry(82,5),roadMat);crossRoad.rotation.x=-Math.PI/2;crossRoad.position.set(0,.03,-17);scene.add(crossRoad);
   for(let i=0;i<13;i++){const a=i*Math.PI*2/13,r=76+(i%3)*7,x=Math.cos(a)*r,z=Math.sin(a)*r;const peak=new THREE.Mesh(new THREE.ConeGeometry(8+(i%4)*2,18+(i%5)*5,6),mat(i%2?0x77877f:0x89948a));peak.position.set(x,8,z);peak.rotation.y=a*.4;peak.castShadow=true;scene.add(peak)}
   for(let i=0;i<18;i++){const a=i*2.4,r=35+(i%4)*8,x=Math.cos(a)*r,z=Math.sin(a)*r;const hill=new THREE.Mesh(new THREE.IcosahedronGeometry(5+(i%3)*2,1),mat(i%2?0x718b68:0x82966f));hill.position.set(x,-1.2,z);hill.scale.y=.42;hill.castShadow=true;hill.receiveShadow=true;scene.add(hill)}

   const cabin=(x:number,z:number,paint:number)=>{const base=new THREE.Group();base.position.set(x,0,z);const wall=(w:number,h:number,d:number,px:number,py:number,pz:number)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(paint));m.position.set(px,py,pz);m.castShadow=true;m.receiveShadow=true;base.add(m)};const floor=new THREE.Mesh(new THREE.BoxGeometry(6,.16,5),mat(0x9b8b70));floor.position.y=.08;floor.receiveShadow=true;base.add(floor);wall(6,3.2,.22,0,1.68,2.42);wall(.22,3.2,4.8,-2.9,1.68,0);wall(.22,3.2,4.8,2.9,1.68,0);wall(2.15,3.2,.22,-1.92,1.68,-2.42);wall(2.15,3.2,.22,1.92,1.68,-2.42);solids.push({x,z:z+2.42,hx:3,hz:.18},{x:x-2.9,z,hx:.18,hz:2.5},{x:x+2.9,z,hx:.18,hz:2.5},{x:x-1.92,z:z-2.42,hx:1.08,hz:.18},{x:x+1.92,z:z-2.42,hx:1.08,hz:.18});const roof=new THREE.Mesh(new THREE.ConeGeometry(4.7,2.4,4),mat(0x5b4940));roof.position.y=4.3;roof.rotation.y=Math.PI/4;roof.castShadow=true;base.add(roof);const hinge=new THREE.Group();hinge.position.set(.68,.12,-2.38);base.add(hinge);const door=new THREE.Mesh(new THREE.BoxGeometry(1.25,2.25,.12),mat(0x46352d));door.position.set(-.62,1.05,0);door.rotation.y=-.85;hinge.add(door);for(const wx of [-1.8,1.8]){const win=new THREE.Mesh(new THREE.BoxGeometry(1,.85,.1),new THREE.MeshStandardMaterial({color:0x8bc1c8,emissive:0x31545a,emissiveIntensity:.25}));win.position.set(wx,2,-2.55);base.add(win)}scene.add(base)};
   cabin(-25,-25,0xb7a27e);cabin(31,-32,0x8eaa9a);cabin(-34,28,0x9a9caa);cabin(36,30,0xb4a18e);
   for(let i=0;i<38;i++){const x=(Math.random()-.5)*150,z=(Math.random()-.5)*150;if(Math.hypot(x,z)<13)continue;const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(.7+Math.random()*1.6,0),mat([0x777d78,0x8a8c83,0x77766d][i%3]));rock.position.set(x,.4+Math.random()*.4,z);rock.scale.y=.6+Math.random()*.8;rock.rotation.set(Math.random(),Math.random(),Math.random());rock.castShadow=true;scene.add(rock);solids.push({x,z,r:1.25})}
   const pond=new THREE.Mesh(new THREE.CircleGeometry(10,12),new THREE.MeshStandardMaterial({color:0x4f91a2,roughness:.2,metalness:.12,transparent:true,opacity:.9}));pond.rotation.x=-Math.PI/2;pond.position.set(-54,.04,-42);scene.add(pond);
   for(let i=0;i<22;i++){const a=i*Math.PI*2/22;const reed=new THREE.Mesh(new THREE.ConeGeometry(.12,1.1,4),mat(0x8d9c62));reed.position.set(-54+Math.cos(a)*10,.55,-42+Math.sin(a)*10);scene.add(reed)}
   player=new THREE.Group();player.position.set(0,0,0);const playerRig=makeHumanoid(player,{jacket:Number(character.body.replace('#','0x')),pants:Number(character.pants.replace('#','0x')),shirt:Number(character.shirt.replace('#','0x')),skin:0xe6c7a6,hair:Number(character.hair.replace('#','0x'))});const gun=new THREE.Group();const gunBody=new THREE.Mesh(new THREE.BoxGeometry(.16,.15,.82),mat(0x20282d));gunBody.position.z=-.28;gun.add(gunBody);const barrel=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,.28,7),mat(0x59636a));barrel.rotation.x=Math.PI/2;barrel.position.z=-.78;gun.add(barrel);gun.position.set(.47,1.4,-.28);player.add(gun);scene.add(player)
   for(let i=0;i<8;i++){const a=i*Math.PI/4+Math.random()*.2,r=30+Math.random()*27;makeBot(Math.cos(a)*r,Math.sin(a)*r,i)}
   for(let i=0;i<12;i++){const a=Math.random()*Math.PI*2,r=7+Math.random()*54;spawnPickup(new THREE.Vector3(Math.cos(a)*r,0,Math.sin(a)*r),Math.random()>.66?'health':Math.random()>.5?'shield':'ammo')}
   for(let i=0;i<12;i++){const a=i*Math.PI*2/12,r=18+Math.random()*58;spawnPickup(new THREE.Vector3(Math.cos(a)*r,0,Math.sin(a)*r),'coin')}
   for(let i=0;i<6;i++){const a=i*Math.PI/3,r=22+(i%2)*24,x=Math.cos(a)*r,z=Math.sin(a)*r;const group=new THREE.Group();group.position.set(x,0,z);const wood=mat(0x8b5735),gold=mat(0xd7a64b);const base=new THREE.Mesh(new THREE.BoxGeometry(1.5,.72,1),wood);base.position.y=.42;base.castShadow=true;group.add(base);const lid=new THREE.Mesh(new THREE.BoxGeometry(1.56,.22,1.05),wood);lid.position.set(0,.84,-.02);lid.castShadow=true;group.add(lid);const lock=new THREE.Mesh(new THREE.BoxGeometry(.18,.24,.08),gold);lock.position.set(0,.68,-.54);group.add(lock);scene.add(group);chests.push({group,lid,open:false});solids.push({x,z,r:1.05})}
   update('¡Sobreviví y sé la última persona en pie!')
   const clock=new THREE.Clock()
   const tick=()=>{if(disposed)return;raf=requestAnimationFrame(tick);const dt=Math.min(clock.getDelta(),.04);elapsed+=dt
    if(!pausedRef.current&&alive){const forward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw)),right=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));const move=new THREE.Vector3();if(keys.has('KeyW'))move.add(forward);if(keys.has('KeyS'))move.sub(forward);if(keys.has('KeyD'))move.add(right);if(keys.has('KeyA'))move.sub(right);if(move.lengthSq()>0)move.normalize();const sprint=keys.has('ShiftLeft')||keys.has('ShiftRight');const sliding=keys.has('KeyC')&&sprint;const speed=sliding?10:sprint?8:5;playerSpeed+=(speed-playerSpeed)*Math.min(1,dt*8);const stepX=move.x*playerSpeed*dt,stepZ=move.z*playerSpeed*dt;const blocked=(x:number,z:number)=>solids.some(o=>o.hx!==undefined?Math.abs(x-o.x)<o.hx+.48&&Math.abs(z-o.z)<o.hz+.48:Math.hypot(x-o.x,z-o.z)<(o.r??1)+.48);const nx=Math.max(-87,Math.min(87,player.position.x+stepX));if(!blocked(nx,player.position.z))player.position.x=nx;const nz=Math.max(-87,Math.min(87,player.position.z+stepZ));if(!blocked(player.position.x,nz))player.position.z=nz;player.rotation.y=yaw;animateRig(playerRig,elapsed,move.lengthSq()>.01,sliding?1.5:sprint?1.25:1)
     if(keys.has('Space')&&grounded){jumpV=8;grounded=false}jumpV-=19*dt;player.position.y=Math.max(0,player.position.y+jumpV*dt);if(player.position.y===0){grounded=true;jumpV=0}player.children[0].scale.y=(crouch||sliding)?0.72:1
     const aimForward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw));const cameraRight=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));const camTarget=player.position.clone().add(aimForward.clone().multiplyScalar(-6.4)).add(cameraRight.multiplyScalar(1.05)).add(new THREE.Vector3(0,2.65+pitch*3.2,0));camera.position.lerp(camTarget,1-Math.exp(-dt*10));const look=player.position.clone().add(aimForward.clone().multiplyScalar(13)).add(new THREE.Vector3(0,1.45+pitch*8,0));camera.lookAt(look)
     for(const bot of bots){if(bot.hp<=0)continue;const delta=player.position.clone().sub(bot.root.position);const distance=delta.length();if(distance>2.8){delta.normalize();bot.root.position.addScaledVector(delta,bot.speed*dt);bot.root.rotation.y=Math.atan2(-delta.x,-delta.z)}bot.fire-=dt;animateRig(bot.rig,elapsed,distance>3,bot.speed);if(distance<48&&bot.fire<=0){bot.fire=1.05+Math.random()*1.15;const start=bot.root.position.clone().add(new THREE.Vector3(0,1.42,0));const target=player.position.clone().add(new THREE.Vector3(0,1.2,0));const dir=target.clone().sub(start).normalize();const tracer=new THREE.Mesh(new THREE.SphereGeometry(.095,7,6),new THREE.MeshBasicMaterial({color:0xff684f}));tracer.position.copy(start);scene.add(tracer);const trailGeo=new THREE.BufferGeometry().setFromPoints([start,target]);const trail=new THREE.Line(trailGeo,new THREE.LineBasicMaterial({color:0xffa17a,transparent:true,opacity:.95}));scene.add(trail);bullets.push({mesh:tracer,trail,velocity:dir.multiplyScalar(24),life:target.distanceTo(start)/24,damage:5+Math.random()*5,enemy:true})}}
     for(const p of pickups){if(!p.mesh.visible)continue;p.mesh.rotation.y+=dt*1.5;p.mesh.position.y=.8+Math.sin(elapsed*2+p.mesh.position.x)*.16;if(p.mesh.position.distanceTo(player.position)<1.7){p.mesh.visible=false;if(p.type==='health')health=Math.min(100,health+35);else if(p.type==='ammo')reserve=Math.min(300,reserve+36);else if(p.type==='coin'){const next=coinsRef.current+10;coinsRef.current=next;setCoins(next);if(me?.userId)void saveEconomy(next,ownedSkins,character.id)}else shield=Math.min(100,shield+30);update(p.type==='health'?'Botiquín: +35 vida':p.type==='ammo'?'Munición recogida: +36':p.type==='coin'?'Moneda recogida: +10':'Escudo: +30')}}
     if(bots.every(b=>b.hp<=0))end('win')
    }
    for(let i=bullets.length-1;i>=0;i--){const b=bullets[i];b.life-=dt;if(b.velocity){b.mesh.position.addScaledVector(b.velocity,dt);if(b.trail){const attr=b.trail.geometry.attributes.position;attr.setXYZ(1,b.mesh.position.x,b.mesh.position.y,b.mesh.position.z);attr.needsUpdate=true}if(b.mesh.position.distanceTo(player.position.clone().add(new THREE.Vector3(0,1.1,0)))<1.25){if(b.enemy&&alive){const damage=b.damage;if(shield>0){const absorbed=Math.min(shield,damage);shield-=absorbed;health-=damage-absorbed}else health-=damage;if(health<=0){health=0;end('loss')}update('¡Te están disparando!')}b.life=0}}if(b.life<=0){scene.remove(b.mesh);if(b.trail){scene.remove(b.trail);b.trail.geometry.dispose()}bullets.splice(i,1)}}
    renderer.render(scene,camera)
   };tick()
   renderer.domElement.addEventListener('click',()=>{if(!pausedRef.current&&!ended)renderer.domElement.requestPointerLock?.()})
   window.addEventListener('keydown',keyDown);window.addEventListener('keyup',keyUp);window.addEventListener('mousemove',mouseMove);window.addEventListener('mousedown',mouseDown);window.addEventListener('resize',resize);document.addEventListener('pointerlockchange',lockChange);document.addEventListener('fullscreenchange',fullChange)
  }catch(err){console.error('[Última Zona] No se pudo iniciar el motor 3D',err);update('No se pudo cargar el motor 3D. Revisá tu conexión y recargá.')}};void init()
  return()=>{disposed=true;cleanup()}
 },[started,character])
 const begin=async()=>{const clean=playerName.trim().replace(/[<>]/g,'').slice(0,20)||'Jugador';setPlayerName(clean);setNameSaving(true);try{if(me?.userId)await useAuth.getState().updateProfile(clean)}catch{const savedName=useAuth.getState().me?.display_name;if(savedName)setPlayerName(savedName)}finally{setNameSaving(false)}setHud(initialHud);setEnded(null);pausedRef.current=false;setPaused(false);setStarted(true)}
 const toggleFullscreen=()=>{if(document.fullscreenElement)document.exitFullscreen?.();else host.current?.requestFullscreen?.()}
 return <div className="lastzone-shell">
  {!started?<div className="lastzone-lobby"><div className="lastzone-brand">CUT-REAL ORIGINAL · SUPERVIVENCIA</div><h1>ÚLTIMA ZONA</h1><div className="lastzone-wallet">◉ <strong>{coins.toLocaleString('es-AR')}</strong><span>MONEDAS</span></div><label className="lastzone-name-field">TU USUARIO<input maxLength={20} value={playerName} onChange={e=>setPlayerName(e.target.value)} placeholder="Elegí tu usuario" /></label><p>Explorá la isla, encontrá cofres y reuní monedas.</p><div className="lastzone-lobby-actions"><button className={!shopOpen?'active':''} onClick={()=>setShopOpen(false)}>PERSONAJE</button><button className={shopOpen?'active':''} onClick={()=>setShopOpen(true)}>TIENDA · CATÁLOGO</button></div>{shopOpen?<div className="lastzone-shop-grid">{CHARACTERS.map(item=><article key={item.id} className="lastzone-shop-card"><div className="lastzone-shop-avatar" style={{background:item.accent}}><span>{item.name.slice(0,1)}</span></div><b>{item.name}</b><small>{item.description}</small><strong>{item.price===0?'GRATIS':'◉ '+item.price}</strong><button disabled={!economyReady||(!ownedSkins.includes(item.id)&&coins<item.price)} onClick={()=>void buyOrEquip(item)}>{character.id===item.id?'EQUIPADA':ownedSkins.includes(item.id)?'EQUIPAR':economyReady?'COMPRAR':'CARGANDO…'}</button></article>)}</div>:<div className="lastzone-character-row">{CHARACTERS.filter(item=>ownedSkins.includes(item.id)).map(item=><button key={item.id} className={character.id===item.id?'selected':''} onClick={()=>setCharacter(item)}><span className="lastzone-avatar" style={{background:item.body,borderColor:item.accent}}><i style={{background:item.accent}}/></span><b>{item.name}</b></button>)}</div>}{economyError&&<small className="lastzone-economy-error">{economyError}</small>}<button className="lastzone-start" onClick={()=>void begin()} disabled={nameSaving||!economyReady}>{nameSaving?'GUARDANDO…':'ENTRAR A LA ISLA'} <span>→</span></button><button className="lastzone-back" onClick={onExit}>Volver a la zona de juegos</button><small>Personajes y escenario originales de Cut-real.</small></div><><div className="lastzone-stage" ref={host}><div className="lastzone-top-hud"><span className="lastzone-logo">ÚLTIMA ZONA</span><span>RIVALES <b>{hud.bots}</b></span><button onClick={toggleFullscreen}>{fullscreen?'Salir de pantalla completa':'Pantalla completa'}</button><button onClick={()=>setHelp(v=>!v)}>?</button></div><div className="lastzone-crosshair">+</div><div className="lastzone-bottom-hud"><div className="lastzone-vitals"><span>♥ {Math.ceil(hud.health)} VIDA</span><div><i style={{width:`${hud.health}%`}}/></div><span>⬡ {Math.ceil(hud.shield)} ESCUDO</span><div><i className="shield" style={{width:`${hud.shield}%`}}/></div></div><div className="lastzone-weapon"><b>{hud.weapon}</b><strong>{hud.ammo}<small> / {hud.reserve}</small></strong><span>1 RIFLE · 2 ESCOPETA</span></div><div className="lastzone-material">▧ {hud.materials}</div><div className="lastzone-coins">◉ {coins.toLocaleString("es-AR")}</div></div>{hud.message&&<div className="lastzone-message">{hud.message}</div>}{help&&<div className="lastzone-help"><b>CONTROLES</b><p>WASD moverse · Mouse apuntar · Clic disparar</p><p>Espacio saltar · Shift correr/deslizar · C agacharse</p><p>R recargar · Q construir pared · 1/2 cambiar arma · F pantalla completa</p><button onClick={()=>setHelp(false)}>Entendido</button></div>}{(ended||paused)&&<div className="lastzone-overlay"><h2>{ended==='win'?'¡VICTORIA CAMPAL!':ended==='loss'?'TE ELIMINARON':'PAUSA'}</h2><p>{ended==='win'?'Dominaste la isla. ¡Excelente partida!':ended==='loss'?'La próxima partida puede ser tuya.':'La partida está pausada.'}</p><button onClick={()=>{setStarted(false);setEnded(null);setPaused(false)}}>{ended?'Volver al lobby':'Continuar al lobby'}</button><button onClick={onExit}>Volver a los juegos</button></div>}</div><div className="lastzone-mobile-controls">WASD · Espacio · Shift · C · Q · R · Mouse</div></>}
 </div>
}
