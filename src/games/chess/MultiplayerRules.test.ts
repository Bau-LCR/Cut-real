import { describe, expect, it } from 'vitest'
import { applyMultiMove, createMultiGame, getLegalMoves } from './MultiplayerRules'

describe('independent multiplayer chess rules', () => {
  for (const players of [3, 4, 5, 6] as const) {
    it(`builds a non-overlapping ${players}-seat board and advances clockwise`, () => {
      const state = createMultiGame(players)
      expect(state.seats).toHaveLength(players)
      expect(new Set(state.cells).size).toBe(state.cells.length)
      expect(new Set(state.pieces.map(p => p.x + ',' + p.y)).size).toBe(state.pieces.length)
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
