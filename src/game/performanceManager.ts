export interface QualitySettings {
  pixelRatio: number
  shadows: boolean
  shadowMapSize: 1024 | 2048
  farBotAnimationStep: number
}

/** Ajustes conservadores para mantener fluidez en equipos de distintas capacidades. */
export function getWorldQuality(devicePixelRatio: number, viewportWidth: number): QualitySettings {
  const compact = viewportWidth < 1100
  const highDensity = devicePixelRatio >= 2
  return {
    pixelRatio: Math.min(devicePixelRatio || 1, compact || highDensity ? 1.15 : 1.4),
    shadows: true,
    shadowMapSize: compact ? 1024 : 2048,
    farBotAnimationStep: compact ? 3 : 2,
  }
}

export function shouldAnimateBot(distanceToPlayer: number, frame: number, step: number): boolean {
  return distanceToPlayer < 90 || frame % Math.max(1, step) === 0
}
