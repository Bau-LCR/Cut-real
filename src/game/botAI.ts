export type BotArchetype = 'scavenger' | 'skirmisher' | 'hunter' | 'tactician' | 'elite'

export interface BotProfile {
  archetype: BotArchetype
  speed: number
  thinkInterval: number
  fireInterval: number
  engageRange: number
  damageScale: number
  lootPriority: number
}

export interface BotPosition {
  x: number
  z: number
  hp: number
}

const PROFILES: BotProfile[] = [
  { archetype: 'scavenger', speed: 3.25, thinkInterval: .62, fireInterval: .92, engageRange: 42, damageScale: .72, lootPriority: 1.35 },
  { archetype: 'skirmisher', speed: 3.85, thinkInterval: .42, fireInterval: .72, engageRange: 52, damageScale: .88, lootPriority: 1.05 },
  { archetype: 'hunter', speed: 4.35, thinkInterval: .34, fireInterval: .62, engageRange: 64, damageScale: 1, lootPriority: .82 },
  { archetype: 'tactician', speed: 4.05, thinkInterval: .28, fireInterval: .68, engageRange: 72, damageScale: 1.08, lootPriority: .9 },
  { archetype: 'elite', speed: 4.8, thinkInterval: .22, fireInterval: .5, engageRange: 82, damageScale: 1.18, lootPriority: .68 },
]

/** Distribución determinista para que cada participante conserve su estilo durante la partida. */
export function getBotProfile(index: number): BotProfile {
  const normalized = Math.abs(Math.trunc(index)) % 100
  const archetype: BotArchetype = normalized < 18 ? 'scavenger'
    : normalized < 52 ? 'skirmisher'
      : normalized < 76 ? 'hunter'
        : normalized < 92 ? 'tactician' : 'elite'
  return PROFILES.find(profile => profile.archetype === archetype)!
}

export interface PositionedAgent<T extends BotPosition = BotPosition> {
  value: T
  x: number
  z: number
}

export type SpatialBuckets<T> = Map<string, T[]>

const cellKey = (x: number, z: number, size: number) => `${Math.floor(x / size)}:${Math.floor(z / size)}`

/** Índice espacial sencillo: reduce búsquedas de vecinos a las celdas cercanas. */
export function buildSpatialBuckets<T extends { root: { position: { x: number; z: number } }; hp: number }>(
  agents: T[],
  cellSize = 14,
): SpatialBuckets<T> {
  const buckets: SpatialBuckets<T> = new Map()
  for (const agent of agents) {
    if (agent.hp <= 0) continue
    const { x, z } = agent.root.position
    const key = cellKey(x, z, cellSize)
    const bucket = buckets.get(key)
    if (bucket) bucket.push(agent)
    else buckets.set(key, [agent])
  }
  return buckets
}

export function nearbyAgents<T>(
  buckets: SpatialBuckets<T>,
  x: number,
  z: number,
  radius = 14,
  cellSize = 14,
): T[] {
  const minX = Math.floor((x - radius) / cellSize)
  const maxX = Math.floor((x + radius) / cellSize)
  const minZ = Math.floor((z - radius) / cellSize)
  const maxZ = Math.floor((z + radius) / cellSize)
  const found: T[] = []
  for (let cx = minX; cx <= maxX; cx++) {
    for (let cz = minZ; cz <= maxZ; cz++) {
      const bucket = buckets.get(`${cx}:${cz}`)
      if (bucket) found.push(...bucket)
    }
  }
  return found
}

export function nearestTarget<T extends { hp: number; root: { position: { x: number; z: number } } }>(
  origin: { x: number; z: number },
  candidates: T[],
  player: { x: number; z: number },
  maxDistance: number,
): { target: T | null; isPlayer: boolean; distance: number } {
  let target: T | null = null
  let bestSq = maxDistance * maxDistance
  for (const candidate of candidates) {
    if (candidate.hp <= 0) continue
    const dx = candidate.root.position.x - origin.x
    const dz = candidate.root.position.z - origin.z
    const distanceSq = dx * dx + dz * dz
    if (distanceSq < bestSq) {
      bestSq = distanceSq
      target = candidate
    }
  }
  const px = player.x - origin.x
  const pz = player.z - origin.z
  const playerSq = px * px + pz * pz
  if (playerSq < bestSq) return { target: null, isPlayer: true, distance: Math.sqrt(playerSq) }
  return { target, isPlayer: false, distance: target ? Math.sqrt(bestSq) : Infinity }
}

export function nearestUnopened<T extends { open: boolean; group: { position: { x: number; z: number } } }>(
  origin: { x: number; z: number },
  chests: T[],
  maxDistance: number,
): T | null {
  let selected: T | null = null
  let bestSq = maxDistance * maxDistance
  for (const chest of chests) {
    if (chest.open) continue
    const dx = chest.group.position.x - origin.x
    const dz = chest.group.position.z - origin.z
    const distanceSq = dx * dx + dz * dz
    if (distanceSq < bestSq) {
      bestSq = distanceSq
      selected = chest
    }
  }
  return selected
}

export function fireCooldown(profile: BotProfile, random = Math.random): number {
  return profile.fireInterval * (.82 + random() * .36)
}
