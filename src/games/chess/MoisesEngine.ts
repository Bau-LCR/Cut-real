export type EngineInfo = { depth?: number; nodes?: number; score?: string }
type PendingSearch = { resolve: (bestMove: string) => void; reject: (error: Error) => void; timer?: ReturnType<typeof setTimeout> }
type WorkerFactory = (url: string) => Worker
type EngineOptions = { mobile?: boolean; deviceMemoryGb?: number; profile?: 'moises' | 'assistant'; searchDepth?: number; hashSizeMb?: number; searchTimeMs?: number; searchNodes?: number; searchTimeoutMs?: number }

function detectMobileClient() {
  if (typeof navigator === 'undefined') return false
  const userAgent = navigator.userAgent || ''
  const mobileAgent = /Android|iPhone|iPad|iPod|Mobile|IEMobile|Opera Mini/i.test(userAgent)
  const touchMac = /Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1
  const coarsePointer = typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches &&
    window.innerWidth <= 900
  return mobileAgent || touchMac || coarsePointer
}

/** Stockfish 19 UCI worker. Moisés keeps its depth-based profile; the stronger assistant uses a bounded movetime search. */
export class MoisesEngine {
  private worker: Worker | null = null
  private startup: Promise<void> | null = null
  private pending: PendingSearch | null = null
  private state: 'idle' | 'starting' | 'ready' | 'searching' | 'failed' | 'destroyed' = 'idle'
  private readonly workerUrl: string
  private readonly createWorker: WorkerFactory
  private startupTimer: ReturnType<typeof setTimeout> | null = null
  private infoListener?: (info: EngineInfo) => void
  private readonly hashSizeMb: number
  // Search depth and UCI strength remain unchanged; only RAM reserved for the transposition table adapts to the device.
  private readonly searchDepth: number
  private readonly searchTimeoutMs: number
  private readonly searchTimeMs: number
  private readonly searchNodes: number

