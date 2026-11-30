import { corsHeaders, errorResponse, HttpError, json } from '../_shared/cors.ts'
import { authenticate, rateLimit, serviceClient } from '../_shared/supabase.ts'

Deno.serve(async (req) => {
 if(req.method==='OPTIONS') return new Response('ok',{headers:corsHeaders(req)})
 try {
  if(req.method!=='POST') throw new HttpError(405,'method_not_allowed','Método no permitido.')
  const body=await req.json().catch(()=>null)
  const action=body?.action
  const db=serviceClient()
  if(action==='read'){
   const token=typeof body.token==='string'?body.token:''
   if(!/^[0-9a-f-]{36}$/i.test(token)) throw new HttpError(404,'not_found','Enlace no disponible.')
   const {data}=await db.from('cr_shared_chats').select('snapshot,revoked_at').eq('id',token).maybeSingle()
   if(!data||data.revoked_at) throw new HttpError(404,'not_found','Este enlace ya no está disponible.')
   return json(req,{snapshot:data.snapshot})
  }
  const ctx=await authenticate(req)
  await rateLimit(db,'share:'+ctx.userId,20)
  if(action==='create'){
   const id=body.conversationId
   if(typeof id!=='string'||!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400,'bad_request','Conversación inválida.')
   const {data:conv}=await db.from('cr_conversations').select('id,title,model_id,user_id').eq('id',id).eq('user_id',ctx.userId).maybeSingle()
   if(!conv) throw new HttpError(404,'not_found','Conversación no encontrada.')
   const {data:msgs,error}=await db.from('cr_messages').select('role,content,status,model_id,sources,web_search_used,created_at').eq('conversation_id',id).eq('user_id',ctx.userId).in('role',['user','assistant']).order('seq')
   if(error) throw new HttpError(500,'internal','No se pudo preparar la conversación.')
   const snapshot={title:conv.title,messages:(msgs??[]).filter((m:any)=>m.status==='done').map((m:any)=>({role:m.role,content:m.content,model_id:m.model_id,sources:m.sources,web_search_used:m.web_search_used,created_at:m.created_at}))}
   if(snapshot.messages.length===0) throw new HttpError(400,'empty','La conversación no contiene mensajes para compartir.')
   const {data:existing}=await db.from('cr_shared_chats').select('id,revoked_at').eq('conversation_id',id).maybeSingle()
   if(existing){
    const {error:upd}=await db.from('cr_shared_chats').update({snapshot,revoked_at:null}).eq('id',existing.id).eq('user_id',ctx.userId)
    if(upd) throw new HttpError(500,'internal','No se pudo actualizar el enlace.')
    return json(req,{token:existing.id})
   }
   const {data:created,error:ins}=await db.from('cr_shared_chats').insert({user_id:ctx.userId,conversation_id:id,snapshot}).select('id').single()
   if(ins||!created) throw new HttpError(500,'internal','No se pudo crear el enlace.')
   return json(req,{token:created.id})
  }
  if(action==='revoke'){
   const id=body.conversationId
   const {error}=await db.from('cr_shared_chats').update({revoked_at:new Date().toISOString()}).eq('conversation_id',id).eq('user_id',ctx.userId)
   if(error) throw new HttpError(500,'internal','No se pudo revocar el enlace.')
   return json(req,{ok:true})
  }
  if(action==='import'){
   const token=body.token
   const {data:share}=await db.from('cr_shared_chats').select('snapshot,revoked_at').eq('id',token).maybeSingle()
   if(!share||share.revoked_at) throw new HttpError(404,'not_found','Este enlace ya no está disponible.')
   const snap=share.snapshot
   const {data:conv,error:ce}=await db.from('cr_conversations').insert({user_id:ctx.userId,title:String(snap.title||'Chat compartido').slice(0,200),model_id:null}).select('id').single()
   if(ce||!conv) throw new HttpError(500,'internal','No se pudo guardar la copia.')
   const messages=(snap.messages??[]).map((m:any)=>({conversation_id:conv.id,user_id:ctx.userId,role:m.role,content:m.content,status:'done',model_id:null,sources:m.sources??[],web_search_used:!!m.web_search_used}))
   if(messages.length){const {error:me}=await db.from('cr_messages').insert(messages);if(me){await db.from('cr_conversations').delete().eq('id',conv.id);throw new HttpError(500,'internal','No se pudo importar el historial.')}} 
   return json(req,{conversationId:conv.id})
  }
  throw new HttpError(400,'bad_request','Acción desconocida.')
 }catch(e){return errorResponse(req,e)}
})