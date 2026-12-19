import { themes } from './3d/themes.js'

// Signed height in map units. A shared grid keeps the 2D fallback, foliage
// placement and both 3D terrain buffers aligned with the same landforms.
const step = 12,
  radius = 120,
  stride = 2 * radius + 1
const index = (x, y) => (Math.round(y / step) + radius) * stride + Math.round(x / step) + radius
const clamp = (x) => Math.max(0, Math.min(1, x))
const trench = (d, width) => -16 * clamp((width - Math.abs(d)) / 18)
const forms = [
  (x, y) => trench(y - 331 - 15 * Math.cos(x * 0.022) - 8 * Math.sin(x * 0.039 + y * 0.02), 47),
  (x, y) => trench(x - 216 - 68 * Math.sin(y * 0.024), 58) + 36 * clamp((y - 255) / 48),
  (x, y, r) => trench(r - 304, 78) + trench(y - 363, 51),
  (x, y) => -16 * clamp((y + 34 * Math.sin(x * 0.027) - 24) / 66) - 8 * clamp((x - 485) / 45),
  (x, y) => 22 * clamp((Math.sin(x * 0.043 + y * 0.023) + Math.cos(y * 0.031) + 0.4) * 0.6),
  (x, y) => trench(Math.abs(x - 272 + 42 * Math.cos(y * 0.038)) - 86, 40) + 23 * clamp((y - 260) / 58),
  (x, y) => -22 * clamp((Math.abs(x - 276) + y * 0.64 - 153) / 35) + 24 * clamp((y - 295) / 50),
  (x, y, r) => trench(r - 167, 54) + trench(r - 405, 42),
  (x, y, r) => trench(y - 0.45 * x - 25 * Math.sin(x * 0.028), 39) + trench(r - 238, 33),
]

export function relief(map) {
  const safe = new Float32Array(stride * stride).fill(1)
  function flatten(x, y, size) {
    const span = Math.ceil((size + 32) / step)
    for (let i = -span; i <= span; i++)
      for (let j = -span; j <= span; j++) {
        const a = (Math.round(x / step) + i) * step,
          b = (Math.round(y / step) + j) * step
        const k = index(a, b)
        safe[k] = Math.min(safe[k], clamp((Math.hypot(a - x, b - y) - size) / 24))
      }
  }
  flatten(0, 0, 85)
  for (const side of [-1, 1]) {
    flatten(side * 548, 0, 38)
    flatten(side * 80, -288, 23)
    if (map.condition) flatten(side * 61, -274, 18)
    for (const dir of [-1, 1]) {
      flatten(side * 522, dir * 35, 18)
      for (const [x, y] of themes[map.index]?.lamps ?? []) flatten(side * x, dir * y, 22)
    }
    // The harbor's two piers land on the central island.
    if (map.index === 3) for (let y = 60; y <= 272; y += 24) flatten(0, side * y, 48 - y * 0.044)
  }
  for (const [x, y] of map.pads) flatten(x, y, 38)
  for (const lane of map.lanes) {
    flatten(lane.nodes[0].x, lane.nodes[0].y, 52)
    for (const p of lane.nodes) flatten(p.x, p.y, 29)
  }
  const form = forms[map.index] || forms[0]
  for (let i = -radius; i <= radius; i++)
    for (let j = -radius; j <= radius; j++) {
      const x = Math.abs(j * step),
        y = Math.abs(i * step)
      const hills = Math.max(0, x - 530, y - 390)
      const ridge = 0.54 + 0.23 * Math.sin(i * 0.31) + 0.17 * Math.cos(j * 0.29)
      const k = (i + radius) * stride + j + radius
      const z = form(x, y, Math.hypot(x, y))
      safe[k] *= Math.max(-19, z) + Math.min(150, hills * 0.55) * ridge
    }
  return (x, y) => (Math.max(Math.abs(x), Math.abs(y)) <= step * radius ? safe[index(x, y)] : 0)
}
