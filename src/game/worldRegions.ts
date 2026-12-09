export interface WorldRegion {
  id: 'downtown' | 'desert' | 'snow' | 'autumn' | 'wetland'
  name: string
  x: number
  z: number
  radius: number
  ground: number
  accent: number
  landmark: string
}

export const WORLD_REGIONS: readonly WorldRegion[] = [
  { id: 'downtown', name: 'Distrito Central', x: 0, z: 0, radius: 112, ground: 0x718c65, accent: 0x65c5d2, landmark: 'Plaza de aparición' },
  { id: 'desert', name: 'Dunas del Sol', x: -315, z: -300, radius: 88, ground: 0xb99a67, accent: 0xd4b77c, landmark: 'Puesto de combustible' },
  { id: 'snow', name: 'Cumbre Boreal', x: 315, z: -300, radius: 88, ground: 0xc7d4d7, accent: 0xe6f0f3, landmark: 'Observatorio' },
  { id: 'autumn', name: 'Bosque Carmesí', x: -315, z: 300, radius: 88, ground: 0x9b7650, accent: 0x9d583c, landmark: 'Campamento forestal' },
  { id: 'wetland', name: 'Humedal Esmeralda', x: 315, z: 300, radius: 88, ground: 0x557b70, accent: 0x85a69a, landmark: 'Estación científica' },
] as const

export function getWorldRegionAt(x: number, z: number): WorldRegion {
  let closest = WORLD_REGIONS[0]
  let closestDistance = Infinity
  for (const region of WORLD_REGIONS) {
    const distance = Math.hypot(x - region.x, z - region.z)
    if (distance < closestDistance) {
      closest = region
      closestDistance = distance
    }
  }
  return closest
}
