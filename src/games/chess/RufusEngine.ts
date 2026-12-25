export type RufusEngineInfo = { depth?: number; nodes?: number; score?: string }

/** Independent high-strength profile for Rufus. MoisésEngine remains untouched. */
export class RufusEngine {
  private worker: Worker | null = null
  private startup: Promise<void> | null = null
  private pending: { resolve:(move:string)=>void; reject:(error:Error)=>void } | null = null
  private state:'idle'|'starting'|'ready'|'searching'|'failed'|'destroyed'='idle'
  private timer:ReturnType<typeof setTimeout>|null=null
  private readonly mobile=typeof navigator!=='undefined'&&/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  private readonly depth=this.mobile?24:34
  private readonly hash=this.mobile?64:256
  constructor(private readonly workerUrl:string){}
  onInfo(_listener?: (info:RufusEngineInfo)=>void){}
  start():Promise<void>{
    if(this.state==='ready'||this.state==='searching')return Promise.resolve()
    if(this.startup)return this.startup
    if(this.state==='destroyed')return Promise.reject(new Error('rufus-engine-destroyed'))
    this.state='starting'
    this.startup=new Promise<void>((resolve,reject)=>{
      let settled=false
      const finish=(error?:Error)=>{if(settled)return;settled=true;if(this.timer)clearTimeout(this.timer);this.timer=null;if(error){this.state='failed';this.worker?.terminate();this.worker=null;this.startup=null;reject(error)}else{this.state='ready';resolve()}}
      try{
        const worker=new Worker(new URL(this.workerUrl,typeof document!=='undefined'?document.baseURI:'http://localhost/').href)
        this.worker=worker
        worker.onmessage=event=>{
          const raw=event.data as unknown
          const line=typeof raw==='string'?raw.trim():String((raw as any)?.data??(raw as any)?.line??'').trim()
          if(line==='uciok'&&this.state==='starting'){
            worker.postMessage('setoption name Skill Level value 20')
            worker.postMessage('setoption name UCI_LimitStrength value false')
            worker.postMessage('setoption name Hash value '+this.hash)
            worker.postMessage('setoption name MultiPV value 1')
            worker.postMessage('isready');return
          }
          if(line==='readyok'&&this.state==='starting'){finish();return}
          if(line.startsWith('bestmove ')&&this.pending){
            const pending=this.pending;this.pending=null;this.state='ready'
            const move=line.split(/\s+/)[1]??'(none)'
            pending.resolve(move!=='(none)'&&/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)?move:'(none)')
          }
        }
        worker.onerror=event=>{const error=new Error((event as ErrorEvent).message||'Rufus no pudo ejecutar Stockfish.');if(this.state==='starting')finish(error);else if(this.pending){const pending=this.pending;this.pending=null;this.state='failed';worker.terminate();this.worker=null;pending.reject(error)}}
        this.timer=setTimeout(()=>finish(new Error('rufus-engine-start-timeout')),120000)
        worker.postMessage('uci')
      }catch(error){finish(error instanceof Error?error:new Error(String(error)))}
    })
    return this.startup
  }
  async search(fen:string):Promise<string>{
    await this.start()
    if(!this.worker||this.state!=='ready')throw new Error('rufus-engine-not-ready')
    this.state='searching'
    return new Promise((resolve,reject)=>{
      this.pending={resolve,reject}
      try{this.worker!.postMessage('position fen '+fen);this.worker!.postMessage('go depth '+this.depth)}
      catch(error){this.pending=null;this.state='failed';reject(error instanceof Error?error:new Error(String(error)))}
    })
  }
  stop(){if(this.state==='searching')this.worker?.postMessage('stop')}
  destroy(){if(this.timer)clearTimeout(this.timer);this.timer=null;if(this.pending){this.pending.reject(new Error('rufus-engine-destroyed'));this.pending=null}this.worker?.terminate();this.worker=null;this.startup=null;this.state='destroyed'}
}
