import { describe, expect, it } from 'vitest'
import { MoisesEngine } from './MoisesEngine'

class FakeWorker {
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: (() => void) | null = null
  commands: string[] = []
  terminated = false
  constructor(private readonly answer = 'bestmove e2e4 ponder e7e5') {}
  postMessage(command: string) {
    this.commands.push(command)
    if (command === 'uci') setTimeout(() => this.onmessage?.({ data: 'uciok' } as MessageEvent), 0)
    if (command === 'isready') setTimeout(() => this.onmessage?.({ data: 'readyok' } as MessageEvent), 0)
    if (command.startsWith('go depth ') || command.startsWith('go movetime ') || command.startsWith('go nodes ')) setTimeout(() => this.onmessage?.({ data: this.answer } as MessageEvent), 0)
  }
  terminate() { this.terminated = true }
}

describe('MoisesEngine', () => {
  it('completes the UCI handshake and returns a legal UCI move', async () => {
    const worker = new FakeWorker()
    const engine = new MoisesEngine('/engine/stockfish-19-single.js', () => worker as unknown as Worker)

    await engine.start()
    expect(engine.isReady).toBe(true)
    expect(worker.commands).toContain('uci')
    expect(worker.commands).toContain('setoption name Hash value 128')
    expect(worker.commands).toContain('setoption name Threads value 1')
    expect(worker.commands).toContain('setoption name Skill Level value 20')
    expect(worker.commands).toContain('setoption name UCI_LimitStrength value false')
    expect(worker.commands).toContain('isready')

    const move = await engine.search('startpos')
    expect(move).toBe('e2e4')
    expect(worker.commands).toContain('position fen startpos')
    expect(worker.commands).toContain('go depth 26')
    expect(engine.isReady).toBe(true)
    engine.destroy()
    expect(worker.terminated).toBe(true)
  })

  it('reports no legal move explicitly instead of inventing one', async () => {
    const worker = new FakeWorker('bestmove (none)')
    const engine = new MoisesEngine('/engine/stockfish-19-single.js', () => worker as unknown as Worker)
    await expect(engine.search('8/8/8/8/8/8/8/8 w - - 0 1')).resolves.toBe('(none)')
    engine.destroy()
  })

  it('searches without a movetime or wall-clock timeout', async () => {
    const worker = new FakeWorker()
    const engine = new MoisesEngine('/engine/stockfish-19-single.js', () => worker as unknown as Worker)
    await engine.search('startpos')
    expect(worker.commands).toContain('go depth 26')
    expect(worker.commands.some(command => command.startsWith('go movetime'))).toBe(false)
    engine.destroy()
  })
})


  it('keeps the full-strength search profile on mobile as well as desktop', async () => {
    const worker = new FakeWorker()
    const engine = new MoisesEngine('/engine/stockfish-19-single.js', () => worker as unknown as Worker, { mobile: true })

    await engine.start()
    expect(worker.commands).toContain('setoption name Hash value 64')
    expect(worker.commands).toContain('setoption name Skill Level value 20')
    expect(worker.commands).toContain('setoption name UCI_LimitStrength value false')

    await engine.search('startpos')
    expect(worker.commands).toContain('go depth 26')
    expect(worker.commands.some(command => command.startsWith('go movetime'))).toBe(false)
    engine.destroy()
  })

  it('keeps the desktop search profile unchanged when explicitly selected', async () => {
    const worker = new FakeWorker()
    const engine = new MoisesEngine('/engine/stockfish-19-single.js', () => worker as unknown as Worker, { mobile: false })

    await engine.search('startpos')
    expect(worker.commands).toContain('setoption name Hash value 128')
    expect(worker.commands).toContain('go depth 26')
    engine.destroy()
  })

  it('adapts only the RAM cache for low-memory devices, never depth or time', async () => {
    const worker = new FakeWorker()
    const engine = new MoisesEngine('/engine/stockfish-19-single.js', () => worker as unknown as Worker, { mobile: true, deviceMemoryGb: 4 })
    await engine.search('startpos')
    expect(worker.commands).toContain('setoption name Hash value 64')
    expect(worker.commands).toContain('setoption name Skill Level value 20')
    expect(worker.commands).toContain('go depth 26')
    expect(worker.commands.some(command => command.startsWith('go movetime'))).toBe(false)
    engine.destroy()
  })

  it('allocates a larger mobile hash only when device memory allows it', async () => {
    for (const [memory, expected] of [[2,32],[4,64],[8,128]] as const) {
      const worker = new FakeWorker()
      const engine = new MoisesEngine('/engine/stockfish-19-single.js', () => worker as unknown as Worker, { mobile: true, deviceMemoryGb: memory })
      await engine.start()
      expect(worker.commands).toContain('setoption name Hash value ' + expected)
      expect(worker.commands).toContain('go depth 26')
      engine.destroy()
    }
  })


describe('AssistantEngine profile', () => {
  it('uses a bounded node search for the stronger independent desktop profile', async () => {
    const worker = new FakeWorker()
    const engine = new MoisesEngine('/engine/stockfish-19-single.js', () => worker as unknown as Worker, { profile: 'assistant', mobile: false })
    await engine.search('startpos')
    expect(worker.commands).toContain('setoption name Hash value 256')
    expect(worker.commands).toContain('setoption name Skill Level value 20')
    expect(worker.commands).toContain('go nodes 1000000')
    expect(worker.commands.some(command => command.startsWith('go depth '))).toBe(false)
    engine.destroy()
  })

  it('keeps the assistant stronger than Moisés on mobile without excessive hash allocation', async () => {
    const worker = new FakeWorker()
    const engine = new MoisesEngine('/engine/stockfish-19-single.js', () => worker as unknown as Worker, { profile: 'assistant', mobile: true })
    await engine.search('startpos')
    expect(worker.commands).toContain('setoption name Hash value 64')
    expect(worker.commands).toContain('go movetime 15000')
    engine.destroy()
  })
})
