// One sample per 64 world units. Terrain, models and minimap all use this grid.
const dark = 28,
  explored = 108
export function updateVision(sim, night) {
  if (!sim.fog) return
  const m = sim.m,
    width = m.width * 2,
    height = m.height * 2
  const fog = (sim.vision ??= { pixels: new Uint8Array(width * height).fill(dark), width, height })
  if (fog.next > sim.time && fog.night === night) return
  fog.next = sim.time + 0.12
  fog.night = night
  const { pixels } = fog
  for (let i = 0; i < pixels.length; i++) if (pixels[i] > explored) pixels[i] = explored
  for (const o of sim.units) {
    if (o.player !== 0 || o.dead || o.inside || o.hidden || (o.site && !o.site.started)) continue
    const x = (o.x - m.center[0]) / 64 - 0.5,
      y = (o.y - m.center[1]) / 64 - 0.5
    const r = (o.site ? 420 : (night ? o.stats.nsight : o.stats.sight) || 800) / 64
    const reach = Math.ceil(r + 2)
    for (let j = Math.max(0, Math.floor(y) - reach); j <= Math.min(height - 1, y + reach); j++) {
      for (let i = Math.max(0, Math.floor(x) - reach); i <= Math.min(width - 1, x + reach); i++) {
        const d = Math.sqrt((i - x) ** 2 + (j - y) ** 2)
        if (d >= r + 2) continue
        const index = j * width + i
        pixels[index] = Math.max(pixels[index], Math.min(255, Math.round(255 - (d - r + 2) * 56)))
      }
    }
  }
  fog.version = (fog.version || 0) + 1
}
export function visibility(sim, o) {
  if (
    !sim?.fog ||
    !sim.vision ||
    o?.x == null ||
    o.key === 'ghost' ||
    (o.group === 'units' && o.player === 0)
  )
    return 255
  const { pixels, width, height } = sim.vision
  const x = Math.floor((o.x - sim.m.center[0]) / 64),
    y = Math.floor((o.y - sim.m.center[1]) / 64)
  return x >= 0 && y >= 0 && x < width && y < height ? pixels[y * width + x] : dark
}
export const visible = (sim, o) => visibility(sim, o) > explored
