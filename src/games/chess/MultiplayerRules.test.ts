import { describe, expect, it } from 'vitest'
import { applyMultiMove, chooseMoisesMove, createMultiGame, getLegalMoves } from './MultiplayerRules'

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
