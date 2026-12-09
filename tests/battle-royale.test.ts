import { describe, expect, it } from 'vitest'
import { buildSpatialBuckets, fireCooldown, getBotProfile, nearestTarget, nearestUnopened, nearbyAgents } from '../src/game/botAI'
import { getWorldRegionAt, WORLD_REGIONS } from '../src/game/worldRegions'
import { getWorldQuality, shouldAnimateBot } from '../src/game/performanceManager'
import { riverCenterZ, terrainHeightAt } from '../src/game/terrainSystem'

describe('Battle Royale bot AI', () => {
  it('distributes bots into five stable behavior profiles', () => {
    expect(getBotProfile(0).archetype).toBe('scavenger')
    expect(getBotProfile(25).archetype).toBe('skirmisher')
    expect(getBotProfile(60).archetype).toBe('hunter')
    expect(getBotProfile(85).archetype).toBe('tactician')
    expect(getBotProfile(98).archetype).toBe('elite')
    expect(getBotProfile(25)).toEqual(getBotProfile(125))
  })

  it('indexes living bots spatially and finds only local buckets', () => {
    const bots = [
      { hp: 100, root: { position: { x: 2, z: 3 } } },
      { hp: 100, root: { position: { x: 13, z: 3 } } },
      { hp: 0, root: { position: { x: 4, z: 3 } } },
      { hp: 100, root: { position: { x: 80, z: 80 } } },
    ]
    const grid = buildSpatialBuckets(bots)
    expect(nearbyAgents(grid, 2, 3, 14)).toHaveLength(2)
  })

  it('selects the closest opponent or the player without targeting eliminated bots', () => {
    const opponent = { hp: 100, root: { position: { x: 8, z: 0 } } }
    const eliminated = { hp: 0, root: { position: { x: 1, z: 0 } } }
    expect(nearestTarget({ x: 0, z: 0 }, [opponent, eliminated], { x: 20, z: 0 }, 40)).toMatchObject({ target: opponent, isPlayer: false, distance: 8 })
    expect(nearestTarget({ x: 0, z: 0 }, [opponent], { x: 4, z: 0 }, 40)).toMatchObject({ target: null, isPlayer: true, distance: 4 })
  })

  it('chooses only unopened chests within the search radius', () => {
    const chests = [
      { open: true, group: { position: { x: 1, z: 0 } } },
      { open: false, group: { position: { x: 12, z: 0 } } },
      { open: false, group: { position: { x: 30, z: 0 } } },
    ]
    expect(nearestUnopened({ x: 0, z: 0 }, chests, 20)).toBe(chests[1])
    expect(nearestUnopened({ x: 0, z: 0 }, chests, 5)).toBeNull()
  })

  it('uses faster but profile-specific combat cooldowns', () => {
    expect(fireCooldown(getBotProfile(98), () => 0)).toBeCloseTo(.41)
    expect(fireCooldown(getBotProfile(0), () => 1)).toBeCloseTo(1.0856)
  })
})

describe('Battle Royale world and performance', () => {
  it('defines the central district and four distinct regions', () => {
    expect(WORLD_REGIONS).toHaveLength(5)
    expect(getWorldRegionAt(-320, -300).id).toBe('desert')
    expect(getWorldRegionAt(320, 300).id).toBe('wetland')
  })

  it('caps pixel ratio and schedules distant bot animation less often', () => {
    expect(getWorldQuality(3, 900).pixelRatio).toBe(1.15)
    expect(getWorldQuality(1, 1600).pixelRatio).toBe(1)
    expect(shouldAnimateBot(20, 7, 3)).toBe(true)
    expect(shouldAnimateBot(150, 7, 3)).toBe(false)
    expect(shouldAnimateBot(150, 9, 3)).toBe(true)
  })
})


describe('Battle Royale terrain', () => {
  it('creates a continuous river path and a lower river valley', () => {
    expect(riverCenterZ(-200)).not.toBe(riverCenterZ(200))
    const x = 40
    const center = riverCenterZ(x)
    expect(terrainHeightAt(x, center)).toBeLessThan(terrainHeightAt(x, center + 24))
    expect(Number.isFinite(terrainHeightAt(120, -80))).toBe(true)
  })
})
