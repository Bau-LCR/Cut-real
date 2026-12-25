export type EngineInfo = { depth?: number; nodes?: number; score?: string }

type PendingSearch = {
  resolve: (bestMove: string) => void
  reject: (error: Error) => void
}

type WorkerFactory = (url: string) => Worker

/**
 * A single, explicit UCI session with Stockfish.
 * The engine distribution is loaded directly as a classic Web Worker.
 * No CDN, nested worker, network API, or Supabase call is involved in search.
 */
export class MoisesEngine {
  private worker: Worker | null = null
  private startup: Promise<void> | null = null
  private pending: PendingSearch | null = null
  private state: 'idle' | 'starting' | 'ready' | 'searching' | 'failed' | 'destroyed' = 'idle'
  private readonly workerUrl: string
  private readonly createWorker: WorkerFactory
  private startupTimer: ReturnType<typeof setTimeout> | null = null
  private startupReject: ((error: Error) => void) | null = null
  private infoListener?: (info: EngineInfo) => void
  private readonly lowMemoryDevice: boolean
  private readonly hashSizeMb: number
  private readonly searchDepth: number

  constructor(workerUrl: string, createWorker: WorkerFactory = url => new Worker(url)) {
    this.workerUrl = workerUrl
    this.createWorker = createWorker
    const memory = Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory || 0)
    const cores = Number(navigator.hardwareConcurrency || 0)
    this.lowMemoryDevice = memory > 0 ? memory <= 4 : cores > 0 && cores <= 4
    this.hashSizeMb = this.lowMemoryDevice ? 16 : 128
    this.searchDepth = 99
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
          this.startupReject = null
          reject(error)
        } else {
          this.startupReject = null
          this.state = 'ready'
          resolve()
        }
      }

      this.startupReject = reject
      try {
        const resolvedWorkerUrl = new URL(this.workerUrl, document.baseURI).href
        const worker = this.createWorker(resolvedWorkerUrl)
        this.worker = worker
        worker.onmessage = event => {
          const line = String(event.data ?? '').trim()
          if (line === 'uciok' && this.state === 'starting') {
            // Stockfish 19 full, single-threaded build. Threads is intentionally
            // not configured: this binary does not support shared-memory threads.
            worker.postMessage('setoption name Skill Level value 20')
            worker.postMessage('setoption name UCI_LimitStrength value false')
            worker.postMessage('setoption name Hash value ' + this.hashSizeMb)
            worker.postMessage('setoption name MultiPV value 1')
            worker.postMessage('isready')
            return
          }
          if (line === 'readyok' && this.state === 'starting') {
            finish()
            return
          }
          if (line.startsWith('info ')) {
            const depth = Number(line.match(/\bdepth (\d+)/)?.[1])
            const nodes = Number(line.match(/\bnodes (\d+)/)?.[1])
            const score = line.match(/\bscore (cp|mate) (-?\d+)/)
            this.infoListener?.({
              depth: Number.isFinite(depth) ? depth : undefined,
              nodes: Number.isFinite(nodes) ? nodes : undefined,
              score: score ? (score[1] === 'mate' ? 'M' : '') + score[2] : undefined,
            })
            return
          }
          if (line.startsWith('bestmove ')) {
            const pending = this.pending
            if (!pending) return
            this.pending = null
            const bestMove = line.split(/\s+/)[1] ?? '(none)'
            this.state = 'ready'
            if (bestMove !== '(none)' && bestMove !== '0000' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(bestMove)) {
              pending.resolve(bestMove)
            } else {
              pending.resolve('(none)')
            }
          }
        }
        worker.onerror = event => {
          const detail = event instanceof ErrorEvent && event.message ? event.message : 'No se pudo ejecutar el motor local.'
          const error = new Error('stockfish-worker-error: ' + detail)
          if (this.state === 'starting') finish(error)
          if (this.pending) this.failSearch(error)
          else {
            this.state = 'failed'
            worker.terminate()
            this.worker = null
            this.startup = null
          }
        }
        worker.onmessageerror = () => {
          const error = new Error('stockfish-worker-message-error')
          if (this.state === 'starting') finish(error)
          else if (this.pending) this.failSearch(error)
        }
        this.startupTimer = setTimeout(() => finish(new Error('stockfish-start-timeout')), 120000)
        // The official browser build is itself a Worker. Do not importScripts it
        // from a wrapper: that changes its WASM base URL and message lifecycle.
        worker.postMessage('uci')
      } catch (error) {
        finish(error instanceof Error ? error : new Error(String(error)))
      }
    })
    return this.startup
  }

  async search(fen: string): Promise<string> {
    await this.start()
    if (!this.worker || this.state !== 'ready') throw new Error('engine-not-ready')
    if (this.pending) throw new Error('engine-search-already-running')

    this.state = 'searching'

    return new Promise<string>((resolve, reject) => {
      // No movetime or wall-clock deadline: keep iterative deepening until
      // Stockfish completes the requested search depth.
      this.pending = { resolve, reject }
      try {
        this.worker!.postMessage('position fen ' + fen)
        this.worker!.postMessage('go depth ' + this.searchDepth)
      } catch (error) {
        this.pending = null
        this.state = 'failed'
        this.startup = null
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  stop() {
    if (this.state === 'searching' && this.worker) this.worker.postMessage('stop')
  }

  destroy() {
    if (this.startupTimer !== null) clearTimeout(this.startupTimer)
    this.startupTimer = null
    this.startupReject?.(new Error('engine-destroyed'))
    this.startupReject = null
    this.startup = null
    if (this.pending) {
      this.pending.reject(new Error('engine-destroyed'))
      this.pending = null
    }
    this.worker?.terminate()
    this.worker = null
    this.state = 'destroyed'
  }

  private failSearch(error: Error) {
    if (!this.pending) return
    const pending = this.pending
    this.pending = null
    this.state = 'failed'
    this.worker?.terminate()
    this.worker = null
    this.startup = null
    pending.reject(error)
  }
}
