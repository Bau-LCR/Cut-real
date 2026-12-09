export function riverCenterZ(x: number): number {
  return Math.sin(x * 0.012) * 64 + 95
}

export function terrainHeightAt(x: number, z: number): number {
  const rolling = Math.sin(x * .0084) * 2.8 + Math.cos(z * .0076) * 2.4 + Math.sin((x + z) * .0042) * 3.2
  const hillA = Math.max(0, 1 - Math.hypot(x - 165, z + 130) / 120) * 24
  const hillB = Math.max(0, 1 - Math.hypot(x + 235, z - 175) / 140) * 30
  const hillC = Math.max(0, 1 - Math.hypot(x - 15, z - 325) / 105) * 21
  const riverDistance = Math.abs(z - riverCenterZ(x))
  const riverCut = riverDistance < 19 ? (1 - riverDistance / 19) * 3.4 : 0
  const valley = Math.max(0, 1 - Math.abs(z - (Math.sin(x * .006) * 38 - 205)) / 34) * 2.2
  return rolling + hillA + hillB + hillC - riverCut - valley
}

export function riverBankOffset(): number {
  return 11
}
