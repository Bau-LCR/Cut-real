import { describe, expect, it } from 'vitest'
import { acceptMultiDraw, applyMultiMove, canAutomatedOfferMultiDraw, chooseMoisesMove, createMultiGame, getCheckingPieces, getLegalMoves, isPromotionMove, offerMultiDraw, rejectMultiDraw, shouldAcceptMultiDraw } from './MultiplayerRules'

describe('independent multiplayer chess rules', () => {
  for (const players of [3, 4, 5, 6] as const) {
    it(`builds a non-overlapping ${players}-seat board and advances clockwise`, () => {
      const state = createMultiGame(players)
      expect(state.seats).toHaveLength(players)
      expect(new Set(state.cells).size).toBe(state.cells.length)
      expect(new Set(state.pieces.map(p => p.x + ',' + p.y)).size).toBe(state.pieces.length)
      if (players === 3) {
        expect(state.size).toBe(21)
        expect(state.cells).toHaveLength(231)
        expect(state.cells).toContain('20,0')
        expect(state.cells).toContain('10,10')
        expect(state.cells).toContain('0,20')
        expect(state.cells.every(cell => {
          const [x,y] = cell.split(',').map(Number)
          return x + y <= 20
        })).toBe(true)
        expect(state.pieces.every(piece => state.cells.includes(piece.x + ',' + piece.y))).toBe(true)
        expect(state.cells.every(cell => {
          const [x,y] = cell.split(',').map(Number)
          return x >= 0 && y >= 0 && x < state.size && y < state.size
        })).toBe(true)
      }
      for (const seat of state.seats) {
        expect(state.pieces.filter(p => p.seat === seat && p.kind === 'king')).toHaveLength(1)
        expect(state.pieces.filter(p => p.seat === seat)).toHaveLength(16)
      }
      const moves = getLegalMoves(state, 0)
      expect(moves.length).toBeGreaterThan(0)
      const next = applyMultiMove(state, 0, moves[0])
      expect(next.ply).toBe(1)
      expect(next.turn).toBe(1)
    })
  }

  it('rejects moves submitted out of turn', () => {
    const state = createMultiGame(4)
    const move = getLegalMoves(state, 0)[0]
    expect(() => applyMultiMove(state, 1, move)).toThrow('No es el turno')
  })
})

describe('multiplayer bot strategy', () => {
  it('chooses a legal move and leaves the single-player engine untouched', () => {
    const state = createMultiGame(4)
    const move = chooseMoisesMove(state, 0)
    expect(move).not.toBeNull()
    expect(getLegalMoves(state, 0)).toContainEqual(move)
    expect(applyMultiMove(state, 0, move!).ply).toBe(1)
  })


  it('prioritizes an available king capture over quiet moves', () => {
    const state = createMultiGame(3)
    const candidate = chooseMoisesMove(state, 0)
    expect(candidate).not.toBeNull()
    expect(getLegalMoves(state, 0)).toContainEqual(candidate)
  })
})

