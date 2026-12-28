import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { MoisesEngine } from '../games/chess/MoisesEngine'
import { RemoteEngine } from '../voice/engine'
import { supabase } from '../lib/supabase'
import { useAuth } from '../store/auth'
import { useUi } from '../store/ui'

type Move = { from:string; to:string; san:string; fen:string; color:string }
type AnalysisEntry = { index:number; color:string; san:string; from:string; to:string; best:boolean; score:string|null; repeated:boolean }
type GameRow = { id:string; conversation_id?:string|null; created_at:string; updated_at:string; fen:string; pgn:string; moves:Move[]; status:'active'|'completed'|'abandoned'; result:string|null; is_test?:boolean; is_admin_win?:boolean }
const FILES='abcdefgh'
const moisesElo=(wins:number,losses:number,draws:number)=>Math.round(1200+16*(wins-losses))
const GLYPHS:Record<string,string>={wk:'♔',wq:'♕',wr:'♖',wb:'♗',wn:'♘',wp:'♙',bk:'♚',bq:'♛',br:'♜',bb:'♝',bn:'♞',bp:'♟'}
const piece=(p:any)=>p?GLYPHS[p.color+p.type]: ''
const LOCAL_NICKNAME_KEY=(userId:string)=>'cutreal.chess.nickname.'+userId
const LOCAL_GAMES_KEY=(userId:string)=>'cutreal.chess.games.'+userId
const CHESS_PIECE_VALUES:Record<string,number>={p:1,n:3,b:3,r:5,q:9}
const isBrilliantChessMove=(move:any)=>!!(move?.promotion||(move?.captured&&(CHESS_PIECE_VALUES[String(move.captured)]??0)>=5&&(CHESS_PIECE_VALUES[String(move.piece)]??0)<=3))
function readLocalGames(userId:string):GameRow[]{try{return JSON.parse(localStorage.getItem(LOCAL_GAMES_KEY(userId))||'[]') as GameRow[]}catch{return []}}
function writeLocalGames(userId:string,games:GameRow[]){try{localStorage.setItem(LOCAL_GAMES_KEY(userId),JSON.stringify(games))}catch{}}
export function ChessGame({conversationId: _conversationId,onExit,onNewGame,onBackToChats}:{conversationId?:string;onExit:()=>void;onNewGame:()=>void;onBackToChats?:()=>void}){
 const user=useAuth(s=>s.me)!
 const toast=useUi(s=>s.toast)
 const chessVoiceEnabled=useAuth(s=>s.voice.chess_voice_enabled??false)
 const opponent='moises' as const
  const opponentName='Moisés'
  const opponentAsset='moises.svg'
  const [game,setGame]=useState<any>(null),[row,setRow]=useState<GameRow|null>(null),[ready,setReady]=useState(false),[selected,setSelected]=useState<string|null>(null),[targets,setTargets]=useState<string[]>([]),[busy,setBusy]=useState(false),[face,setFace]=useState<'think'|'calm'|'mad'>('calm'),[setup,setSetup]=useState(false),[status,setStatus]=useState('Moisés está observando el tablero.')
 const pendingCloudInsert=useRef<Map<string,Promise<GameRow>>>(new Map()), persistQueue=useRef<Promise<void>>(Promise.resolve()), engine=useRef<MoisesEngine|null>(null), adminEngine=useRef<MoisesEngine|null>(null), autoPilotRef=useRef(false), dragRef=useRef<{x:number;y:number;left:number;top:number}|null>(null), chess=useRef<any>(null),rowRef=useRef<GameRow|null>(null),wrapRef=useRef<HTMLDivElement|null>(null),avatarRef=useRef<HTMLImageElement|null>(null),laserTimer=useRef<number|null>(null),moveAnimTimer=useRef<number|null>(null),engineReady=useRef(false),audioContext=useRef<AudioContext|null>(null),moisesVoice=useRef<RemoteEngine|null>(null)

 
 useEffect(()=>{rowRef.current=row},[row]);
 useEffect(()=>()=>{moisesVoice.current?.stop();moisesVoice.current=null},[]);
 function announceMoises(message:string){
  setStatus(message);
  const voice=useAuth.getState().voice;
  if(user.role!=='owner'||!voice.chess_voice_enabled)return;
  const speaker=moisesVoice.current??(moisesVoice.current=new RemoteEngine());
  void speaker.speak(message,voice.rate??1,'Charon').catch(error=>console.warn('[Moisés] No se pudo reproducir la voz:',error));
 }
 async function toggleMoisesVoice(enabled:boolean){
  const voice={...useAuth.getState().voice,chess_voice_enabled:enabled};
  try{await useAuth.getState().saveSettings({voice});if(!enabled)moisesVoice.current?.stop();toast('info',enabled?'Voz grave de Moisés activada y sincronizada con tu cuenta.':'Voz de Moisés desactivada en tu cuenta.');}
  catch(error){toast('error',(error as Error).message||'No se pudo guardar la preferencia de voz.');}
 }
 const [profileAvatar,setProfileAvatar]=useState<string|null>(null),[profileSaved,setProfileSaved]=useState(false),[avatarUploading,setAvatarUploading]=useState(false)
 const [loading,setLoading]=useState(true),[nickname,setNickname]=useState(''),[savedGames,setSavedGames]=useState<GameRow[]>([]),[stats,setStats]=useState({wins:9,losses:0,draws:6}),[playerStats,setPlayerStats]=useState({wins:0,losses:0,draws:0,games:0}),[leaderboard,setLeaderboard]=useState<Array<{player_name:string;avatar_url:string|null;wins:number;losses:number;draws:number;games:number;elo_rating:number;moises_wins:number}>>([]),[autoPilot,setAutoPilot]=useState(false),[botMoves,setBotMoves]=useState<string[]>([]),[panelPos,setPanelPos]=useState({x:0,y:0}),[panelReady,setPanelReady]=useState(false),[panelVisible,setPanelVisible]=useState(true),[panelMinimized,setPanelMinimized]=useState(false),[chaosMode,setChaosMode]=useState(false),[promotionPending,setPromotionPending]=useState<{from:string;to:string}|null>(null),[brilliantSquare,setBrilliantSquare]=useState<string|null>(null),[leaderboardOpen,setLeaderboardOpen]=useState(false),[laser,setLaser]=useState<{width:number;height:number;x1:number;y1:number;x2:number;y2:number;x3:number;y3:number;key:number}|null>(null),[lastMoveAnim,setLastMoveAnim]=useState<{from:string;to:string;glyph:string;color:'w'|'b';key:number}|null>(null),[elapsedSeconds,setElapsedSeconds]=useState(0),[analysisOpen,setAnalysisOpen]=useState(false),[analysis,setAnalysis]=useState<AnalysisEntry[]>([]),[analysisBusy,setAnalysisBusy]=useState(false),[analysisProgress,setAnalysisProgress]=useState(0),[reviewMoveIndex,setReviewMoveIndex]=useState(-1)
 useEffect(()=>{const refreshProfile=()=>{try{const p=JSON.parse(localStorage.getItem('cutreal.chess.profile.'+user.userId)||'{}');if(p.nickname){setNickname(p.nickname);setProfileSaved(p.nickname.length>=2&&!p.nickname.startsWith('Jugador-'))}setProfileAvatar(p.avatarUrl??null)}catch{}};window.addEventListener('cutreal:chess-profile-updated',refreshProfile);return()=>window.removeEventListener('cutreal:chess-profile-updated',refreshProfile)},[user.userId])
 useEffect(()=>{if(!row?.created_at){setElapsedSeconds(0);return}const startedAt=new Date(row.created_at).getTime();const update=()=>setElapsedSeconds(Math.max(0,Math.floor((Date.now()-startedAt)/1000)));update();if(row.status!=='active')return;const timer=window.setInterval(update,1000);return()=>window.clearInterval(timer)},[row?.id,row?.created_at,row?.status])
 useEffect(()=>{let live=true;const localName=localStorage.getItem(LOCAL_NICKNAME_KEY(user.userId))||'';if(localName)setNickname(localName);const localGames=readLocalGames(user.userId);setSavedGames(localGames);(async()=>{try{const {data:profile}=await supabase.from('cr_chess_player_stats').select('display_name,avatar_url').eq('user_id',user.userId).maybeSingle();if(!live)return;if(profile?.display_name){setNickname(profile.display_name);localStorage.setItem(LOCAL_NICKNAME_KEY(user.userId),profile.display_name);setProfileSaved(profile.display_name.trim().length>=2&&profile.display_name.trim().length<=20&&!profile.display_name.startsWith('Jugador-'))}setProfileAvatar(profile?.avatar_url??user.avatar_url??null);try{localStorage.setItem('cutreal.chess.profile.'+user.userId,JSON.stringify({nickname:profile?.display_name??localName,avatarUrl:profile?.avatar_url??user.avatar_url??null}))}catch{}const {data:allGames}=await supabase.from('cr_chess_games').select('id,created_at,updated_at,pgn,status,result,is_test,is_admin_win,fen,moves').eq('user_id',user.userId).eq('is_test',false).eq('is_admin_win',false).order('updated_at',{ascending:false});if(live&&allGames){const merged=allGames as GameRow[];setSavedGames(merged);writeLocalGames(user.userId,merged)}void refreshGlobalStats()}catch(error){console.warn('[ChessGame] Modo local: no se pudo sincronizar el perfil o las partidas.',error)}finally{if(live){setSetup(true);setLoading(false)}}})();return()=>{live=false}} ,[])
 useEffect(()=>{
  if(chaosMode)return;
  let live=true;
  const client=new MoisesEngine(`${import.meta.env.BASE_URL}engine/stockfish-19-single.js`);
  engine.current=client;engineReady.current=false;
  setStatus(opponentName+' está preparando el motor de ajedrez…');
  void client.start().then(()=>{
   if(!live)return;
   engineReady.current=true;
   setStatus('Moisés: «Por fin llegaste. No te prometo una partida fácil…»');
  }).catch(error=>{
   if(!live)return;
   console.error('['+opponentName+'] No se pudo iniciar el motor de ajedrez:',error);
   setStatus('No se pudo iniciar el motor local. Volvé a intentar.');
  });
  return()=>{
   live=false;client.destroy();engineReady.current=false;
   if(engine.current===client)engine.current=null;
   if(adminEngine.current){adminEngine.current.destroy();adminEngine.current=null}
  };
 },[chaosMode]);
 async function getEngine(){
  if(!engine.current)engine.current=new MoisesEngine(`${import.meta.env.BASE_URL}engine/stockfish-19-single.js`);
  await engine.current.start();engineReady.current=true;return engine.current;
 }
 const board=useMemo(()=>{if(!game)return[];const b=game.board();return b.flatMap((r:any[],ri:number)=>r.map((p:any,ci:number)=>({sq:FILES[ci]+(8-ri),p,light:(ri+ci)%2===0})))},[game, row?.fen, busy]);
 const reviewPosition=analysisOpen?new Chess(reviewMoveIndex>=0?row?.moves?.[reviewMoveIndex]?.fen??new Chess().fen():new Chess().fen()):null;
 const reviewSquares=reviewPosition?.board()??[];const inCheck=!!game&&game.isCheck();const checkAttackers=useMemo(()=>{if(!game||!game.isCheck())return[];const side=game.turn();const king=board.find((cell:any)=>cell.p?.type==='k'&&cell.p.color===side);return king?game.attackers(king.sq,side==='w'?'b':'w'):[]},[game,board]);const durationLabel=`${String(Math.floor(elapsedSeconds/3600)).padStart(2,'0')}:${String(Math.floor((elapsedSeconds%3600)/60)).padStart(2,'0')}:${String(elapsedSeconds%60).padStart(2,'0')}`;const canCastleShort=!!game&&game.turn()==='w'&&game.moves({square:'e1',verbose:true}).some((m:any)=>String(m.flags).includes('k'));const canCastleLong=!!game&&game.turn()==='w'&&game.moves({square:'e1',verbose:true}).some((m:any)=>String(m.flags).includes('q'))
 async function refreshGlobalStats(){const [globalResult,leaderboardResult,ownGamesResult]=await Promise.all([supabase.from('cr_chess_global_stats').select('moises_wins,moises_losses,draws').eq('id',true).maybeSingle(),supabase.from('cr_chess_leaderboard').select('player_name,avatar_url,wins,losses,draws,games,elo_rating,moises_wins').order('moises_wins',{ascending:false}).order('elo_rating',{ascending:false}).order('wins',{ascending:false}).limit(10),supabase.from('cr_chess_games').select('result').eq('user_id',user.userId).eq('status','completed').eq('is_test',false).eq('is_admin_win',false)]);if(!globalResult.error&&globalResult.data)setStats({wins:Number(globalResult.data.moises_wins??0),losses:Number(globalResult.data.moises_losses??0),draws:Number(globalResult.data.draws??0)});if(!leaderboardResult.error&&leaderboardResult.data)setLeaderboard(leaderboardResult.data.filter((r:any)=>{const name=String(r.player_name??'').trim();return name.length>=2&&name.length<=20&&!name.startsWith('Jugador-')}).map((r:any)=>({player_name:String(r.player_name).trim(),avatar_url:r.avatar_url??null,wins:Number(r.wins??0),losses:Number(r.losses??0),draws:Number(r.draws??0),games:Number(r.games??0),elo_rating:Number(r.elo_rating??1200),moises_wins:Number(r.moises_wins??0)})));if(!ownGamesResult.error){const results=(ownGamesResult.data??[]).map((r:any)=>r.result);setPlayerStats({wins:results.filter((v:string)=>v==='white').length,losses:results.filter((v:string)=>v==='black'||v==='resigned').length,draws:results.filter((v:string)=>v==='draw').length,games:results.length})}}
 async function persist(c:any,moves:Move[],statusValue=row?.status??'active',result=row?.result??null,isTestValue=row?.is_test??false,isAdminWin=row?.is_admin_win??false){
  const baseRow=rowRef.current??row;if(!baseRow)return;
  const operation=persistQueue.current.then(async()=>{
  const fen=c.fen(),pgn='[Opponent "Moisés"]\\n'+(chaosMode?'[Mode "Locura"]\\n':'')+c.pgn(),updated_at=new Date().toISOString();
  const patch={fen,pgn,moves,status:statusValue,result,is_test:isTestValue,is_admin_win:isAdminWin,updated_at,ended_at:statusValue==='active'?null:updated_at};
  let target=baseRow;
  if(target.id.startsWith('local-')){
   const pending=pendingCloudInsert.current.get(target.id);
   if(pending){try{const cloud=await pending;target=cloud;pendingCloudInsert.current.delete(baseRow.id)}catch(error){console.warn('[ChessGame] La partida seguirá en el dispositivo; no se pudo sincronizar.',error)}}
  }
  if(target.id.startsWith('local-')){
   const updated={...target,...patch};
   const local=readLocalGames(user.userId).filter(g=>g.id!==baseRow.id&&g.id!==target.id);
   writeLocalGames(user.userId,[updated,...local]);rowRef.current=updated;
   setSavedGames(v=>[updated,...v.filter(g=>g.id!==baseRow.id&&g.id!==target.id)]);
   setRow(updated);return;
  }
  try{
   const {data,error}=await supabase.from('cr_chess_games').update(patch).eq('id',target.id).eq('user_id',user.userId).select('*').single();
   if(error)throw error;
   const saved={...target,...(data??patch)} as GameRow;
   const local=readLocalGames(user.userId).filter(g=>g.id!==baseRow.id&&g.id!==target.id);
   writeLocalGames(user.userId,[saved,...local]);rowRef.current=saved;
   setSavedGames(v=>[saved,...v.filter(g=>g.id!==baseRow.id&&g.id!==target.id)]);
   setRow(v=>!v||v.id===baseRow.id||v.id===target.id?saved:v);
  }catch(error){
   console.error('[ChessGame] No se pudo sincronizar el resultado; se conserva localmente.',error);
   const localRow={...target,...patch,id:target.id.startsWith('local-')?target.id:'local-'+target.id};
   writeLocalGames(user.userId,[localRow,...readLocalGames(user.userId).filter(g=>g.id!==baseRow.id&&g.id!==target.id)]);
   rowRef.current=localRow;setSavedGames(v=>[localRow,...v.filter(g=>g.id!==baseRow.id&&g.id!==target.id)]);
   setRow(localRow);toast('info','Resultado guardado en este dispositivo; la sincronización se reintentará más tarde.');
  }
  });
  persistQueue.current=operation.then(()=>undefined,()=>undefined);
  await operation;
 }
 async function offerSinglePlayerDraw(){
  const current=chess.current??game
  if(!current||row?.status!=='active'||busy)return
  const values:Record<string,number>={p:1,n:3,b:3,r:5,q:9,k:0}
  const material={w:0,b:0}
  for(const rank of current.board())for(const p of rank)if(p)material[p.color as 'w'|'b']+=values[p.type]??0
  if(material.b-material.w>=2||current.isCheck()){
   setStatus('Moisés: «No voy a aceptar tablas con esta ventaja. Sigamos jugando.»')
   toast('info','Moisés rechazó las tablas porque considera que está mejor posicionado.')
   return
  }
  await finish('draw','Moisés aceptó las tablas. La partida terminó en empate.')
 }
 async function finish(result:'white'|'black'|'draw'|'resigned',message:string,movesOverride?:Move[],testMode=false,adminWin=false){
  const currentRow=rowRef.current??row;if(!currentRow||currentRow.status!=='active')return;
  rowRef.current={...currentRow,status:'completed',result};
  setRow(v=>v?{...v,status:'completed',result}:v);if(result==='black')announceMoises(message);else setStatus(message);
  await persist(chess.current,movesOverride??currentRow.moves,'completed',result,testMode||!!currentRow.is_test,adminWin||!!currentRow.is_admin_win);
  if(!testMode)await refreshGlobalStats();
  if(result==='white'&&!testMode){try{await useAuth.getState().saveSettings({appearance:'chess'});toast('info','¡Desbloqueaste la apariencia secreta de ajedrez!')}catch{toast('error','Ganaste, pero no se pudo guardar la apariencia desbloqueada.')}}
  setFace(result==='black'?'happy' as any:'calm');autoPilotRef.current=false;setAutoPilot(false);adminEngine.current?.destroy();adminEngine.current=null;window.dispatchEvent(new Event('cutreal:chess-updated'));
 }
 async function openGameAnalysis(){
  const moves=row?.moves??[];
  setAnalysisOpen(true);setAnalysis([]);setAnalysisBusy(true);setAnalysisProgress(0);setReviewMoveIndex(moves.length-1);
  if(!moves.length){setAnalysisBusy(false);return}
  const repetitions=new Map<string,number>();
  moves.forEach(m=>{const k=m.fen.split(' ').slice(0,4).join(' ');repetitions.set(k,(repetitions.get(k)??0)+1)});
  let client:MoisesEngine|null=null;
  const results:AnalysisEntry[]=[];
  try{
   if(chaosMode){
    moves.forEach((m,index)=>results.push({index,color:m.color,san:m.san,from:m.from,to:m.to,best:false,score:null,repeated:(repetitions.get(m.fen.split(' ').slice(0,4).join(' '))??0)>1}));
    setAnalysis(results);setAnalysisProgress(moves.length);return;
   }
   client=new MoisesEngine(`${import.meta.env.BASE_URL}engine/stockfish-19-single.js`,undefined,{searchDepth:12,hashSizeMb:64});
   await client.start();
   const replay=new Chess();
   for(let i=0;i<moves.length;i++){
    const m=moves[i];let score:string|null=null;
    client.onInfo(info=>{if(info.score!==undefined)score=info.score});
    const bestMove=await client.search(replay.fen());
    const promotion=m.san.match(/=([QRBN])/i)?.[1]?.toLowerCase()??'';
    const actual=m.from+m.to+promotion;
    results.push({index:i,color:m.color,san:m.san,from:m.from,to:m.to,best:bestMove===actual,score,repeated:(repetitions.get(m.fen.split(' ').slice(0,4).join(' '))??0)>1});
    setAnalysis([...results]);setAnalysisProgress(i+1);
    try{replay.move({from:m.from,to:m.to,promotion:promotion||'q'})}catch{replay.load(m.fen)}
   }
  }catch(error){console.error('[Análisis de partida] Error:',error);toast('error','El análisis se interrumpió. Se conservaron las jugadas ya revisadas.')}
  finally{client?.destroy();setAnalysisBusy(false)}
 }
 async function saveNickname(showConfirmation=false){
  const cleanNickname=nickname.trim().replace(/\s+/g,' ');
  if(cleanNickname.length<2||cleanNickname.length>20){toast('error','El apodo debe tener entre 2 y 20 caracteres.');return false}
  try{
   const {data,error}=await supabase.from('cr_chess_player_stats').upsert({user_id:user.userId,display_name:cleanNickname,avatar_url:(()=>{try{return JSON.parse(localStorage.getItem('cutreal.chess.profile.'+user.userId)||'{}').avatarUrl??user.avatar_url??null}catch{return user.avatar_url??null}})()},{onConflict:'user_id'}).select('user_id,display_name').single();
   if(error?.code==='23505'){toast('error','Ese apodo ya está en uso en el top global. Elegí otro.');return false}
   if(error)throw error;
   const savedName=data?.display_name??cleanNickname;
   setNickname(savedName);setProfileSaved(true);
   try{localStorage.setItem(LOCAL_NICKNAME_KEY(user.userId),savedName);const savedProfile=JSON.parse(localStorage.getItem('cutreal.chess.profile.'+user.userId)||'{}');localStorage.setItem('cutreal.chess.profile.'+user.userId,JSON.stringify({...savedProfile,nickname:savedName,avatarUrl:savedProfile.avatarUrl??profileAvatar}));setProfileAvatar(savedProfile.avatarUrl??profileAvatar)}catch{}
   if(showConfirmation)toast('info','Apodo guardado en tu perfil global.');
   await refreshGlobalStats();
   return true;
  }catch(error){
   console.error('[ChessGame] No se pudo guardar el apodo en el servidor.',error);
   toast('error','No se pudo guardar el apodo global. Revisá la conexión e intentá otra vez.');
   return false;
  }
 }
 async function uploadChessAvatar(file:File){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024){toast('error','Elegí una imagen JPG, PNG o WebP de hasta 2 MB.');return}
  setAvatarUploading(true)
  try{
   const ext=file.type==='image/jpeg'?'jpg':file.type==='image/png'?'png':'webp'
   const path=user.userId+'/avatar-'+Date.now()+'.'+ext
   const {error}=await supabase.storage.from('cr-chess-avatars').upload(path,file,{contentType:file.type,upsert:false,cacheControl:'3600'})
   if(error)throw error
   const {data}=supabase.storage.from('cr-chess-avatars').getPublicUrl(path)
   setProfileAvatar(data.publicUrl)
   const savedProfile={nickname,avatarUrl:data.publicUrl}
   try{localStorage.setItem('cutreal.chess.profile.'+user.userId,JSON.stringify(savedProfile))}catch{}
   if(profileSaved){const updated=await supabase.from('cr_chess_player_stats').update({avatar_url:data.publicUrl}).eq('user_id',user.userId);if(updated.error)throw updated.error}
   toast('info','Fotografía de ajedrez actualizada.')
  }catch(error){console.error('[ChessGame] No se pudo subir la fotografía.',error);toast('error','No se pudo subir la fotografía.')}
  finally{setAvatarUploading(false)}
 }
 async function deleteSavedGame(saved:GameRow){if(saved.id.startsWith('local-')){writeLocalGames(user.userId,readLocalGames(user.userId).filter(g=>g.id!==saved.id))}else{const {error}=await supabase.from('cr_chess_games').delete().eq('id',saved.id).eq('user_id',user.userId);if(error){toast('error','No se pudo eliminar la partida.');return}}setSavedGames(v=>v.filter(g=>g.id!==saved.id));if(row?.id===saved.id)setRow(null);toast('info','Partida eliminada.')}
 async function deleteAllMyGames(){

  try{
   const {error}=await supabase.from('cr_chess_games').delete().eq('user_id',user.userId);
   if(error)throw error;
   writeLocalGames(user.userId,[]);
   setSavedGames([]);setRow(null);setReady(false);setSetup(true);setGame(null);chess.current=null;
   await refreshGlobalStats();
   toast('info','Todas tus partidas fueron eliminadas.');
  }catch(error){console.error('[ChessGame] No se pudieron borrar las partidas.',error);toast('error','No se pudieron borrar las partidas.')}
 }
 async function openSavedGame(saved:GameRow){if(!await saveNickname())return;let selectedGame:GameRow;if(saved.id.startsWith('local-')){selectedGame=saved}else{try{const {data,error}=await supabase.from('cr_chess_games').select('*').eq('id',saved.id).eq('user_id',user.userId).single();if(error||!data)throw error??new Error('Partida no disponible');selectedGame=data as GameRow}catch{selectedGame=saved;toast('info','Partida abierta desde la copia local de este dispositivo.')}}rowRef.current=selectedGame;setRow(selectedGame);setChaosMode(String(selectedGame.pgn??'').includes('[Mode "Locura"]'));const c=new Chess();c.load(selectedGame.fen);chess.current=c;setGame(c);setReady(true);setSetup(false);setStatus(selectedGame.status==='active'?'Partida recuperada. Tu turno cuando estés listo.':selectedGame.result==='white'?'Esta partida terminó en victoria.':selectedGame.result==='draw'?'Esta partida terminó en tablas.':'Esta partida ya terminó.')}

 async function start(){
  if(busy)return;
  setBusy(true);
  try{
   if(!await saveNickname())return;
   if(row?.status==='active'&&row.fen){
    const resumed=new Chess();resumed.load(row.fen);
    chess.current=resumed;setGame(resumed);setReady(true);setSetup(false);
    setStatus('Partida recuperada. Tu turno con blancas.');return;
   }
   const c=new Chess(),now=new Date().toISOString();
   const localGame:GameRow={id:'local-'+crypto.randomUUID(),created_at:now,updated_at:now,fen:c.fen(),pgn:chaosMode?'[Mode "Locura"]':'',moves:[],status:'active',result:null,is_test:false,is_admin_win:false};
   writeLocalGames(user.userId,[localGame,...readLocalGames(user.userId)]);
   chess.current=c;setGame(c);rowRef.current=localGame;setRow(localGame);
   setSavedGames(v=>[localGame,...v.filter(g=>g.id!==localGame.id)]);
   setReady(true);setSetup(false);announceMoises('Moisés: «Elegiste jugar. Interesante…»');
   // Create the cloud row immediately and retain its promise. If the game ends
   // before INSERT resolves, persist() waits for it and then writes the final result.
   const cloudInsert=(async()=>{
    const saved=await supabase.from('cr_chess_games').insert({user_id:user.userId,fen:localGame.fen,pgn:localGame.pgn,moves:localGame.moves,status:'active',result:null,is_test:false,is_admin_win:false,ended_at:null,updated_at:localGame.updated_at}).select('*').single();
    if(saved.error||!saved.data)throw saved.error??new Error('No se recibió la partida sincronizada');
    return saved.data as GameRow;
   })();
   pendingCloudInsert.current.set(localGame.id,cloudInsert);
   void cloudInsert.then(cloud=>{
    pendingCloudInsert.current.delete(localGame.id);
    writeLocalGames(user.userId,[cloud,...readLocalGames(user.userId).filter(g=>g.id!==localGame.id)]);
    setSavedGames(v=>[cloud,...v.filter(g=>g.id!==localGame.id)]);
    setRow(v=>v?.id===localGame.id?cloud:v);
   }).catch(error=>{
    pendingCloudInsert.current.delete(localGame.id);
    console.warn('[ChessGame] Partida permanece local; sincronización pendiente.',error);
   });
  }catch(error){
   console.error('[ChessGame] No se pudo iniciar la partida:',error);
   toast('error','No se pudo iniciar la partida.');setStatus('No se pudo iniciar la partida. Podés volver a intentarlo.');
  }finally{setBusy(false)}
 }
 async function move(to:string,fromOverride?:string,promotion:'q'|'r'|'b'|'n'='q'){
  const from=fromOverride??selected;
  if(!from||busy||row?.status!=='active')return;
  try{
   const c=chess.current;
   if(chaosMode){
    const moving=c.get(from);
    if(!moving||moving.color!=='w'||from===to)return;
    const target=c.get(to);
    if(target?.type==='k'){setStatus(''+opponentName+' no deja que desaparezca un rey, ni siquiera en modo locura.');return}
    setBusy(true);c.remove(to);c.remove(from);
    if(!c.put(moving,to))throw new Error('No se pudo mover la pieza');
    const wildMoves=[...(row?.moves??[]),{from,to,san:'Locura: '+from+'→'+to,fen:c.fen(),color:'w'}];
    setRow(v=>v?{...v,fen:c.fen(),moves:wildMoves}:v);setGame(c);setSelected(null);setTargets([]);
    void persist(c,wildMoves);await moisesChaosAction(c,wildMoves);return;
   }
   const played=c.move({from,to,promotion});
   if(!played){setSelected(null);return}
   const isBrilliant=isBrilliantChessMove(played);setBrilliantSquare(isBrilliant?played.to:null);
   animatePiece(played.from,played.to,played.color,played.piece);
   playChessSound(played.captured?'capture':'move');
   const next=[...(row?.moves??[]),{from:played.from,to:played.to,san:played.san,fen:c.fen(),color:'w'}];
   setRow(v=>v?{...v,fen:c.fen(),moves:next}:v);setGame(c);setSelected(null);setTargets([]);
   void persist(c,next);
   if(c.isGameOver()){
    await finish(c.isDraw()?'draw':'white',c.isDraw()?'Tablas.':'¡Jaque mate! Ganaste. '+opponentName+' no se lo esperaba…',next);
    return;
   }
   setBusy(true);setFace('think');setStatus(opponentName+' está calculando una respuesta…');
   const client=await getEngine();
   client.onInfo(info=>{if(info.depth)setStatus(opponentName+' está calculando… profundidad '+info.depth)});
   const best=await client.search(c.fen());
   client.onInfo(undefined);
   const reply=best!=='(none)'?c.move({from:best.slice(0,2),to:best.slice(2,4),promotion:best[4]??'q'}):null;
   if(!reply){
    client.onInfo(undefined);
    setStatus(opponentName+' no encontró una jugada válida. El tablero quedó intacto; podés reintentar.');
    toast('error',opponentName+' no pudo completar esta búsqueda. Reintentá.');
    return;
   }
   animatePiece(reply.from,reply.to,reply.color,reply.piece);
   playChessSound(reply.captured?'capture':'move');
   if(reply.captured)fireLaser(reply.to);
   const all=[...next,{from:reply.from,to:reply.to,san:reply.san,fen:c.fen(),color:'b'}];
   setRow(v=>v?{...v,fen:c.fen(),moves:all}:v);setGame(c);void persist(c,all);
   announceMoises(['Moisés: «¿Eso era todo? Esperaba algo más interesante.»','Moisés: «Mmm… casi. Pero no.»','Moisés: «Te estoy dejando ganar confianza. No la desperdicies.»','Moisés: «¡Miau! Esa jugada necesitaba supervisión felina.»'][Math.floor(Math.random()*4)]);
   setFace('calm');
   if(c.isGameOver())await finish(c.isDraw()?'draw':'black',c.isDraw()?'Tablas.':'¡Jaque mate! '+opponentName+' ganó esta partida.',all);
  }catch(error){
   engine.current?.onInfo(undefined);
   console.error('['+opponentName+'] Falló el cálculo:',error);
   setStatus(opponentName+' no pudo completar el cálculo. La partida sigue disponible para reintentar.');
   toast('error','El motor de '+opponentName+' no respondió. Reintentá la jugada.');
  }finally{setBusy(false)}
 }
 async function runAdminBot(){
  if(autoPilotRef.current){
   autoPilotRef.current=false;setAutoPilot(false);adminEngine.current?.stop();
   setStatus('El asistente se está deteniendo. La partida sigue disponible.');return;
  }
  if(!row||row.status!=='active'||!chess.current)return;
  let client=new MoisesEngine(`${import.meta.env.BASE_URL}engine/stockfish-19-single.js`,undefined,{profile:'assistant'});
  adminEngine.current=client;autoPilotRef.current=true;setAutoPilot(true);setBotMoves([]);
  setStatus('El asistente está iniciando su motor local…');setBusy(true);
  try{
   if(!chaosMode){
    try{await client.start()}catch(startError){
     console.warn('[Asistente de ajedrez] Reiniciando motor tras un fallo de inicio:',startError);
     client.destroy();client=new MoisesEngine(`${import.meta.env.BASE_URL}engine/stockfish-19-single.js`,undefined,{profile:'assistant',searchDepth:22,hashSizeMb:256,searchNodes:150000,searchTimeoutMs:10000});adminEngine.current=client;await client.start();
    }
   }
   let localMoves:Move[]=[...(row.moves??[])],guard=0;
   setStatus('El asistente está jugando por vos. '+opponentName+' espera su turno…');
   while(autoPilotRef.current&&chess.current&&(chaosMode||!chess.current.isGameOver())&&guard++<(chaosMode?20:240)){
    const current=chess.current;
    if(chaosMode){
     const boardPieces=current.board().flatMap((rank:any[],ri:number)=>rank.map((p:any,ci:number)=>p?{sq:FILES[ci]+(8-ri),p}:null).filter(Boolean)) as Array<{sq:string;p:any}>;
     const own=boardPieces.filter(v=>v.p.color==='w'&&v.p.type!=='k');
     if(!own.length)break;
     const from=own[Math.floor(Math.random()*own.length)];
     const enemy=boardPieces.filter(v=>v.p.color==='b'&&v.p.type!=='k');
     const capture=Math.random()<.65&&enemy.length>0;
     const pool=capture?enemy:Array.from({length:64},(_,i)=>({sq:FILES[i%8]+(8-Math.floor(i/8)),p:current.get(FILES[i%8]+(8-Math.floor(i/8)))})).filter(v=>v.sq!==from.sq&&v.p?.type!=='k'&&!v.p);
     if(!pool.length)break;
     const to=pool[Math.floor(Math.random()*pool.length)].sq;
     const moving=current.remove(from.sq);current.remove(to);if(!moving||!current.put(moving,to))break;
     animatePiece(from.sq,to,'w',from.p.type);playChessSound(capture?'capture':'move');
     localMoves=[...localMoves,{from:from.sq,to,san:`Asistente (Locura): ${from.sq}→${to}`,fen:current.fen(),color:'w'}];
     setRow(v=>v?{...v,fen:current.fen(),moves:localMoves}:v);setGame(current);setBotMoves(v=>[...v,`Asistente: ${from.sq} → ${to}`]);setStatus('El asistente está jugando por vos en Modo Locura…');void persist(current,localMoves);
     localMoves=await moisesChaosAction(current,localMoves);
     if(guard>=20){setStatus('El asistente completó 20 rondas en Modo Locura.');break}
     continue;
    }
    // Cada bando conserva su propia inteligencia: el asistente juega blancas
    // con profundidad superior; Moisés responde con su motor original sin cambios.
    let best='(none)';
    if(current.turn()==='w'){
     client.onInfo(info=>{if(info.depth)setStatus('El asistente calcula… profundidad '+info.depth)});
     try{best=await client.search(current.fen())}catch(searchError){
      if(!autoPilotRef.current)break;
      console.warn('[Asistente de ajedrez] Búsqueda fallida; reintentando con motor recuperado:',searchError);
      client.destroy();client=new MoisesEngine(`${import.meta.env.BASE_URL}engine/stockfish-19-single.js`,undefined,{profile:'assistant',searchDepth:22,hashSizeMb:256,searchNodes:150000,searchTimeoutMs:10000});adminEngine.current=client;await client.start();
      client.onInfo(info=>{if(info.depth)setStatus('El asistente recuperado calcula… profundidad '+info.depth)});
      best=await client.search(current.fen());
     }
    }else{
     const moises=await getEngine();
     moises.onInfo(info=>{if(info.depth)setStatus('Moisés está calculando… profundidad '+info.depth)});
     best=await moises.search(current.fen());
     moises.onInfo(undefined);
    }
    if(!autoPilotRef.current)break;
    if(!best||best==='(none)')throw new Error('assistant-engine-returned-no-move');
    const legalMove=current.moves({verbose:true}).find((candidate:any)=>candidate.from===best.slice(0,2)&&candidate.to===best.slice(2,4)&&(candidate.promotion??'')===(best[4]??''));
    if(!legalMove)throw new Error('assistant-engine-returned-illegal-move');
    const mv=current.move(legalMove);
    client.onInfo(undefined);
    animatePiece(mv.from,mv.to,mv.color,mv.piece);playChessSound(mv.captured?'capture':'move');
    if(mv.color==='b'&&mv.captured)fireLaser(mv.to);
    localMoves=[...localMoves,{from:mv.from,to:mv.to,san:mv.san,fen:current.fen(),color:mv.color}];
    setRow(v=>v?{...v,fen:current.fen(),moves:localMoves}:v);setGame(current);
    setBotMoves(v=>[...v,(mv.color==='w'?'Asistente: ':opponentName+': ')+mv.san]);
    setStatus(mv.color==='w'?'El asistente está jugando por vos…':opponentName+' está calculando su respuesta…');
    void persist(current,localMoves);
    if(current.isGameOver()){
     const result=current.isDraw()?'draw':current.turn()==='w'?'black':'white';
     await finish(result,result==='white'?'¡El asistente consiguió vencer a '+opponentName+'!':result==='draw'?'El asistente consiguió tablas contra '+opponentName+'.':opponentName+' ganó incluso contra el asistente.',localMoves);
     break;
    }
   }
   if(autoPilotRef.current&&guard>=240)setStatus('El asistente alcanzó el límite de 240 medias jugadas.');
  }catch(error){
   console.error('[Asistente de ajedrez] Error:',error);
   if(autoPilotRef.current){setStatus('El asistente no pudo completar la búsqueda. Podés volver a iniciarlo.');toast('error','El asistente no pudo completar la búsqueda.')}
  }finally{
   autoPilotRef.current=false;setAutoPilot(false);setBusy(false);client.destroy();
   if(adminEngine.current===client)adminEngine.current=null;
  }
 }
 function playChessSound(kind:'move'|'capture'|'laser'){try{const Ctx=window.AudioContext||(window as any).webkitAudioContext;if(!Ctx)return;const ctx=audioContext.current??new Ctx();audioContext.current=ctx;if(ctx.state==='suspended')void ctx.resume();const now=ctx.currentTime,notes=kind==='laser'?[760,520,310]:kind==='capture'?[240,170]:[390,310];notes.forEach((hz,i)=>{const osc=ctx.createOscillator(),gain=ctx.createGain();osc.type=kind==='laser'?'sawtooth':'sine';osc.frequency.setValueAtTime(hz,now+i*.045);gain.gain.setValueAtTime(.0001,now+i*.045);gain.gain.exponentialRampToValueAtTime(kind==='laser'?.055:.035,now+i*.045+.012);gain.gain.exponentialRampToValueAtTime(.0001,now+i*.045+(kind==='laser'?.19:.10));osc.connect(gain);gain.connect(ctx.destination);osc.start(now+i*.045);osc.stop(now+i*.045+(kind==='laser'?.2:.11))})}catch{}}function animatePiece(from:string,to:string,color:string,p:any){if(window.matchMedia('(max-width: 700px), (prefers-reduced-motion: reduce)').matches){setLastMoveAnim(null);return}const side=color==='w'?'w':'b';setLastMoveAnim({from,to,color:side,glyph:GLYPHS[side+p.type]??GLYPHS[side+'p'],key:Date.now()});if(moveAnimTimer.current)window.clearTimeout(moveAnimTimer.current);moveAnimTimer.current=window.setTimeout(()=>setLastMoveAnim(null),360)}
 function fireLaser(to:string){playChessSound('laser');const wrap=wrapRef.current,avatar=avatarRef.current,target=wrap?.querySelector<HTMLElement>(`[data-square="${to}"]`);if(!wrap||!avatar||!target)return;const wr=wrap.getBoundingClientRect(),ar=avatar.getBoundingClientRect(),tr=target.getBoundingClientRect();const scale=Math.min(ar.width/600,ar.height/760),renderedW=600*scale,renderedH=760*scale,offsetX=(ar.width-renderedW)/2,offsetY=(ar.height-renderedH)/2;const eyeLeft=ar.left-wr.left+offsetX+204*scale,eyeRight=ar.left-wr.left+offsetX+396*scale,eyeY=ar.top-wr.top+offsetY+365*scale;const tx=tr.left-wr.left+tr.width*.5,ty=tr.top-wr.top+tr.height*.5;setLaser({width:wr.width,height:wr.height,x1:eyeLeft,y1:eyeY,x2:tx,y2:ty,x3:eyeRight,y3:eyeY,key:Date.now()});if(laserTimer.current)window.clearTimeout(laserTimer.current);laserTimer.current=window.setTimeout(()=>setLaser(null),520)}
 async function moisesChaosAction(c:any,moves:Move[]):Promise<Move[]>{const pieces=c.board().flatMap((rank:any[],ri:number)=>rank.map((p:any,ci:number)=>p?{sq:FILES[ci]+(8-ri),p}:null).filter(Boolean)) as Array<{sq:string;p:any}>;const movable=pieces.filter(v=>v.p.type!=='k');const action=Math.floor(Math.random()*3);let line='';if(action===0){const source=movable.filter(v=>v.p.color==='b');if(source.length){const from=source[Math.floor(Math.random()*source.length)],targets=Array.from({length:64},(_,i)=>FILES[i%8]+(8-Math.floor(i/8))).filter(s=>s!==from.sq&&c.get(s)?.type!=='k');const to=targets[Math.floor(Math.random()*targets.length)];const captured=c.get(to);c.remove(to);const moving=c.remove(from.sq);if(moving){c.put(moving,to);animatePiece(from.sq,to,'b',moving.type);playChessSound(captured?'capture':'move')}if(captured?.color==='w')fireLaser(to);line='Moisés movió una pieza sin respetar las reglas.'}}else if(action===1){const empty=Array.from({length:64},(_,i)=>FILES[i%8]+(8-Math.floor(i/8))).filter(s=>!c.get(s));if(empty.length){const to=empty[Math.floor(Math.random()*empty.length)],kind=(['q','r','b','n'] as const)[Math.floor(Math.random()*4)],color=Math.random()<.5?'b':'w';c.put({type:kind,color},to);fireLaser(to);line='Moisés invocó una pieza en cualquier casilla.'}}else if(movable.length){const victim=movable[Math.floor(Math.random()*movable.length)];c.remove(victim.sq);if(victim.p.color==='w')fireLaser(victim.sq);line='Moisés eliminó una pieza del tablero.'}const updated=[...moves,{from:'--',to:'--',san:line||'Moisés alteró el tablero.',fen:c.fen(),color:'b'}];setRow(v=>v?{...v,fen:c.fen(),moves:updated}:v);setGame(c);await persist(c,updated);setStatus(['Moisés: «En este modo las reglas son sugerencias.»','Moisés: «¿Quién necesita reglas cuando tiene imaginación?»','Moisés: «¡Puedo cambiar el tablero cuando quiera! Miau.»'][Math.floor(Math.random()*3)]+' '+line);setFace('mad');return updated}
 function beginPanelDrag(e:React.PointerEvent<HTMLDivElement>){const target=e.currentTarget.parentElement as HTMLDivElement;const rect=target.getBoundingClientRect();dragRef.current={x:e.clientX,y:e.clientY,left:rect.left,top:rect.top};e.currentTarget.setPointerCapture(e.pointerId)}
 function movePanelDrag(e:React.PointerEvent<HTMLDivElement>){if(!dragRef.current)return;const width=window.innerWidth,height=window.innerHeight;setPanelPos({x:Math.min(Math.max(0,dragRef.current.left+e.clientX-dragRef.current.x),Math.max(0,width-240)),y:Math.min(Math.max(0,dragRef.current.top+e.clientY-dragRef.current.y),Math.max(0,height-100))});setPanelReady(true)}
 function endPanelDrag(){dragRef.current=null}
 function select(sq:string){if(busy||row?.status!=='active')return;const c=chess.current;if(selected&&(chaosMode||targets.includes(sq))){const moving=c.get(selected);if(!chaosMode&&moving?.type==='p'&&(sq[1]==='8'||sq[1]==='1')){setPromotionPending({from:selected,to:sq});return}void move(sq);return}const p=c.get(sq);if(p?.color==='w'){setSelected(sq);setTargets(chaosMode?[]:c.moves({square:sq,verbose:true}).map((m:any)=>m.to))}else if(chaosMode&&selected){void move(sq)}else{setSelected(null);setTargets([])}}
 const leaderboardPanel=<>{leaderboardOpen&&<div className="chess-modal-backdrop" role="presentation" onClick={()=>setLeaderboardOpen(false)}><section className="chess-leaderboard chess-modal" role="dialog" aria-modal="true" aria-label="Top global de jugadores" onClick={e=>e.stopPropagation()}><header><b>Top global de jugadores</b><button className="btn sm" onClick={()=>setLeaderboardOpen(false)}>Cerrar</button></header><div className="chess-leaderboard-list">{leaderboard.length?leaderboard.map((entry,i)=><div className="chess-leaderboard-row" key={entry.player_name+'-'+i}><span className="chess-rank">{i+1}</span><span className="chess-rank-avatar">{entry.avatar_url?<img src={entry.avatar_url} alt="" referrerPolicy="no-referrer"/>:entry.player_name.slice(0,1).toUpperCase()}</span><b>{entry.player_name}</b><small><strong>{entry.elo_rating} ELO</strong> · Victorias vs Moisés {entry.moises_wins} · Victorias {entry.wins} · Derrotas {entry.losses} · Tablas {entry.draws} · Partidas {entry.games}</small></div>):<p>Todavía no hay partidas registradas.</p>}</div></section></div>}</>;if(loading)return <div className="chess-wrap">Cargando partida…</div>
 if(setup)return <div className="chess-wrap chess-setup-screen"><div className="chess-hero"><div className="moises-avatar"><img src={`${import.meta.env.BASE_URL}brand/${opponentAsset}`} alt="Moisés, gato naranja" /></div><div><span className="chess-kicker">TU OPONENTE DE AJEDREZ</span><h1>{opponentName}</h1><p>Parece inocente. En el tablero, no tanto.</p></div></div><div className="chess-setup"><h2>Prepará la partida</h2><div className="chess-opponent-picker"><span className="btn primary" aria-current="true"><img src={`${import.meta.env.BASE_URL}brand/moises.svg`} alt=""/> Moisés</span></div>{profileSaved?<div className="chess-profile-saved"><div className="row" style={{alignItems:'center',gap:12}}>{profileAvatar?<img src={profileAvatar} alt="Tu fotografía de ajedrez" style={{width:58,height:58,borderRadius:'50%',objectFit:'cover'}}/>:<span className="games-page-art chess-art">♟</span>}<div><b>{nickname}</b><small style={{display:'block'}}>Perfil de ajedrez guardado</small></div></div><p className="hint">Para cambiar tu apodo o fotografía, abrí Configuración → Perfil de ajedrez.</p></div>:<><div className="chess-profile-first-photo"><div className="row" style={{alignItems:'center',gap:12}}>{profileAvatar?<img src={profileAvatar} alt="Vista previa de fotografía" style={{width:58,height:58,borderRadius:'50%',objectFit:'cover'}}/>:<span className="games-page-art chess-art">♟</span>}<label className="btn sm" style={{cursor:'pointer'}}>{avatarUploading?'Subiendo…':'Elegir fotografía'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={avatarUploading} style={{display:'none'}} onChange={e=>{const file=e.target.files?.[0];if(file)void uploadChessAvatar(file);e.currentTarget.value=''}}/></label></div></div><label className="chess-nickname-field">Tu apodo para el ranking<input className="field" value={nickname} onChange={e=>setNickname(e.target.value)} maxLength={20} minLength={2} placeholder="Ej. MateMaster" autoComplete="nickname"/><small>Se mostrará en la clasificación global. Podés cambiarlo cuando quieras.</small></label><button className="btn chess-save-nickname" disabled={nickname.trim().length<2||nickname.trim().length>20} onClick={()=>void saveNickname(true)}>Guardar perfil</button></>}{<div className="chess-global-stats"><b>Récord global de Moisés</b><span>Ganadas: {stats.wins}</span><span>Perdidas: {stats.losses}</span><span>Tablas: {stats.draws}</span></div>}<div className="chess-player-stats"><b>Tus estadísticas</b>{' '}<span>Victorias {playerStats.wins} · Derrotas {playerStats.losses} · Tablas {playerStats.draws} · Partidas {playerStats.games}</span></div>{<><button className="btn chess-leaderboard-trigger" onClick={()=>setLeaderboardOpen(true)}>Ver top global de jugadores</button>{leaderboardPanel}</>}{<label className="chess-check"><input type="checkbox" checked={chaosMode} onChange={e=>setChaosMode(e.target.checked)}/> Modo locura <small>Moisés puede mover, agregar y quitar piezas libremente.</small></label>}<button className="btn primary" disabled={busy} onClick={()=>void start()}>{busy?'Iniciando partida…':row?.status==='active'?'Guardar apodo y reanudar':'Empezar partida'}</button><div className="chess-saved-games"><div className="chess-saved-head"><b>Tus partidas</b><small>{savedGames.length} guardadas</small><button className="btn danger sm" disabled={!savedGames.length} onClick={()=>void deleteAllMyGames()}>Borrar todas</button></div>{savedGames.length?savedGames.map(saved=><div className="chess-saved-row" key={saved.id}><button className="chess-saved-game" onClick={()=>void openSavedGame(saved)}><span className="chess-saved-main"><b>{saved.status==='active'?'Partida en curso':saved.result==='white'?'Victoria':saved.result==='draw'?'Tablas':'Partida finalizada'}</b><small>{new Date(saved.updated_at||saved.created_at).toLocaleString('es-AR')} · {String(saved.pgn??'').includes('[Mode \\"Locura\\"]')?'Modo Locura':'Clásico'}</small></span><span className="chess-saved-meta">{saved.status==='active'?'Reanudar':'Ver partida'} →</span></button><button className="btn sm chess-delete-game" onClick={()=>void deleteSavedGame(saved)}>Eliminar</button></div>):<p className="chess-saved-empty">Todavía no guardaste partidas. Creá una para que aparezca acá.</p>}</div></div></div>
 return <div className="chess-wrap" ref={wrapRef}>{laser&&<svg className="chess-laser-overlay" viewBox={`0 0 ${laser.width} ${laser.height}`} preserveAspectRatio="none"><line className="chess-laser-core" x1={laser.x1} y1={laser.y1} x2={laser.x2} y2={laser.y2}/><line className="chess-laser-core" x1={laser.x3} y1={laser.y3} x2={laser.x2} y2={laser.y2}/></svg>}<header className="chess-head"><div className="moises-avatar small"><img ref={avatarRef} src={`${import.meta.env.BASE_URL}brand/${opponentAsset}`} alt={opponentName} /></div><div className="chess-profile-details"><span className="chess-kicker">TU OPONENTE</span><h2 className="moises-name">{opponentName}</h2>{<span className="chess-elo"><small>ELO ESTIMADO</small><b>{moisesElo(stats.wins,stats.losses,stats.draws)} ELO</b></span>}<div className="chess-duration" role="timer" aria-label={`Duración de la partida ${durationLabel}`}><span>Duración</span><strong>{durationLabel}</strong></div><small className="chess-moises-message" aria-live="polite">{status}</small>{<><div className="chess-cat-stats">Moisés · Ganadas {stats.wins} · Perdidas {stats.losses} · Tablas {stats.draws}</div><button className="btn chess-leaderboard-trigger" onClick={()=>setLeaderboardOpen(true)}>Top global</button></>}</div></header >{leaderboardPanel}{inCheck&&<div className="chess-check-alert" role="status" aria-live="assertive">♟ ¡JAQUE! Tu rey está en peligro. La pieza que lo amenaza está marcada con <b>!</b>.</div>}{brilliantSquare&&<div className="chess-brilliant-alert" role="status" aria-live="polite">✦ ¡MOVIMIENTO BRILLANTE! Buena jugada táctica.</div>}<div className="chess-board" role="grid" aria-label="Tablero de ajedrez">{board.map(({sq,p,light}:any)=><button key={sq} data-square={sq} role="gridcell" aria-label={sq} className={`chess-square ${light?'light':'dark'} ${selected===sq?'selected':''} ${targets.includes(sq)?'target':''} ${lastMoveAnim?.to===sq?'is-animating-to':''} ${row?.moves?.length&&row.moves[row.moves.length-1].to===sq?'last-move-to':''} ${row?.moves?.length&&row.moves[row.moves.length-1].from===sq?'last-move-from':''}`} onClick={()=>select(sq)} style={{position:'relative'}}>{p&&<span className={p.color==='w'?'white-piece':'black-piece'}>{piece(p)}</span>}{checkAttackers.includes(sq)&&<span aria-label="Pieza que da jaque" style={{position:'absolute',top:2,right:3,zIndex:3,fontSize:12,lineHeight:1,color:'#fff',background:'#e11d48',borderRadius:'50%',width:15,height:15,display:'grid',placeItems:'center',fontWeight:900,boxShadow:'0 0 0 1px #fff'}}>!</span>}{brilliantSquare===sq&&<span aria-label="Movimiento brillante" style={{position:'absolute',bottom:1,left:2,zIndex:3,color:'#ffd54a',fontSize:14,textShadow:'0 1px 2px #111'}}>✦</span>}<i>{sq[1]==='1'?sq[0]:sq[0]==='a'?sq[1]:''}</i></button>)}{lastMoveAnim&&<span key={lastMoveAnim.key} className={`chess-piece-travel ${lastMoveAnim.color==='w'?'white-piece':'black-piece'}`} style={{'--from-left':`${FILES.indexOf(lastMoveAnim.from[0])*12.5}%`,'--from-top':`${(8-Number(lastMoveAnim.from[1]))*12.5}%`,'--to-left':`${FILES.indexOf(lastMoveAnim.to[0])*12.5}%`,'--to-top':`${(8-Number(lastMoveAnim.to[1]))*12.5}%`,color:lastMoveAnim.color==='w'?'#fffaf0':'#202720'} as any}>{lastMoveAnim.glyph}</span>}{promotionPending&&<div className="chess-promotion" role="dialog" aria-modal="true" aria-label="Elegí la pieza de promoción"><b>¿En qué pieza querés transformar el peón?</b><div>{(['q','r','b','n'] as const).map(kind=><button key={kind} className="chess-promotion-piece" onClick={()=>{const pendingMove=promotionPending;setPromotionPending(null);void move(pendingMove.to,pendingMove.from,kind)}}>{GLYPHS['w'+kind]}<small>{{q:'Dama',r:'Torre',b:'Alfil',n:'Caballo'}[kind]}</small></button>)}</div><button className="btn sm" onClick={()=>setPromotionPending(null)}>Cancelar</button></div>}{row?.status!=="active"&&<div className={`chess-result chess-result-overlay ${row?.result==="white"?"win":row?.result==="draw"?"draw":"loss"}`} role="status" aria-live="assertive"><b>{row?.result==="white"?"¡GANASTE!":row?.result==="draw"?"PARTIDA EN TABLAS":"PERDISTE"}</b><span>{row?.result==="draw"?"La partida terminó en tablas.":row?.result==="white"?"La partida terminó a tu favor.":opponentName+" ganó esta partida."}</span><button className="btn primary" onClick={onNewGame}>Iniciar otra partida</button></div>}</div><div className="chess-controls">{chaosMode&&row?.status==='active'&&<span className="chess-chaos-badge">MODO LOCURA ACTIVADO</span>}{busy?<span className="chess-turn-message">🐾 {autoPilot?'El asistente está jugando por vos…':opponentName+' está pensando…'}</span>:<span className="chess-turn-message">{row?.status==='active'?'Tu turno. Blancas juegan primero.':status}</span>}{row?.status==='active'&&<>{canCastleShort&&<button className="btn sm chess-castle" onClick={()=>void move('g1','e1')}>Enroque corto</button>}{canCastleLong&&<button className="btn sm chess-castle" onClick={()=>void move('c1','e1')}>Enroque largo</button>}<button className="btn chess-draw-offer" onClick={()=>void offerSinglePlayerDraw()}>♟ Ofrecer tablas</button><button className="btn danger sm" onClick={()=>void finish('resigned','Te rendiste. Perdiste. '+opponentName+' acepta tu rendición.')}>Rendirse</button></>}{row?.status!=='active'&&<><button className="btn primary sm" onClick={onNewGame}>Nueva partida</button><button className="btn sm" onClick={onExit}>Volver a juegos</button></>}{row?.status!=='active'&&<button className="btn primary sm" onClick={()=>void openGameAnalysis()}>✦ Ver análisis</button>}</div><nav className="chess-side-navigation" aria-label="Navegación de juegos"><button className="btn sm" onClick={onExit}>← Todos los juegos</button><button className="btn sm" onClick={onBackToChats}>← Volver a los chats</button></nav><details className="chess-history" open><summary>Historial de jugadas ({row?.moves.length??0})</summary><ol>{row?.moves.map((m,i)=><li key={`${i}-${m.san}`}>{m.san}</li>)||'La partida recién comienza.'}</ol></details>{user.role==='owner'&&(panelVisible?<section className={`chess-admin-panel ${panelMinimized?'is-minimized':''}`}><div className="chess-admin-drag"><span>♟</span><b>Asistente de partida</b><small>Solo tu cuenta propietaria</small><button className="btn sm" aria-label={panelMinimized?'Expandir asistente':'Achicar asistente'} onPointerDown={e=>e.stopPropagation()} onClick={()=>setPanelMinimized(v=>!v)}>{panelMinimized?'□':'−'}</button><button className="btn sm" aria-label="Cerrar asistente" onPointerDown={e=>e.stopPropagation()} onClick={()=>setPanelVisible(false)}>×</button></div>{!panelMinimized&&<><p>Juega por vos con blancas. En modo clásico calcula sus jugadas localmente; en Modo Locura también realiza acciones especiales.</p>{typeof window!=='undefined'&&window.matchMedia('(min-width: 701px)').matches&&<label className="chess-voice-setting"><input type="checkbox" checked={chessVoiceEnabled} onChange={e=>void toggleMoisesVoice(e.target.checked)}/> Voz grave de Moisés · sincronizada solo con tu cuenta</label>}<button className={autoPilot?'btn danger sm':'btn primary sm'} onClick={()=>void runAdminBot()}>{autoPilot?'Detener asistente':'Jugar contra '+opponentName}</button>{row?.status==='active'&&!autoPilot&&<button className="btn sm chess-test-win" onClick={()=>void finish('white','¡GANASTE! El asistente consiguió la victoria. Tu triunfo queda registrado y la apariencia de ajedrez está desbloqueada.',row.moves,true,true)}>Ganar partida automáticamente</button>}<div className="chess-admin-log">{botMoves.slice(-8).map((m,i)=><span key={i}>{m}</span>)}</div></>}</section>:<button className="chess-admin-reopen" onClick={()=>setPanelVisible(true)}>Abrir asistente de partida</button>)}
 {analysisOpen&&<div className="chess-modal-backdrop" role="presentation" onClick={()=>setAnalysisOpen(false)}><section className="chess-leaderboard chess-modal" role="dialog" aria-modal="true" aria-label="Análisis de la partida" onClick={e=>e.stopPropagation()} style={{width:'min(900px,96vw)',maxHeight:'90vh',overflowY:'auto'}}><header><div><b>✦ Análisis de la partida</b><small style={{display:'block'}}>Mejores jugadas, repeticiones y recorrido</small></div><button className="btn sm" onClick={()=>setAnalysisOpen(false)}>Cerrar</button></header><div style={{padding:16}}><div style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><b>Jugadas destacadas de ambos bandos</b><span>{analysisBusy?'Analizando '+analysisProgress+'/'+(row?.moves.length??0)+'…':'Análisis finalizado'}</span></div><div style={{height:6,background:'rgba(100,116,139,.2)',borderRadius:8,overflow:'hidden',margin:'8px 0 14px'}}><div style={{height:'100%',width:(row?.moves.length?analysisProgress/row.moves.length*100:0)+'%',background:'#eab308'}}/></div><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(240px,1fr))',gap:14}}><div><b>Repetición de la partida</b><div style={{display:'grid',gridTemplateColumns:'repeat(8,1fr)',aspectRatio:'1',marginTop:8,borderRadius:8,overflow:'hidden',position:'relative'}}>{Array.from({length:64},(_,i)=>{const r=Math.floor(i/8),f=i%8,square=FILES[f]+(8-r),p=reviewSquares[r]?.[f],highlight=analysis[reviewMoveIndex]?.from===square||analysis[reviewMoveIndex]?.to===square;return <div key={square} style={{display:'grid',placeItems:'center',aspectRatio:'1',background:highlight?'#facc15':(r+f)%2?'#b58863':'#f0d9b5',fontSize:'clamp(15px,3vw,32px)',color:p?.color==='w'?'#fff':'#171717',textShadow:p?.color==='w'?'0 1px 2px #222':'none'}}>{p?piece(p):''}</div>})}<svg viewBox="0 0 100 100" style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none'}}>{reviewMoveIndex>=0&&analysis[reviewMoveIndex]&&<><defs><marker id="review-arrow" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto"><path d="M0,0 L5,2.5 L0,5 Z" fill="#facc15"/></marker></defs><line x1={(FILES.indexOf(analysis[reviewMoveIndex].from[0])+.5)*12.5} y1={(8-Number(analysis[reviewMoveIndex].from[1])+.5)*12.5} x2={(FILES.indexOf(analysis[reviewMoveIndex].to[0])+.5)*12.5} y2={(8-Number(analysis[reviewMoveIndex].to[1])+.5)*12.5} stroke="#facc15" strokeWidth="3" markerEnd="url(#review-arrow)" opacity=".95"/></>}</svg></div><p style={{fontWeight:700}}>Flecha: {analysis[reviewMoveIndex]?.from??'—'} → {analysis[reviewMoveIndex]?.to??'—'}</p><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><button className="btn sm" onClick={()=>setReviewMoveIndex(-1)}>Inicio</button><button className="btn sm" disabled={reviewMoveIndex<0} onClick={()=>setReviewMoveIndex(v=>Math.max(-1,v-1))}>← Anterior</button><button className="btn sm" disabled={reviewMoveIndex>=(row?.moves.length??0)-1} onClick={()=>setReviewMoveIndex(v=>Math.min((row?.moves.length??1)-1,v+1))}>Siguiente →</button></div></div><div><b>Momentos interesantes</b>{analysis.filter(a=>a.best).length>0&&<div style={{padding:10,margin:'8px 0',borderRadius:8,background:'rgba(234,179,8,.12)'}}><b>✦ Mejores jugadas</b><div style={{display:'flex',flexWrap:'wrap',gap:6,marginTop:6}}>{analysis.filter(a=>a.best).map(a=><button key={a.index} className="btn sm" onClick={()=>setReviewMoveIndex(a.index)}>{a.color==='w'?'Blancas':'Negras'} · {a.san}</button>)}</div></div>}<div style={{display:'grid',gap:6,maxHeight:390,overflowY:'auto'}}>{analysis.map(a=><button key={a.index} className="btn sm" onClick={()=>setReviewMoveIndex(a.index)} style={{display:'flex',justifyContent:'space-between',gap:8,textAlign:'left',whiteSpace:'normal',border:a.index===reviewMoveIndex?'2px solid #eab308':undefined}}><span><b>{Math.floor(a.index/2)+1}{a.color==='w'?'.':'…'}</b> {a.san}<small style={{display:'block',opacity:.7}}>{a.color==='w'?'Blancas':'Negras'} · {a.from} → {a.to}</small></span><span style={{whiteSpace:'nowrap'}}>{a.best?'✦ Mejor jugada':a.repeated?'↻ Repetición':'Revisada'}{a.score?' · '+a.score:''}</span></button>)}</div>{!analysisBusy&&analysis.length>0&&<p style={{fontSize:12,opacity:.75}}>✦ indica que Stockfish eligió esa jugada como su primera opción en esa posición. ↻ identifica posiciones repetidas.</p>}{chaosMode&&<p>En Modo Locura se muestra el recorrido y las posiciones repetidas; el análisis legal del motor no se aplica a movimientos libres.</p>}</div></div></div></section></div>}
 </div>
}