  constructor(
    workerUrl: string,
    createWorker: WorkerFactory = url => new Worker(url),
    options: EngineOptions = {}
  ) {
    this.workerUrl = workerUrl
    this.createWorker = createWorker
    const mobile = options.mobile ?? detectMobileClient()
    const reportedMemory = options.deviceMemoryGb ?? (
      typeof navigator !== 'undefined' ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) : 0
    )
    // Hash is a RAM cache, not a thinking-depth or time limit. Avoid WebAssembly
    // allocation failures on phones while retaining Skill 20 and depth 26.
    this.hashSizeMb = mobile
      ? (reportedMemory >= 6 ? 128 : reportedMemory >= 3 ? 64 : reportedMemory > 0 ? 32 : 64)
      : (reportedMemory > 0 && reportedMemory <= 4 ? 64 : 128)
    const assistant = options.profile === 'assistant'
    this.hashSizeMb = options.hashSizeMb ?? (assistant ? (mobile ? 64 : 256) : this.hashSizeMb)
    this.searchDepth = options.searchDepth ?? (assistant ? (mobile ? 28 : 30) : 26)
    this.searchTimeMs = assistant ? (options.searchTimeMs ?? 0) : 0
    // A node ceiling makes Stockfish finish naturally; a wall-clock guard is only a last resort.
    this.searchNodes = assistant ? (options.searchNodes ?? (mobile ? 1000000 : 3000000)) : 0
    this.searchTimeoutMs = assistant ? (options.searchTimeoutMs ?? 25000) : 0
  }
  get isReady() { return this.state === 'ready' || this.state === 'searching' }
  onInfo(listener?: (info: EngineInfo) => void) { this.infoListener = listener }

  start(): Promise<void> {
    if (this.state === 'ready' || this.state === 'searching') return Promise.resolve()
    if (this.startup) return this.startup
    if (this.state === 'destroyed') return Promise.reject(new Error('engine-destroyed'))
    this.state = 'starting'
    this.startup = new Promise<void>((resolve, reject) => {
      let settled = false
      const finish = (error?: Error) => {
        if (settled) return
        settled = true
        if (this.startupTimer !== null) clearTimeout(this.startupTimer)
        this.startupTimer = null
        if (error) {
          this.state = 'failed'
          this.worker?.terminate()
          this.worker = null
          this.startup = null
          reject(error)
        } else {
          this.state = 'ready'
          resolve()
        }
      }
      try {
        const base = typeof document !== 'undefined' ? document.baseURI : 'http://localhost/'
        const worker = this.createWorker(new URL(this.workerUrl, base).href)
        this.worker = worker
        worker.onmessage = event => {
          const data = event.data as unknown
          const line = typeof data === 'string' ? data.trim() :
            (data && typeof data === 'object' ? String((data as any).data ?? (data as any).line ?? '').trim() : '')
          if (line === 'uciok' && this.state === 'starting') {
            // Both profiles retain Skill 20. Moisés uses its original fixed depth;
            // the assistant uses a bounded movetime budget to guarantee completion.
            worker.postMessage('setoption name Threads value 1')
            worker.postMessage('setoption name Skill Level value 20')
            worker.postMessage('setoption name UCI_LimitStrength value false')
            worker.postMessage('setoption name Hash value ' + this.hashSizeMb)
            worker.postMessage('setoption name MultiPV value 1')
            worker.postMessage('setoption name Ponder value false')
            worker.postMessage('isready')
            return
          }
          if (line === 'readyok' && this.state === 'starting') { finish(); return }
          if (line.startsWith('info ')) {
            const depth = Number(line.match(/\bdepth (\d+)/)?.[1])
            const nodes = Number(line.match(/\bnodes (\d+)/)?.[1])
            const score = line.match(/\bscore (cp|mate) (-?\d+)/)
            this.infoListener?.({ depth: Number.isFinite(depth) ? depth : undefined,
              nodes: Number.isFinite(nodes) ? nodes : undefined,
              score: score ? (score[1] === 'mate' ? 'M' : '') + score[2] : undefined })
            return
          }
          if (line.startsWith('bestmove ')) {
            const pending = this.pending
            if (!pending) return
            if (pending.timer) clearTimeout(pending.timer)
            this.pending = null
            const bestMove = line.split(/\s+/)[1] ?? '(none)'
            this.state = 'ready'
            pending.resolve(bestMove !== '(none)' && bestMove !== '0000' &&
              /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(bestMove) ? bestMove : '(none)')
          }
        }
        worker.onerror = event => {
          const detail = (event as ErrorEvent).message || 'No se pudo ejecutar el motor local.'
          const error = new Error('stockfish-worker-error: ' + detail)
          if (this.state === 'starting') finish(error)
          if (this.pending) this.failSearch(error)
          else if (this.state !== 'destroyed') {
            this.state = 'failed'; worker.terminate(); this.worker = null; this.startup = null
          }
        }
        worker.onmessageerror = () => {
          const error = new Error('stockfish-worker-message-error')
          if (this.state === 'starting') finish(error)
          else if (this.pending) this.failSearch(error)
        }
        // Startup guard only; it never interrupts a search.
        this.startupTimer = setTimeout(() => finish(new Error('stockfish-start-timeout')), 120000)
        worker.postMessage('uci')
      } catch (error) { finish(error instanceof Error ? error : new Error(String(error))) }
    })
    return this.startup
  }

  async search(fen: string): Promise<string> {
    await this.start()
    if (!this.worker || this.state !== 'ready') throw new Error('engine-not-ready')
    if (this.pending) throw new Error('engine-search-already-running')
    this.state = 'searching'
    return new Promise<string>((resolve, reject) => {
      const pending: PendingSearch = { resolve, reject }
      if (this.searchTimeoutMs > 0) pending.timer = setTimeout(() => {
        if (this.pending !== pending) return
        this.worker?.postMessage('stop')
        // Stockfish emits bestmove after stop. Give it a short grace period before failing.
        pending.timer = setTimeout(() => {
          if (this.pending === pending) this.failSearch(new Error('stockfish-search-timeout'))
        }, 1200)
      }, this.searchTimeoutMs)
      this.pending = pending
      try {
        this.worker!.postMessage('position fen ' + fen)
        this.worker!.postMessage(this.searchNodes > 0 ? 'go nodes ' + this.searchNodes : this.searchTimeMs > 0 ? 'go movetime ' + this.searchTimeMs : 'go depth ' + this.searchDepth)
      } catch (error) {
        this.pending = null; this.state = 'failed'; this.startup = null
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }
  stop() { if (this.state === 'searching' && this.worker) this.worker.postMessage('stop') }
  destroy() {
    if (this.startupTimer !== null) clearTimeout(this.startupTimer)
    this.startupTimer = null
    if (this.pending) { if (this.pending.timer) clearTimeout(this.pending.timer); this.pending.reject(new Error('engine-destroyed')); this.pending = null }
    this.worker?.terminate(); this.worker = null; this.startup = null; this.state = 'destroyed'
  }
  private failSearch(error: Error) {
    if (!this.pending) return
    const pending = this.pending; if (pending.timer) clearTimeout(pending.timer); this.pending = null; this.state = 'failed'
    this.worker?.terminate(); this.worker = null; this.startup = null; pending.reject(error)
  }
}