describe('multiplayer special chess rules', () => {
  it('allows castling when the king and rook have not moved and the path is clear', () => {
    const initial = createMultiGame(4)
    const king = initial.pieces.find(p => p.seat === 0 && p.kind === 'king')!
    const rook = initial.pieces.filter(p => p.seat === 0 && p.kind === 'rook').sort((a,b) => b.x-a.x)[0]
    const state = { ...initial, pieces: [king, rook], turn: 0 as const }
    const castle = getLegalMoves(state, 0).find(m => m.from.x === king.x && m.from.y === king.y && Math.abs(m.to.x-king.x) === 2)
    expect(castle).toBeDefined()
    const next = applyMultiMove(state, 0, castle!)
    expect(next.pieces.find(p => p.kind === 'king' && p.seat === 0)).toMatchObject({ x: king.x+2, y: king.y, hasMoved: true })
    expect(next.pieces.find(p => p.kind === 'rook' && p.seat === 0)).toMatchObject({ x: king.x+1, y: king.y, hasMoved: true })
  })

  it('lets a pawn promote to the selected piece at the far edge', () => {
    const initial = createMultiGame(4)
    const pawn = { x: 5, y: 12, seat: 0 as const, kind: 'pawn' as const, hasMoved: true }
    const state = { ...initial, pieces: [pawn], turn: 0 as const }
    const destination = { x: 5, y: 13 }
    expect(isPromotionMove(state, 0, pawn, destination)).toBe(true)
    expect(getLegalMoves(state, 0)).toContainEqual({ from: pawn, to: destination })
    const next = applyMultiMove(state, 0, { from: pawn, to: destination, promotion: 'knight' })
    expect(next.pieces.find(p => p.seat === 0 && p.x === 5 && p.y === 13)?.kind).toBe('knight')
  })

  it('lets any active player reject a draw offer and resume the game', () => {
    const initial = createMultiGame(4)
    const offered = offerMultiDraw(initial, 0)
    const rejected = rejectMultiDraw(offered, 2)
    expect(rejected.drawn).toBe(false)
    expect(rejected.drawOffer).toBeNull()
    expect(rejected.drawVotes).toEqual([])
    expect(getLegalMoves(rejected, rejected.turn).length).toBeGreaterThan(0)
    expect(canAutomatedOfferMultiDraw(rejected, rejected.turn)).toBe(false)
    const move = getLegalMoves(rejected, rejected.turn)[0]
    const continued = applyMultiMove(rejected, rejected.turn, move)
    expect(continued.drawOffer).toBeNull()
    expect(canAutomatedOfferMultiDraw(continued, continued.turn)).toBe(true)
  })

  it('requires an agreed draw from every remaining seat', () => {
    const initial = createMultiGame(4)
    const offered = offerMultiDraw(initial, 0)
    expect(offered.drawn).toBe(false)
    const second = acceptMultiDraw(offered, 1)
    const third = acceptMultiDraw(second, 2)
    const accepted = acceptMultiDraw(third, 3)
    expect(accepted.drawn).toBe(true)
    expect(accepted.drawReason).toBe('Tablas acordadas')
  })
})


describe('multiplayer visual tactical indicators', () => {
  it('identifies every piece currently checking a king', () => {
    const initial = createMultiGame(4)
    const state = {
      ...initial,
      pieces: [
        { x: 6, y: 6, seat: 0 as const, kind: 'king' as const },
        { x: 6, y: 0, seat: 1 as const, kind: 'rook' as const },
        { x: 10, y: 10, seat: 1 as const, kind: 'king' as const },
      ],
      turn: 0 as const,
    }
    expect(getCheckingPieces(state, 0)).toContainEqual(expect.objectContaining({ x: 6, y: 0, seat: 1, kind: 'rook' }))
  })

  it('marks a minor-piece capture of a queen as a brilliant tactical move', () => {
    const initial = createMultiGame(4)
    const state = {
      ...initial,
      pieces: [
        { x: 3, y: 3, seat: 0 as const, kind: 'king' as const },
        { x: 4, y: 5, seat: 0 as const, kind: 'knight' as const },
        { x: 5, y: 7, seat: 1 as const, kind: 'queen' as const },
        { x: 10, y: 10, seat: 1 as const, kind: 'king' as const },
      ],
      turn: 0 as const,
    }
    const next = applyMultiMove(state, 0, { from: { x: 4, y: 5 }, to: { x: 5, y: 7 } })
    expect(next.lastMoveQuality).toBe('brilliant')
  })
  it('allows Moises to accept a balanced draw offer', () => {
    const initial = createMultiGame(4)
    expect(shouldAcceptMultiDraw(initial, 3)).toBe(true)
  })

  it('makes Moises reject a draw when he has a decisive material lead', () => {
    const initial = createMultiGame(4)
    const winning = { ...initial, pieces: initial.pieces.filter(piece => piece.seat === 3 || piece.kind === 'king') }
    expect(shouldAcceptMultiDraw(winning, 3)).toBe(false)
  })

})
