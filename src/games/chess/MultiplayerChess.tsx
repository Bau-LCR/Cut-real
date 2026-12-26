import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../store/auth'
import { useUi } from '../../store/ui'
import { acceptMultiDraw, applyMultiMove, canAutomatedOfferMultiDraw, chooseMoisesMove, createMultiGame, getCheckingPieces, getLegalMoves, isKingInCheck, isPromotionMove, offerMultiDraw, rejectMultiDraw, shouldAcceptMultiDraw, type MultiMove, type MultiState, type PieceKind, type Seat, type VariantPlayers } from './MultiplayerRules'

type Player = { userId:string; name:string; avatarUrl:string|null; seat:Seat; host:boolean; online:boolean; bot?:boolean }
type RoomMeta = { code:string; name:string; capacity:VariantPlayers; includeMoises:boolean; hostId:string; players:Player[]; started:boolean; state:MultiState|null; matchId?:string }
type EventPayload = { kind:string; from:string; to?:string; player?:Omit<Player,'online'>; room?:RoomMeta; state?:MultiState; move?:MultiMove; action?:'offer'|'accept'|'reject'; message?:string; name?:string; avatarUrl?:string|null; seat?:Seat; sentAt?:number }
const ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const code=()=>Array.from({length:6},()=>ALPHABET[crypto.getRandomValues(new Uint8Array(1))[0]%26]).join('')
const glyph:Record<string,string>={king:'♚',queen:'♛',rook:'♜',bishop:'♝',knight:'♞',pawn:'♟'}
const seatNames=['Norte','Este','Sur','Oeste','Noreste','Suroeste']
const roomTopic=(value:string)=>'qt-chess-'+value.toUpperCase()
const profileKey=(id:string)=>'cutreal.chess.profile.'+id
const MOISES_CHAT_LINES=["¿Ese era tu plan? Ahora entiendo por qué dejaste que empezara.","Buen intento. La próxima probá con una jugada brillante.","Estoy viendo tu estrategia. ¿La escondiste muy bien o todavía no existe?","No te apures: perder con calma también es una opción.","Esa pieza tenía una familia. Qué decisión tan triste.","Te concedo una cosa: moviste una pieza. Vamos progresando.","¿Fue un sacrificio táctico o te despediste de la pieza?","Mi cola tiene más planificación que esa jugada.","Interesante. No era lo que esperaba… y eso me preocupa por vos.","Te estoy dando oportunidades. No las confundas con debilidad.","Esa casilla parecía segura. Parecía.","No pestañees; capaz encontrás una buena jugada por accidente.","Tu caballo está haciendo turismo. El mío trabaja.","Qué movimiento tan valiente. Lástima que no sea bueno.","No hace falta que me agradezcas por dejarte pensar.","Veo que elegiste el camino difícil. Para vos, al menos.","Ese plan tenía potencial. En otra partida, quizá.","Miau. Hasta yo habría protegido esa pieza.","No es jaque todavía. Pero me gusta cómo estás sufriendo la posición.","Te doy unos segundos más para reconsiderar esa idea.","La posición está interesante. Tu situación, menos.","No estoy jugando rápido; simplemente ya vi lo que viene.","Tu rey pidió cambiar de equipo. Le dije que no.","A veces la mejor jugada es no regalar piezas. Probá alguna vez.","Eso fue inesperado. No necesariamente en el buen sentido.","Mi cálculo terminó. Tu defensa todavía no empezó.","Te salió una jugada. No te acostumbres.","¿Querés que te marque las casillas peligrosas o preferís descubrirlas?","Estoy considerando tus amenazas. Son pocas, así que termino pronto.","Qué partida. Mi humano de prueba juega mejor… y es una planta."]

export function MultiplayerChess({onExit}:{onExit:()=>void}) {
  const user=useAuth(s=>s.me)!
  const toast=useUi(s=>s.toast)
  const [screen,setScreen]=useState<'home'|'create'|'join'|'waiting'|'game'>('home')
  const [roomName,setRoomName]=useState('Sala de ajedrez')
  const [capacity,setCapacity]=useState<VariantPlayers>(4)
  const [includeMoises,setIncludeMoises]=useState(false)
  const [botCount,setBotCount]=useState(0)
  const [configSaved,setConfigSaved]=useState(false)
  const [joinCode,setJoinCode]=useState('')
  const [room,setRoom]=useState<RoomMeta|null>(null)
  const [players,setPlayers]=useState<Player[]>([])
  const [mySeat,setMySeat]=useState<Seat|null>(null)
  const [state,setState]=useState<MultiState|null>(null)
  const [selected,setSelected]=useState<{x:number;y:number}|null>(null)
  const [legal,setLegal]=useState<Array<{x:number;y:number}>>([])
  const [pendingPromotion,setPendingPromotion]=useState<{to:{x:number;y:number}}|null>(null)
  const [chatMessages,setChatMessages]=useState<Array<{id:string;userId:string;name:string;avatarUrl:string|null;message:string;seat:Seat|null;sentAt:number}>>([])
  const [chatDraft,setChatDraft]=useState('')
  const chatMessagesRef=useRef<HTMLDivElement|null>(null)
  const automatedTurnRef=useRef(false)
  const botPositionCounts=useRef<Map<string,number>>(new Map())
  const [multiRanking,setMultiRanking]=useState<Array<{name:string;avatar:string|null;wins:number;games:number}>>([])
  const [lastMoveSquares,setLastMoveSquares]=useState<{from:{x:number;y:number};to:{x:number;y:number}}|null>(null)
  const [multiLaser,setMultiLaser]=useState<{width:number;height:number;x1:number;y1:number;x2:number;y2:number;key:number}|null>(null)
  const [profile,setProfile]=useState<{nickname?:string;avatarUrl?:string|null}>({})
  const [profileReady,setProfileReady]=useState(false)
  const [profileNameDraft,setProfileNameDraft]=useState('')
  const [profilePhotoSaving,setProfilePhotoSaving]=useState(false)
  const [profileStats,setProfileStats]=useState({games:0,wins:0,losses:0,moisesWins:0})
  const channelRef=useRef<any>(null)
  const hostRef=useRef(false)
  const roomRef=useRef<RoomMeta|null>(null)
  const peerRef=useRef<Map<string,RTCPeerConnection>>(new Map())
  const dataRef=useRef<Map<string,RTCDataChannel>>(new Map())
  const stateRef=useRef<MultiState|null>(null)
  const mySeatRef=useRef<Seat|null>(null)
  const recordedMatchRef=useRef<string|null>(null)
  const previousTurnRef=useRef<number|null>(null)
  const storedProfile=useMemo(()=>{try{return JSON.parse(localStorage.getItem(profileKey(user.userId))||'{}')}catch{return {}}},[user.userId])
  const myName=String(profile.nickname||storedProfile.nickname||user.display_name||'Jugador').trim().slice(0,20)||'Jugador'
  const myAvatar=(profile.avatarUrl||storedProfile.avatarUrl||user.avatar_url||null) as string|null
  const moisesSeat=room?.includeMoises?((room.capacity-1) as Seat):null

  useEffect(()=>{roomRef.current=room},[room])
  useEffect(()=>{const list=chatMessagesRef.current;if(list)list.scrollTop=list.scrollHeight},[chatMessages])
  useEffect(()=>{let active=true;void supabase.from('cr_chess_player_stats').select('display_name,avatar_url,multiplayer_wins,multiplayer_games').not('display_name','is',null).not('display_name','like','Jugador-%').order('multiplayer_wins',{ascending:false}).order('multiplayer_games',{ascending:false}).limit(10).then(({data,error})=>{if(active&&!error&&data)setMultiRanking(data.filter((p:any)=>{const name=String(p.display_name??'').trim();return name.length>=2&&name.length<=20&&!name.startsWith('Jugador-')}).map((p:any)=>({name:String(p.display_name).trim(),avatar:p.avatar_url??null,wins:Number(p.multiplayer_wins??0),games:Number(p.multiplayer_games??0)})))});return()=>{active=false}},[])
  useEffect(()=>{mySeatRef.current=mySeat},[mySeat])
  useEffect(()=>{let active=true;void supabase.from('cr_chess_player_stats').select('display_name,avatar_url,games,wins,losses,moises_wins,multiplayer_games,multiplayer_wins,multiplayer_losses,multiplayer_moises_wins').eq('user_id',user.userId).maybeSingle().then(({data})=>{
    if(!active)return
    const candidate=data?.display_name&&!data.display_name.startsWith('Jugador-')?data.display_name:storedProfile.nickname
    const valid=!!candidate&&candidate.trim().length>=2&&candidate.trim().length<=20
    const next={nickname:valid?candidate:undefined,avatarUrl:data?.avatar_url??storedProfile.avatarUrl??user.avatar_url??null}
    setProfile(next);setProfileNameDraft(valid?candidate:'');setProfileReady(valid)
    if(data)setProfileStats({games:Number(data.games??0)+Number(data.multiplayer_games??0),wins:Number(data.wins??0)+Number(data.multiplayer_wins??0),losses:Number(data.losses??0)+Number(data.multiplayer_losses??0),moisesWins:Number(data.moises_wins??0)+Number(data.multiplayer_moises_wins??0)})
    try{localStorage.setItem(profileKey(user.userId),JSON.stringify(next))}catch{}
  });return()=>{active=false}},[user.userId])
  const saveChessProfile=async()=>{
    const clean=profileNameDraft.trim().replace(/\s+/g,' ')
    if(clean.length<2||clean.length>20){toast('error','El apodo debe tener entre 2 y 20 caracteres.');return}
    const {error}=await supabase.from('cr_chess_player_stats').upsert({user_id:user.userId,display_name:clean,avatar_url:profile.avatarUrl??user.avatar_url??null},{onConflict:'user_id'})
    if(error){toast('error',error.code==='23505'?'Ese apodo ya está en uso. Elegí otro.':error.message);return}
    const next={nickname:clean,avatarUrl:profile.avatarUrl??user.avatar_url??null};setProfile(next);setProfileReady(true)
    try{localStorage.setItem(profileKey(user.userId),JSON.stringify(next))}catch{}
    window.dispatchEvent(new Event('cutreal:chess-profile-updated'));toast('info','Perfil de ajedrez guardado.')
  }
  const uploadProfilePhoto=async(file:File)=>{
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024){toast('error','Elegí una imagen JPG, PNG o WebP de hasta 2 MB.');return}
    setProfilePhotoSaving(true)
    try{
      const ext=file.type==='image/jpeg'?'jpg':file.type==='image/png'?'png':'webp'
      const path=user.userId+'/avatar-'+Date.now()+'.'+ext
      const {error}=await supabase.storage.from('cr-chess-avatars').upload(path,file,{contentType:file.type,upsert:false,cacheControl:'3600'})
      if(error)throw error
      const {data}=supabase.storage.from('cr-chess-avatars').getPublicUrl(path)
      const next={...profile,avatarUrl:data.publicUrl};setProfile(next)
      if(profileReady){const updated=await supabase.from('cr_chess_player_stats').update({avatar_url:data.publicUrl}).eq('user_id',user.userId);if(updated.error)throw updated.error}
      try{localStorage.setItem(profileKey(user.userId),JSON.stringify(next))}catch{}
      toast('info','Fotografía actualizada.')
    }catch(error){toast('error',(error as Error).message||'No se pudo subir la fotografía.')}
    finally{setProfilePhotoSaving(false)}
  }
  useEffect(()=>{const sync=()=>{try{const next=JSON.parse(localStorage.getItem(profileKey(user.userId))||'{}');if(next.nickname){setProfile(next);setProfileNameDraft(next.nickname);setProfileReady(true)}}catch{}};window.addEventListener('cutreal:chess-profile-updated',sync);return()=>window.removeEventListener('cutreal:chess-profile-updated',sync)},[user.userId])
  useEffect(()=>{stateRef.current=state},[state])
  useEffect(()=>{
    if(screen!=='game'||!state||mySeat===null)return
    const previous=previousTurnRef.current
    previousTurnRef.current=state.turn
    if(previous===null||previous===state.turn||state.winner!==null)return
    if(state.turn===mySeat){
      try{if(typeof navigator!=='undefined'&&'vibrate' in navigator)navigator.vibrate?.([120,60,120])}catch{}
    }
  },[screen,state?.turn,state?.winner,mySeat])
  useEffect(()=>()=>{void leaveRoom(false)},[])

  const maybeRecordResult=(next:MultiState)=>{
    const current=roomRef.current,seat=mySeatRef.current
    if(!current?.matchId||seat===null||recordedMatchRef.current===current.matchId)return
    let result:'win'|'loss'|null=null
    if(next.winner!==null)result=next.winner===seat?'win':'loss'
    else if(next.eliminated.includes(seat))result='loss'
    if(!result)return
    recordedMatchRef.current=current.matchId
    void supabase.rpc('cr_record_chess_multiplayer_result',{p_match_id:current.matchId,p_result:result,p_moises_present:current.includeMoises})
      .then(({error})=>{if(error){recordedMatchRef.current=null;console.warn('[Chess multiplayer] No se pudieron registrar las estadísticas:',error)}})
  }
  const send = async (payload:EventPayload) => {
    const channel=channelRef.current
    if(channel) await channel.send({type:'broadcast',event:'chess-room',payload})
  }
  const broadcastState = async (next:MultiState) => {
    setState(next);stateRef.current=next;maybeRecordResult(next)
    const packet={kind:'game-state',from:user.userId,state:next} as EventPayload
    await send(packet)
    for(const dc of dataRef.current.values())if(dc.readyState==='open')dc.send(JSON.stringify(packet))
  }
  const closePeer = (id:string) => {
    dataRef.current.get(id)?.close();dataRef.current.delete(id)
    peerRef.current.get(id)?.close();peerRef.current.delete(id)
  }
  const setupPeer = (peerId:string,offerer:boolean) => {
    const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]})
    peerRef.current.set(peerId,pc)
    pc.onicecandidate=e=>{if(e.candidate)void send({kind:'ice',from:user.userId,to:peerId,player:undefined,room:undefined,state:undefined,move:undefined,...({candidate:e.candidate} as any)})}
    pc.ondatachannel=e=>{const dc=e.channel;dataRef.current.set(peerId,dc);dc.onmessage=event=>handlePeerMessage(String(event.data),peerId)}
    if(offerer){const dc=pc.createDataChannel('qt-chess-state',{ordered:true});dataRef.current.set(peerId,dc);dc.onmessage=e=>handlePeerMessage(String(e.data),peerId)}
    return pc
  }
  const handlePeerMessage=(raw:string,peerId:string)=>{
    try{
      const packet=JSON.parse(raw) as EventPayload
      if(packet.kind==='game-state'&&packet.state&&!hostRef.current&&peerId===roomRef.current?.hostId){setState(packet.state);stateRef.current=packet.state;maybeRecordResult(packet.state)}
      if(packet.kind==='move-request'&&packet.move&&hostRef.current){
        const current=roomRef.current,game=stateRef.current,player=current?.players.find(p=>p.userId===peerId)
        if(!current||!game||!player||game.turn!==player.seat)return
        const next=applyMultiMove(game,player.seat,packet.move)
        void broadcastState(next)
        if(next.winner===null&&(current.players.some(p=>p.bot&&p.seat===next.turn)||(current.includeMoises&&next.turn===current.capacity-1)))window.setTimeout(()=>void playAutomatedTurn(current),1000)
      }
    }catch(error){console.warn('[Chess multiplayer] Paquete P2P inválido:',error)}
  }
  const signal=(packet:EventPayload & {sdp?:RTCSessionDescriptionInit;candidate?:RTCIceCandidateInit})=>{
    if(packet.to!==user.userId)return
    void (async()=>{
      if(packet.kind==='offer'&&packet.sdp&&packet.from===roomRef.current?.hostId){
        const pc=setupPeer(packet.from,false);await pc.setRemoteDescription(packet.sdp);const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await send({kind:'answer',from:user.userId,to:packet.from,...({sdp:answer} as any)})
      }else if(packet.kind==='answer'&&packet.sdp){
        await peerRef.current.get(packet.from)?.setRemoteDescription(packet.sdp)
      }else if(packet.kind==='ice'&&packet.candidate){
        await peerRef.current.get(packet.from)?.addIceCandidate(packet.candidate)
      }
    })().catch(error=>console.warn('[Chess multiplayer] Señal WebRTC:',error))
  }
  const attachChannel=(codeValue:string,host:boolean)=>{
    const channel=supabase.channel(roomTopic(codeValue),{config:{private:true,presence:{key:user.userId},broadcast:{ack:true}}})
    channelRef.current=channel
    channel.on('broadcast',{event:'chess-room'},({payload}:any)=>{
      const packet=payload as EventPayload
      if(packet.from===user.userId)return
      if(packet.kind==='chat-message'&&packet.message){setChatMessages(old=>[...old.slice(-79),{id:packet.from+'-'+String(packet.sentAt??Date.now()),userId:packet.from,name:packet.name||'Jugador',avatarUrl:packet.avatarUrl??null,message:String(packet.message).slice(0,500),seat:packet.seat??null,sentAt:packet.sentAt??Date.now()}]);return}
      if(['offer','answer','ice'].includes(packet.kind)){signal(packet as any);return}
      if(packet.kind==='join-request'&&host){
        const current=roomRef.current;if(!current)return
        const p=packet.player as Omit<Player,'online'>|undefined;if(!p||p.userId!==packet.from)return
        const existing=current.players.find(x=>x.userId===p.userId)
        if(existing?.online&&peerRef.current.get(p.userId)?.connectionState==='connected')return
        if(!existing&&current.started)return
        if(!existing&&current.players.length>=current.capacity-(current.includeMoises?1:0))return
        const joined:Player={...existing,...p,seat:existing?.seat??(current.players.length as Seat),online:true,host:false}
        const nextPlayers=existing?current.players.map(x=>x.userId===p.userId?joined:x):[...current.players,joined]
        const next={...current,players:nextPlayers}
        setRoom(next);roomRef.current=next;setPlayers(next.players)
        void send({kind:'room-state',from:user.userId,room:next})
        if(current.started&&current.state)void send({kind:'start',from:user.userId,room:current})
        closePeer(p.userId)
        const pc=setupPeer(p.userId,true)
        void pc.createOffer().then(async offer=>{await pc.setLocalDescription(offer);await send({kind:'offer',from:user.userId,to:p.userId,...({sdp:offer} as any)})}).catch(error=>console.warn('[Chess multiplayer] No se pudo abrir P2P:',error))
      }
      if(packet.kind==='room-state'&&packet.room&&!host){
        if(packet.room.hostId!==packet.from||packet.room.code!==roomRef.current?.code)return
        setRoom(packet.room);roomRef.current=packet.room;setPlayers(packet.room.players)
        const own=packet.room.players.find(p=>p.userId===user.userId);if(own){setMySeat(own.seat);mySeatRef.current=own.seat}
        if(packet.room.started&&packet.room.state){setState(packet.room.state);setScreen('game')}
      }
      if(packet.kind==='start'&&packet.room&&!host){
        if(packet.room.hostId!==packet.from||packet.room.code!==roomRef.current?.code)return
        setRoom(packet.room);roomRef.current=packet.room;setState(packet.room.state);stateRef.current=packet.room.state;setPlayers(packet.room.players);setScreen('game')
      }
      if(packet.kind==='draw-action'&&host&&packet.action){
        const current=roomRef.current,game=stateRef.current,player=current?.players.find(p=>p.userId===packet.from)
        if(!current||!game||!player||player.bot)return
        const automatic:Seat[]=[...current.players.filter(p=>p.bot).map(p=>p.seat),...(current.includeMoises?[current.capacity-1 as Seat]:[])]
        let next:MultiState
        if(packet.action==='offer'){
          const accepted=automatic.filter(seat=>shouldAcceptMultiDraw(game,seat))
          next=offerMultiDraw(game,player.seat,accepted)
          const declined=automatic.find(seat=>!shouldAcceptMultiDraw(game,seat))
          if(declined!==undefined)next=rejectMultiDraw(next,declined)
        }else next=packet.action==='accept'?acceptMultiDraw(game,player.seat):rejectMultiDraw(game,player.seat)
        void broadcastState(next)
        if(packet.action==='reject')resumeAutomatedTurn(next,current)
      }
      if(packet.kind==='move-request'&&host&&packet.move){
        const current=roomRef.current,game=stateRef.current
        const player=current?.players.find(p=>p.userId===packet.from)
        if(!current||!game||!player||game.turn!==player.seat)return
        try{const next=applyMultiMove(game,player.seat,packet.move);setLastMoveSquares({from:packet.move.from,to:packet.move.to});void broadcastState(next);if(next.winner===null&&(current.players.some(p=>p.bot&&p.seat===next.turn)||(current.includeMoises&&next.turn===current.capacity-1)))window.setTimeout(()=>void playAutomatedTurn(current),1000)}catch(error){console.warn('[Chess multiplayer] Movimiento rechazado:',error)}
      }
      if(packet.kind==='game-state'&&packet.state&&!host){if(packet.from!==roomRef.current?.hostId)return;if(packet.state.lastMove)setLastMoveSquares({from:packet.state.lastMove.from,to:packet.state.lastMove.to});setState(packet.state);stateRef.current=packet.state;maybeRecordResult(packet.state);if(packet.state.winner!==null)setScreen('game')}
      if(packet.kind==='host-left'&&!host&&packet.from===roomRef.current?.hostId){toast('error','El anfitrión abandonó la sala. La partida terminó.');void leaveRoom(false)}
    })
    channel.on('presence',{event:'sync'},()=>{
      const presence=channel.presenceState() as Record<string,Array<any>>
      const onlineIds=new Set(Object.values(presence).flat().map(x=>String(x.userId||'')))
      const current=roomRef.current
      if(current){
        const nextPlayers=current.players.map(p=>({...p,online:p.bot?true:onlineIds.has(p.userId)}))
        setPlayers(nextPlayers);const nextRoom={...current,players:nextPlayers};setRoom(nextRoom);roomRef.current=nextRoom
      }else setPlayers(old=>old.map(p=>({...p,online:onlineIds.has(p.userId)})))
      // Realtime can emit an initial empty presence sync before this client has
      // completed channel.track(). Never interpret that initial snapshot as a
      // host disconnect: it used to tear down a room immediately after creation.
    })
    channel.subscribe(async(status:string)=>{
      if(status==='SUBSCRIBED'){
        try{
          await channel.track({userId:user.userId,name:myName,avatarUrl:myAvatar,online:true})
          if(!host)await send({kind:'join-request',from:user.userId,player:{userId:user.userId,name:myName,avatarUrl:myAvatar,seat:0,host:false}})
        }catch(error){
          console.error('[Chess multiplayer] No se pudo registrar presencia:',error)
          toast('error','La sala se creó, pero no se pudo registrar la conexión. Revisá tu conexión e intentá nuevamente.')
        }
        return
      }
      if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){
        console.error('[Chess multiplayer] Estado del canal:',status)
        toast('error',status==='TIMED_OUT'?'La conexión con la sala agotó el tiempo. Revisá tu conexión.':'No se pudo mantener la conexión con la sala.')
      }
    })
    return channel
  }
  const fireMultiLaser=(to:{x:number;y:number})=>{
    const stage=document.querySelector<HTMLElement>('.multi-board-stage')
    const avatar=document.querySelector<HTMLElement>('.multi-turn-avatar')
    const target=stage?.querySelector<HTMLElement>('[data-multi-square="'+to.x+','+to.y+'"]')
    if(!stage||!avatar||!target)return
    const sr=stage.getBoundingClientRect(),ar=avatar.getBoundingClientRect(),tr=target.getBoundingClientRect()
    setMultiLaser({width:sr.width,height:sr.height,x1:ar.left+ar.width*.5-sr.left,y1:ar.top+ar.height*.72-sr.top,x2:tr.left+tr.width*.5-sr.left,y2:tr.top+tr.height*.5-sr.top,key:Date.now()})
    window.setTimeout(()=>setMultiLaser(null),560)
  }
  const playAutomatedTurn=async(currentRoom:RoomMeta)=>{
    if(automatedTurnRef.current)return
    automatedTurnRef.current=true
    try{
      await new Promise(resolve=>window.setTimeout(resolve,1000))
      const current=stateRef.current
      if(!hostRef.current||!current||currentRoom.started===false||current.winner!==null||current.drawn)return
      const seat=current.turn
      const bot=currentRoom.players.find(p=>p.seat===seat&&p.bot)
      const moises=currentRoom.includeMoises&&seat===currentRoom.capacity-1
      if(!bot&&!moises)return
      const active=current.seats.filter(s=>!current.eliminated.includes(s))
      const automatedSeats:Seat[]=[...currentRoom.players.filter(p=>p.bot).map(p=>p.seat),...(currentRoom.includeMoises?[currentRoom.capacity-1 as Seat]:[])]
      const onlyAutomatedRemain=active.every(s=>automatedSeats.includes(s))
      const signature=current.pieces.slice().sort((a,b)=>a.seat-b.seat||a.x-b.x||a.y-b.y||a.kind.localeCompare(b.kind)).map(p=>p.seat+':'+p.kind+':'+p.x+':'+p.y).join('|')+'#'+current.turn
      const visits=(botPositionCounts.current.get(signature)??0)+1
      botPositionCounts.current.set(signature,visits)
      if(onlyAutomatedRemain&&visits>=3){await broadcastState({...current,drawn:true,drawReason:'Tablas por repetición entre bots',drawOffer:null,drawVotes:[]});return}
      if(current.ply>=12&&current.ply%14===0&&canAutomatedOfferMultiDraw(current,seat)&&shouldAcceptMultiDraw(current,seat)){
        const willing=automatedSeats.filter(s=>s!==seat&&shouldAcceptMultiDraw(current,s))
        const proposal=offerMultiDraw(current,seat,willing)
        await broadcastState(proposal)
        if(proposal.drawn||active.some(s=>!automatedSeats.includes(s)))return
      }
      const move=chooseMoisesMove(current,seat)
      if(!move){await broadcastState({...current,drawn:true,drawReason:'Tablas: no se encontró una jugada legal',drawOffer:null,drawVotes:[]});return}
      if(moises&&Math.random()<0.34){
        const message=MOISES_CHAT_LINES[Math.floor(Math.random()*MOISES_CHAT_LINES.length)]
        const sentAt=Date.now()
        const packet:EventPayload={kind:'chat-message',from:user.userId,name:'Moisés',avatarUrl:import.meta.env.BASE_URL+'brand/moises.svg',seat,message,sentAt}
        setChatMessages(old=>[...old.slice(-79),{id:'moises-'+sentAt,userId:'moises',name:'Moisés',avatarUrl:packet.avatarUrl??null,message,seat,sentAt}]);void send(packet)
      }
      const captured=current.pieces.find(p=>p.x===move.to.x&&p.y===move.to.y)
      if(moises&&captured&&captured.seat!==seat)fireMultiLaser(move.to)
      const next=applyMultiMove(current,seat,move)
      if(next.lastMove)setLastMoveSquares({from:next.lastMove.from,to:next.lastMove.to})
      await broadcastState(next)
      if(next.winner===null&&!next.drawn&&(currentRoom.players.some(p=>p.bot&&p.seat===next.turn)||(currentRoom.includeMoises&&next.turn===currentRoom.capacity-1)))window.setTimeout(()=>void playAutomatedTurn(currentRoom),1000)
    }catch(error){console.warn('[Moisés Multiplayer] Movimiento automático rechazado:',error)}
    finally{automatedTurnRef.current=false}
  }
  const resumeAutomatedTurn=(next:MultiState,currentRoom=roomRef.current)=>{
    if(!currentRoom||next.winner!==null||next.drawn||next.drawOffer!==null)return
    const seat=next.turn
    const automated=currentRoom.players.some(p=>p.bot&&p.seat===seat)||(currentRoom.includeMoises&&seat===currentRoom.capacity-1)
    if(!automated)return
    window.setTimeout(()=>{
      const latest=stateRef.current
      if(!hostRef.current||!latest||latest.turn!==seat||latest.drawOffer!==null||latest.winner!==null||latest.drawn)return
      void playAutomatedTurn(currentRoom)
    },80)
  }
  const saveRoomConfig=()=>{
    const clean=roomName.trim().replace(/\s+/g,' ').slice(0,36)
    if(!clean){toast('error','Escribí un nombre para la sala.');return}
    const saved={roomName:clean,capacity,includeMoises,botCount}
    try{localStorage.setItem('cutreal.chess.room-config.'+user.userId,JSON.stringify(saved))}catch{}
    setRoomName(clean);setConfigSaved(true);toast('info','Configuración de sala guardada.')
  }
  const createRoom=()=>{
    const clean=roomName.trim().replace(/\s+/g,' ').slice(0,36)
    if(!clean){toast('error','Escribí un nombre para la sala.');return}
    if(!configSaved){toast('error','Primero guardá la configuración de la sala.');return}
    const roomCode=code(),human:Player={userId:user.userId,name:myName,avatarUrl:myAvatar,seat:0,host:true,online:true}
    const botPlayers=Array.from({length:Math.max(0,Math.min(botCount,capacity-1-(includeMoises?1:0)))},(_,index):Player=>({userId:'bot:'+roomCode+':'+index,name:['Bot Alfa','Bot Beta','Bot Gamma','Bot Delta','Bot Épsilon'][index]||'Bot '+(index+1),avatarUrl:null,seat:(index+1) as Seat,host:false,online:true,bot:true}))
    const meta:RoomMeta={code:roomCode,name:clean,capacity,includeMoises,hostId:user.userId,players:[human,...botPlayers],started:false,state:null}
    hostRef.current=true;setRoom(meta);roomRef.current=meta;setPlayers(meta.players);setMySeat(0);mySeatRef.current=0;recordedMatchRef.current=null;attachChannel(roomCode,true);setScreen('waiting')
  }
  const joinRoom=()=>{
    const normalized=joinCode.trim().toUpperCase()
    if(!/^[A-Z]{6}$/.test(normalized)){toast('error','El código debe tener seis letras mayúsculas.');return}
    hostRef.current=false;recordedMatchRef.current=null;setRoom({code:normalized,name:'Sala',capacity:3,includeMoises:false,hostId:'',players:[],started:false,state:null});setScreen('waiting');attachChannel(normalized,false)
    window.setTimeout(()=>{if(!roomRef.current?.hostId){toast('error','No se encontró una sala activa con ese código.');void leaveRoom(false)}},7000)
  }
  const removeOfflinePlayer=(playerId:string)=>{
    const current=roomRef.current
    if(!current||current.hostId!==user.userId||current.started)return
    const nextPlayers=current.players.filter(p=>p.userId!==playerId).map((p,index)=>({...p,seat:index as Seat}))
    const next={...current,players:nextPlayers}
    setRoom(next);roomRef.current=next;setPlayers(nextPlayers)
    void send({kind:'room-state',from:user.userId,room:next})
  }
  const startGame=()=>{
    const current=roomRef.current
    if(!current||current.hostId!==user.userId||current.players.length+(current.includeMoises?1:0)!==current.capacity){toast('error','La sala todavía no está completa.');return}
    const initial=createMultiGame(current.capacity)
    setLastMoveSquares(null);setChatMessages([]);botPositionCounts.current.clear();automatedTurnRef.current=false
    const nextRoom={...current,started:true,state:initial,matchId:current.code+'-'+crypto.randomUUID()}
    setRoom(nextRoom);roomRef.current=nextRoom;setState(initial);stateRef.current=initial;setScreen('game')
    void send({kind:'start',from:user.userId,room:nextRoom})
    if(current.players.some(p=>p.bot&&p.seat===initial.turn)||(current.includeMoises&&initial.turn===current.capacity-1))window.setTimeout(()=>void playAutomatedTurn(nextRoom),1000)
  }
  const sendChatMessage=()=>{const message=chatDraft.trim();if(!message||!room||!channelRef.current)return;const sentAt=Date.now();const packet:EventPayload={kind:'chat-message',from:user.userId,name:myName,avatarUrl:myAvatar,seat:mySeat??undefined,message:message.slice(0,500),sentAt};setChatMessages(old=>[...old.slice(-79),{id:user.userId+'-'+sentAt,userId:user.userId,name:myName,avatarUrl:myAvatar,message:packet.message!,seat:mySeat,sentAt}]);setChatDraft('');void send(packet)}
  const requestMove=(to:{x:number;y:number},promotion?:MultiMove['promotion'])=>{
    if(!state||!selected||mySeat===null)return
    const move:MultiMove={from:selected,to,...(promotion?{promotion}:{})}
    if(hostRef.current){
      if(state.turn!==mySeat)return
      try{const next=applyMultiMove(state,mySeat,move);setLastMoveSquares({from:move.from,to:move.to});setSelected(null);setLegal([]);void broadcastState(next);if(next.winner===null&&room&&(room.players.some(p=>p.bot&&p.seat===next.turn)||(room.includeMoises&&next.turn===room.capacity-1)))window.setTimeout(()=>void playAutomatedTurn(room),1000)}catch(e){toast('error',(e as Error).message)}
    }else {const packet={kind:'move-request',from:user.userId,move};const direct=room?.hostId?dataRef.current.get(room.hostId):null;if(direct?.readyState==='open')direct.send(JSON.stringify(packet));else void send(packet)}
  }
  const selectCell=(cell:{x:number;y:number})=>{
    if(!state||state.winner!==null||state.drawn||state.turn!==mySeat)return
    const piece=state.pieces.find(p=>p.x===cell.x&&p.y===cell.y)
    if(selected){if(legal.some(c=>c.x===cell.x&&c.y===cell.y)){const moving=state.pieces.find(p=>p.seat===mySeat&&p.x===selected.x&&p.y===selected.y);if(moving?.kind==='pawn'&&isPromotionMove(state,mySeat,selected,cell)){setPendingPromotion({to:cell});return}requestMove(cell);return}}
    if(piece?.seat===mySeat){setSelected(cell);setLegal(getLegalMoves(state,mySeat).filter(m=>m.from.x===cell.x&&m.from.y===cell.y).map(m=>m.to))}else{setSelected(null);setLegal([])}
  }
  const choosePromotion=(kind:PieceKind)=>{if(!pendingPromotion)return;const to=pendingPromotion.to;setPendingPromotion(null);requestMove(to,kind as MultiMove['promotion'])}
  const drawAction=(action:'offer'|'accept'|'reject')=>{if(!state||mySeat===null)return;if(hostRef.current){const automatic:Seat[]=[...players.filter(p=>p.bot).map(p=>p.seat),...(room?.includeMoises&&room.capacity>0?[room.capacity-1 as Seat]:[])];let next:MultiState;if(action==='offer'){const accepted=automatic.filter(seat=>shouldAcceptMultiDraw(state,seat));next=offerMultiDraw(state,mySeat,accepted);const declined=automatic.find(seat=>!shouldAcceptMultiDraw(state,seat));if(declined!==undefined)next=rejectMultiDraw(next,declined)}else next=action==='accept'?acceptMultiDraw(state,mySeat):rejectMultiDraw(state,mySeat);void broadcastState(next);if(action==='reject')resumeAutomatedTurn(next,room)}else void send({kind:'draw-action',from:user.userId,action})}
  const leaveRoom=async(notify=true)=>{
    const current=roomRef.current
    if(notify&&hostRef.current&&current)await send({kind:'host-left',from:user.userId})
    if(channelRef.current){await channelRef.current.untrack?.();await supabase.removeChannel(channelRef.current);channelRef.current=null}
    for(const id of [...peerRef.current.keys()])closePeer(id)
    hostRef.current=false;roomRef.current=null;stateRef.current=null;setChatMessages([]);setChatDraft('');setLastMoveSquares(null);setRoom(null);setPlayers([]);setState(null);setMySeat(null);mySeatRef.current=null;setSelected(null);setLegal([]);setPendingPromotion(null);setScreen('home')
  }
  const cellSet=useMemo(()=>new Set(state?.cells??[]),[state?.cells])
  const boardSector=(x:number,y:number)=>{
    if(!state||room?.capacity!==3)return 0
    const edgeDistances=[y,(state.size-1-x-y)/Math.SQRT2,x]
    return edgeDistances.indexOf(Math.min(...edgeDistances))
  }
  const boardRows=useMemo(()=>{if(!state)return[];const rows:Array<Array<{x:number;y:number}>>=[];for(let y=0;y<state.size;y++){const row=[];for(let x=0;x<state.size;x++)if(cellSet.has(x+','+y))row.push({x,y});rows.push(row)}return rows},[state?.size,cellSet])
  const checkedSeat=state?.turn??null
  const checkingPieces=useMemo(()=>state&&checkedSeat!==null?getCheckingPieces(state,checkedSeat):[],[state,checkedSeat])
  const kingInCheck=!!state&&checkedSeat!==null&&isKingInCheck(state,checkedSeat)
  const currentTurnName=checkedSeat===null?'':checkedSeat===moisesSeat?'Moisés':players.find(p=>p.seat===checkedSeat)?.name||'Jugador'
  const canStart=!!room&&room.hostId===user.userId&&room.players.length+(room.includeMoises?1:0)===room.capacity&&room.players.every(p=>p.online)&&!room.started

  return <section className="chess-multiplayer">
    <div className="row" style={{alignItems:'center',gap:10,marginBottom:16}}><button className="btn sm" onClick={()=>screen==='home'?onExit():void leaveRoom()}>← Volver</button><span className="chess-kicker">AJEDREZ · MULTIPLAYER</span></div>
    {!profileReady&&<div className="panel"><h2>Tu perfil de ajedrez</h2><p className="hint">Completá tu apodo y elegí una fotografía antes de entrar a las salas.</p><div className="row" style={{alignItems:'center',gap:12}}>{profile.avatarUrl?<img src={profile.avatarUrl} alt="Tu fotografía" style={{width:58,height:58,borderRadius:'50%',objectFit:'cover'}}/>:<span className="games-page-art chess-art">♟</span>}<label className="btn sm" style={{cursor:'pointer'}}>{profilePhotoSaving?'Subiendo…':'Elegir fotografía'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={profilePhotoSaving} style={{display:'none'}} onChange={e=>{const file=e.target.files?.[0];if(file)void uploadProfilePhoto(file);e.currentTarget.value=''}}/></label></div><label className="lbl">Apodo</label><input className="field" value={profileNameDraft} maxLength={20} onChange={e=>setProfileNameDraft(e.target.value)} placeholder="Tu apodo de ajedrez"/><p className="hint">Partidas: {profileStats.games} · Victorias: {profileStats.wins} · Derrotas: {profileStats.losses} · Victorias contra Moisés: {profileStats.moisesWins}</p><button className="btn primary" disabled={profileNameDraft.trim().length<2||profileNameDraft.trim().length>20} onClick={()=>void saveChessProfile()}>Guardar perfil y continuar</button></div>}
    {profileReady&&screen==='home'&&<><div className="panel"><h2>Multiplayer</h2><p className="hint">Creá una sala privada con código o uníte a una partida existente. El anfitrión mantiene la autoridad del tablero.</p><div className="row" style={{gap:10,flexWrap:'wrap'}}><button className="btn primary" onClick={()=>setScreen('create')}>Crear sala</button><button className="btn" onClick={()=>setScreen('join')}>Unirse a una sala</button></div></div><div className="panel multi-ranking"><h3>Top multiplayer</h3>{multiRanking.length?multiRanking.map((p,i)=><div className="multi-ranking-row" key={p.name+'-'+i}><b>{i+1}.</b>{p.avatar?<img src={p.avatar} alt=""/>:<span className="multi-chat-avatar">{p.name.slice(0,1)}</span>}<strong>{p.name}</strong><small>{p.wins} victorias · {p.games} partidas</small></div>):<p className="hint">Todavía no hay estadísticas multijugador disponibles.</p>}</div></>}
    {profileReady&&screen==='create'&&<div className="panel"><h2>Crear sala</h2><label className="lbl">Nombre de la sala</label><input className="field" value={roomName} maxLength={36} onChange={e=>{setRoomName(e.target.value);setConfigSaved(false)}}/><label className="lbl">Cantidad de jugadores</label><select className="field" value={capacity} onChange={e=>{const next=Number(e.target.value) as VariantPlayers;setCapacity(next);setBotCount(v=>Math.min(v,next-1-(includeMoises?1:0)));setConfigSaved(false)}}>{[3,4,5,6].map(n=><option key={n} value={n}>{n} jugadores</option>)}</select><label className="switch"><span>Incluir a Moisés<br/><small className="hint">Moisés ocupa un lugar de la sala.</small></span><input type="checkbox" checked={includeMoises} onChange={e=>{setIncludeMoises(e.target.checked);setBotCount(v=>Math.min(v,capacity-1-(e.target.checked?1:0)));setConfigSaved(false)}}/></label><label className="lbl">Jugadores bot de relleno</label><select className="field" value={botCount} onChange={e=>{setBotCount(Number(e.target.value));setConfigSaved(false)}}>{Array.from({length:capacity-(includeMoises?1:0)},(_,i)=><option key={i} value={i}>{i===0?'Sin bots':i+' bot'+(i===1?'':'s')}</option>)}</select><p className="hint">Los bots ocupan lugares de la sala y juegan automáticamente con una estrategia estándar.</p><div className="row" style={{gap:8,flexWrap:'wrap'}}><button className="btn" onClick={saveRoomConfig}>Guardar configuración</button><button className="btn primary" disabled={!configSaved} onClick={createRoom}>Crear sala</button></div></div>}
    {profileReady&&screen==='join'&&<div className="panel"><h2>Unirse a una sala</h2><label className="lbl">Código de seis letras</label><input className="field" autoCapitalize="characters" maxLength={6} value={joinCode} onChange={e=>setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z]/g,''))} placeholder="ABCDEF"/><button className="btn primary" onClick={joinRoom}>Buscar sala</button></div>}
    {profileReady&&screen==='waiting'&&room&&<div className="panel"><h2>{room.name}</h2><p className="hint">Código de sala</p><div className="row" style={{alignItems:'center',gap:10}}><strong style={{fontSize:26,letterSpacing:5}}>{room.code}</strong><button className="btn sm" onClick={()=>{void navigator.clipboard.writeText(room.code);toast('info','Código copiado.')}}>Copiar código</button></div><p className="hint">{room.players.length+(room.includeMoises?1:0)} / {room.capacity} lugares ocupados</p><div className="grid2">{room.players.map(p=><div className="panel" key={p.userId}><div className="row" style={{alignItems:'center',gap:9}}>{p.avatarUrl?<img src={p.avatarUrl} alt="" style={{width:40,height:40,borderRadius:'50%',objectFit:'cover'}}/>:<span className="games-page-art">{p.bot?'🤖':'♟'}</span>}<div><b>{p.name}</b><small className="hint" style={{display:'block'}}>{p.bot?'Bot automático':p.host?'Anfitrión':seatNames[p.seat]||'Jugador'} · {p.bot?'Listo':p.online?'Conectado':'Desconectado'}</small></div>{room.hostId===user.userId&&!p.online&&!p.host&&!p.bot&&<button className="btn sm" onClick={()=>removeOfflinePlayer(p.userId)}>Quitar</button>}</div></div>)}{room.includeMoises&&<div className="panel"><div className="row" style={{alignItems:'center',gap:9}}><img src={import.meta.env.BASE_URL+'brand/moises.svg'} alt="" style={{width:40,height:40}}/><b>Moisés</b></div></div>}{Array.from({length:Math.max(0,room.capacity-room.players.length-(room.includeMoises?1:0))},(_,i)=><div className="panel hint" key={'empty'+i}>Espacio disponible</div>)}</div>{room.hostId===user.userId?<button className="btn primary" disabled={!canStart} onClick={startGame}>Iniciar juego</button>:<p className="hint">Esperando a que el anfitrión inicie la partida…</p>}</div>}
    {profileReady&&screen==='game'&&state&&room&&<div className="panel multi-game-panel"><div className="row multi-game-topline" style={{justifyContent:'space-between',alignItems:'center'}}><div><h2>{room.name}</h2><p className="hint">{state.drawn?'Tablas · '+(state.drawReason||'Partida empatada'):state.winner===null?'Partida en curso':'Ganador: '+(players.find(p=>p.seat===state.winner)?.name||'Moisés')}</p></div><button className="btn sm" onClick={()=>void leaveRoom()}>Salir</button></div><div className={'multi-turn-banner '+(state.winner===null&&!state.drawn&&state.turn===mySeat?'is-your-turn':'')} role="status" aria-live="polite" style={{'--turn-seat-color':state.turn===null?'#9aa9b8':['#ff4057','#438cff','#20c66b','#ffad32','#c16bff','#16c6df'][state.turn]} as React.CSSProperties}><span className="multi-turn-pulse"/><div className="multi-turn-player-line">{(state.turn===moisesSeat?import.meta.env.BASE_URL+'brand/moises.svg':players.find(p=>p.seat===state.turn)?.avatarUrl)&&<img className="multi-turn-avatar" src={state.turn===moisesSeat?import.meta.env.BASE_URL+'brand/moises.svg':players.find(p=>p.seat===state.turn)?.avatarUrl||''} alt=""/>}<small>{state.drawn?'TABLAS':state.winner!==null?'PARTIDA FINALIZADA':state.turn===mySeat?'¡ES TU TURNO!':'TURNO ACTUAL'}</small><strong>{state.drawn?'Partida empatada':state.winner!==null?'Ganador: '+(players.find(p=>p.seat===state.winner)?.name||'Moisés'):state.turn===moisesSeat?'Moisés':players.find(p=>p.seat===state.turn)?.name||'Jugador'}</strong><span>{state.drawn?'Todos acordaron terminar en tablas.':state.winner!==null?'La partida terminó.':state.turn===mySeat?'Mové una de tus piezas para continuar.':players.find(p=>p.seat===state.turn)?.bot?'El bot está pensando su movimiento…':state.turn===moisesSeat?'Moisés está calculando…':'Esperando el movimiento del jugador.'}</span></div></div>{kingInCheck&&<div className="multi-check-alert" role="alert" aria-live="assertive" style={{margin:'10px 0',padding:'10px 14px',borderRadius:10,background:'#7f1d1d',border:'1px solid #ef4444',color:'#fff',fontWeight:800}}>♟ ¡JAQUE! Están atacando al rey de {currentTurnName}. La pieza atacante está marcada con <b>!</b>.</div>}{state.lastMoveQuality==='brilliant'&&<div className="multi-brilliant-alert" role="status" aria-live="polite" style={{margin:'8px 0',padding:'9px 13px',borderRadius:10,background:'#59420b',border:'1px solid #facc15',color:'#fff4bf',fontWeight:800}}>✦ ¡MOVIMIENTO BRILLANTE! Se destacó la jugada táctica.</div>}<div className="row multi-draw-actions" style={{gap:8,flexWrap:'wrap',margin:'10px 0'}}>{state.winner===null&&!state.drawn&&<>{state.drawOffer===null?<button className="btn multi-offer-draw" disabled={mySeat===null||state.turn!==mySeat} onClick={()=>drawAction('offer')}>♟ Ofrecer tablas</button>:mySeat!==null&&state.drawOffer!==mySeat&&!(state.drawVotes||[]).includes(mySeat)?<><button className="btn multi-offer-draw accept" onClick={()=>drawAction('accept')}>Aceptar tablas</button><button className="btn sm danger" onClick={()=>drawAction('reject')}>Rechazar y continuar</button></>:<span className="hint">Propuesta de tablas: {(state.drawVotes||[]).length} de {state.seats.filter(s=>!state.eliminated.includes(s)).length} aceptaron. Si alguien rechaza, la partida continúa.</span>}</>}</div>{pendingPromotion&&<div className="panel multi-promotion-panel" role="dialog" aria-modal="true" aria-label="Elegir promoción del peón"><h3>¿En qué pieza querés convertir tu peón?</h3><div className="row" style={{gap:8,flexWrap:'wrap'}}>{(['queen','rook','bishop','knight'] as const).map(kind=><button className="btn" key={kind} onClick={()=>choosePromotion(kind)}>{({queen:'♛ Dama',rook:'♜ Torre',bishop:'♝ Alfil',knight:'♞ Caballo'})[kind]}</button>)}</div></div>}<div className="row multi-player-roster" style={{gap:8,flexWrap:'wrap'}}>{players.map(p=><div className={'row multi-player-chip '+(state.turn===p.seat?'is-active':'')} key={p.userId} style={{alignItems:'center',gap:5,borderRadius:12,padding:6,'--seat-color':['#ff4057','#438cff','#20c66b','#ffad32','#c16bff','#16c6df'][p.seat]} as React.CSSProperties}>{p.avatarUrl?<img src={p.avatarUrl} alt="" style={{width:26,height:26,borderRadius:'50%'}}/>:<span>{p.bot?'🤖':'♟'}</span>}<small>{p.name}{state.drawnSeats?.includes(p.seat)?' · TABLAS':state.eliminated.includes(p.seat)?' · ELIMINADO':state.turn===p.seat?' · TURNO':''}</small></div>)}{room.includeMoises&&<div className={'row multi-player-chip '+(state.turn===moisesSeat?'is-active':'')} style={{alignItems:'center',gap:5,borderRadius:12,padding:6,'--seat-color':['#ff4057','#438cff','#20c66b','#ffad32','#c16bff','#16c6df'][moisesSeat??0]} as React.CSSProperties}><img src={import.meta.env.BASE_URL+'brand/moises.svg'} alt="" style={{width:26,height:26}}/><small>Moisés{state.turn===moisesSeat?' · TURNO':''}</small></div>}</div><section className="multi-chat" aria-label="Chat general de la partida"><header><strong>Chat general</strong><small>{chatMessages.length} mensajes</small></header><div className="multi-chat-messages" aria-live="polite" ref={chatMessagesRef}>{chatMessages.slice(-60).map(msg=><article className="multi-chat-message" key={msg.id}><span className="multi-chat-avatar">{msg.avatarUrl?<img src={msg.avatarUrl} alt=""/>:msg.name.slice(0,1).toUpperCase()}</span><div><b style={{color:msg.seat===null?'var(--text)': ['#ff6578','#69a7ff','#50d68a','#ffc16b','#c18cff','#50d9e8'][msg.seat]}}>{msg.name}</b><p>{msg.message}</p></div></article>)}</div><form className="multi-chat-compose" onSubmit={e=>{e.preventDefault();sendChatMessage()}}><input value={chatDraft} maxLength={500} onChange={e=>setChatDraft(e.target.value)} placeholder="Escribí un mensaje…" aria-label="Mensaje del chat"/><button className="btn sm primary" type="submit" disabled={!chatDraft.trim()}>Enviar</button></form></section><div className="multi-board-stage" style={{overflowX:'visible',marginTop:14,width:'100%',display:'flex',justifyContent:'center',minWidth:0}}>{multiLaser&&<svg className="multi-laser-overlay" viewBox={`0 0 ${multiLaser.width} ${multiLaser.height}`} preserveAspectRatio="none"><line x1={multiLaser.x1} y1={multiLaser.y1} x2={multiLaser.x2} y2={multiLaser.y2}/></svg>}<div className={room.capacity===3?'multi-three-square-board':'multi-square-board'} style={room.capacity===3?{display:'flex',flexDirection:'column',alignItems:'center',minWidth:0,width:'min(100%,1000px)',maxWidth:1000,padding:'12px 0',overflow:'visible'}:{display:'grid',gridTemplateColumns:'repeat('+state.size+',minmax(0,1fr))',width:'min(100%, 1000px)',minWidth:0,gap:0,background:'transparent',padding:0,border:'1px solid var(--border)',borderRadius:8,overflow:'hidden'}}>{state.pieces.slice(0,0).map(()=>null)}{room.capacity===3?boardRows.map((row,y)=><div className="three-square-row" key={'three-row-'+y} style={{width:((row.length/state.size)*100)+'%'}}>{row.map(cell=>{const p=state.pieces.find(q=>q.x===cell.x&&q.y===cell.y);const active=!!selected&&selected.x===cell.x&&selected.y===cell.y;const target=legal.some(q=>q.x===cell.x&&q.y===cell.y);const shade=(cell.x+cell.y)%2===0;return <button key={cell.x+','+cell.y} className={"three-square-cell "+(lastMoveSquares&&lastMoveSquares.to.x===cell.x&&lastMoveSquares.to.y===cell.y?"multi-square-last-to":lastMoveSquares&&lastMoveSquares.from.x===cell.x&&lastMoveSquares.from.y===cell.y?"multi-square-last-from":"")} data-multi-square={cell.x+','+cell.y} aria-label={p?glyph[p.kind]+' '+seatNames[p.seat]:cell.x+','+cell.y} onClick={()=>selectCell(cell)} style={{position:'relative',background:lastMoveSquares&&lastMoveSquares.to.x===cell.x&&lastMoveSquares.to.y===cell.y?'#62c887':lastMoveSquares&&lastMoveSquares.from.x===cell.x&&lastMoveSquares.from.y===cell.y?'#e8bd55':active?'#e8bd55':target?'#76b88a':([['#f0d4d1','#c67b78'],['#dce8d4','#819c76'],['#d8e3f3','#829bc2']][boardSector(cell.x,cell.y)][shade?0:1]),color:p?['#ff4057','#20c66b','#438cff','#ffad32','#c16bff','#16c6df'][p.seat]:'#263442',WebkitTextStroke:p?'0.7px rgba(0,0,0,.72)':undefined,textShadow:p?'0 1px 3px rgba(0,0,0,.85), 0 0 7px currentColor':undefined,boxShadow:p?'inset 0 0 0 2px currentColor, inset 0 0 10px rgba(255,255,255,.18)':undefined}}>{p?glyph[p.kind]:''}{p&&checkingPieces.some(q=>q.x===cell.x&&q.y===cell.y)&&<span style={{position:'absolute',top:1,right:2,fontSize:12,lineHeight:1,color:'#fff',background:'#e11d48',borderRadius:'50%',width:'1.15em',height:'1.15em',display:'grid',placeItems:'center',fontWeight:900,textShadow:'none',WebkitTextStroke:0,boxShadow:'0 0 0 1px #fff'}}>!</span>}{state.lastMoveQuality==='brilliant'&&state.lastMove?.to.x===cell.x&&state.lastMove?.to.y===cell.y&&<span style={{position:'absolute',bottom:0,left:1,fontSize:12,color:'#ffd54a',textShadow:'0 1px 2px #111'}}>✦</span>}</button>})}</div>):boardRows.flatMap((row,y)=>Array.from({length:state.size},(_,x)=>{const c={x,y},valid=cellSet.has(x+','+y),p=state.pieces.find(q=>q.x===x&&q.y===y);return valid?<button key={x+','+y} className={lastMoveSquares&&lastMoveSquares.to.x===x&&lastMoveSquares.to.y===y?"multi-square-last-to":lastMoveSquares&&lastMoveSquares.from.x===x&&lastMoveSquares.from.y===y?"multi-square-last-from":""} data-multi-square={x+','+y} aria-label={p?glyph[p.kind]+' '+seatNames[p.seat]:x+','+y} onClick={()=>selectCell(c)} style={{aspectRatio:'1',minWidth:0,padding:0,border:'0.5px solid rgba(45,57,70,.7)',boxSizing:'border-box',position:'relative',background:lastMoveSquares&&lastMoveSquares.to.x===x&&lastMoveSquares.to.y===y?'#62c887':lastMoveSquares&&lastMoveSquares.from.x===x&&lastMoveSquares.from.y===y?'#e8bd55':selected&&selected.x===x&&selected.y===y?'#e8bd55':legal.some(q=>q.x===x&&q.y===y)?'#76b88a':(x+y)%2?'#9aa9b8':'#e2e7ec',color:p?['#ff4057','#438cff','#20c66b','#ffad32','#c16bff','#16c6df'][p.seat]:'#263442',WebkitTextStroke:p?'0.7px rgba(0,0,0,.72)':undefined,textShadow:p?'0 1px 3px rgba(0,0,0,.85), 0 0 7px currentColor':undefined,boxShadow:p?'inset 0 0 0 2px currentColor, inset 0 0 10px rgba(255,255,255,.18)':undefined,fontSize:'clamp(17px,2.1vw,27px)',fontWeight:800,cursor:'pointer'}}>{p?glyph[p.kind]:''}{p&&checkingPieces.some(q=>q.x===x&&q.y===y)&&<span style={{position:'absolute',top:1,right:2,fontSize:'clamp(10px,1.15vw,15px)',lineHeight:1,color:'#fff',background:'#e11d48',borderRadius:'50%',width:'1.15em',height:'1.15em',display:'grid',placeItems:'center',fontWeight:900,textShadow:'none',WebkitTextStroke:0,boxShadow:'0 0 0 1px #fff'}}>!</span>}{state.lastMoveQuality==='brilliant'&&state.lastMove?.to.x===x&&state.lastMove?.to.y===y&&<span style={{position:'absolute',bottom:0,left:1,fontSize:'clamp(8px,1vw,12px)',color:'#ffd54a',textShadow:'0 1px 2px #111'}}>✦</span>}</button>:<span key={x+','+y} style={{aspectRatio:'1'}}/>}))}</div></div><div className="multi-board-caption" aria-hidden="true"/></div>}
  </section>
}
