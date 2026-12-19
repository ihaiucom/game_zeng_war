import { relief } from '../relief.js'
import { themes } from './themes.js'
import { random } from '../paint.js'

const TAU = 2 * Math.PI
function canvas(n) {
  const a = document.createElement('canvas')
  a.width = a.height = n
  return a.getContext('2d')
}
export function runeTextures() {
  const result = []
  for (const type of ['pad', 'tower', 'ring', 'altar', 'shade', 'target']) {
    const c = canvas(256)
    c.translate(128, 128)
    function circle(r, fill, stroke, w) {
      c.beginPath()
      c.arc(0, 0, r, 0, TAU)
      if (fill) {
        c.fillStyle = fill
        c.fill()
      }
      if (stroke) {
        c.strokeStyle = stroke
        c.lineWidth = w
        c.stroke()
      }
    }
    if (type === 'shade') {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 128)
      g.addColorStop(0, '#010712ed')
      g.addColorStop(0.54, '#0208159d')
      g.addColorStop(1, '#03051600')
      circle(128, g)
    } else {
      const ring = type === 'ring' || type === 'target'
      if (!ring) {
        circle(119, '#0d151b88')
        circle(114, '#1e2937', '#121921', 6)
        const g = c.createLinearGradient(0, -112, 0, 112)
        for (const [i, v] of ['#fff3bc', '#a77734', '#584334', '#d39042', '#faf0a8'].entries())
          g.addColorStop(i / 4, v)
        circle(109, g)
        circle(103, '#304557', '#1b212b', 5)
        circle(79, '#111e28', '#8b8265', 4)
        const light = c.createRadialGradient(0, 0, 3, 0, 0, 72)
        light.addColorStop(0, '#a88247')
        light.addColorStop(1, '#3b403c')
        circle(71, light, '#ffe1a1', 3)
      } else {
        circle(108, null, 'white', 2)
        circle(80, null, 'white', 1.5)
        circle(113, null, 'white', 1)
      }
      for (let i = 0; i < 24; i++) {
        c.rotate(TAU / 24)
        c.beginPath()
        c.moveTo(-6, -97)
        c.lineTo(0, i % 3 ? -89 : -77)
        c.lineTo(6, -97)
        if (i % 3 === 0) {
          c.lineTo(0, -119)
          c.closePath()
        }
        c.strokeStyle = ring ? 'white' : '#ffdc89'
        c.lineWidth = i % 3 ? 2 : 4
        c.stroke()
        if (i % 3 === 0) {
          c.fillStyle = '#ffe785'
          c.fill()
        }
      }
      if (type === 'pad') {
        c.shadowColor = '#ffc954'
        c.shadowBlur = 14
        c.fillStyle = '#ffffdf'
        c.fillRect(-35, -8, 70, 16)
        c.fillRect(-8, -35, 16, 70)
      }
    }
    result.push(c.canvas)
  }
  return result
}
export async function effectAtlas(assets) {
  const images = runeTextures(),
    layers = {}
  for (const [name, file] of Object.entries(assets.pack.overlays ?? {})) {
    layers[name] = images.length
    images.push(await assets.image(file, 256))
  }
  return { images, layers }
}
export function landscape(map) {
  const c = canvas(1800)
  c.fillStyle = '#000'
  c.fillRect(0, 0, 1800, 1800)
  c.translate(900, 900)
  c.lineCap = c.lineJoin = 'round'
  for (const [w, r] of [
    [88, 27],
    [78, 56],
    [69, 97],
    [61, 137],
    [56, 193],
    [51, 255],
  ]) {
    c.lineWidth = map.condition ? w * 0.82 : w
    c.strokeStyle = 'rgb(' + r + ',0,0)'
    for (const lane of map.lanes) {
      c.beginPath()
      for (const p of lane.nodes) c.lineTo(p.x, p.y)
      c.stroke()
    }
  }
  const rand = random(8230 + (map.index || 0) * 41)
  const between = (a, b) => a + rand() * (b - a)
  const objects = []
  function add(name, x, y, s, h, tag = 1, tint = [1, 1, 1]) {
    objects.push({ name, x, y, s, h, tag, tint, angle: between(0, TAU) })
  }
  const height = relief(map)
  function shade(x, y, r) {
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, '#0000ff')
    g.addColorStop(1, '#0000ff00')
    c.fillStyle = g
    c.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (const [x, y] of map.pads) shade(x, y, 61)
  for (let i = 0; i < 1600; i++) {
    const x = between(-990, 990),
      y = between(-770, 770)
    const outside = Math.abs(x) > 552 || Math.abs(y) > 295
    const z = height(x, y)
    if (z < -4 || Math.hypot(x, y) < 124 || (Math.abs(x) < 100 && Math.abs(y) < 429)) continue
    if (map.lanes.some((l) => Math.hypot(x - l.nodes[0].x, y - l.nodes[0].y) < 94)) continue
    const rock = rand() < [0.31, 0.71, 0.49, 0.31, 0.78, 0.76, 0.43, 0.68, 0.73][map.index] || z > 9
    if (!outside) {
      if (!rock && ((Math.abs(x) < 438 && Math.abs(y) < 251) || rand() < 0.44)) continue
      if (map.lanes.some((l) => l.nodes.some((a) => Math.hypot(a.x - x, a.y - y) < (rock ? 46 : 91))))
        continue
      if (map.pads.some((p) => Math.hypot(p[0] - x, p[1] - y) < (rock ? 54 : 81))) continue
    }
    const h = height(x, y) - 2
    if ((map.condition === 'split' || map.condition === 'storm') && rock && rand() < 0.42) {
      add(
        'crystal',
        x,
        y,
        outside ? between(0.08, 0.26) : between(0.04, 0.09),
        h,
        6,
        map.condition === 'split' ? [1.6, 0.3, 2.4] : [0.32, 1.4, 2.7],
      )
    } else if (rock) {
      const s = outside ? between(0.23, 0.83) : between(0.066, 0.27)
      add('rock', x, y, s, h - 7 * s)
      shade(x, y, s * 101)
    } else {
      const crown = Math.max(Math.abs(x) - 475, Math.abs(y) - 275)
      const s = Math.min(
        outside ? between(0.21, 0.47) : between(0.14, 0.28),
        0.14 + Math.max(0, crown) * 0.002,
      )
      const key = rand() < 0.4 ? 'pine' : rand() < 0.54 ? 'oak' : 'tree'
      const tint = themes[map.index]?.leaves ?? (key === 'oak' ? [0.82, 1.02, 1.12] : [0.6, 1.03, 1.28])
      add(key, x, y, s, h, 2, rand() < 0.12 ? [1.66, 0.92, 0.43] : tint)
      shade(x, y, s * 152)
    }
  }
  for (let i = 0; i < 95; i++) {
    const x = between(-662, 662),
      y = (rand() > 0.5 ? 1 : -1) * (331 + 15 * Math.cos(0.022 * x) + between(-30, 30))
    if (Math.abs(x) > 90 && height(x, y) < -9 && [0, 3, 7].includes(map.index))
      add('lily', x, y, between(0.16, 0.44), height(x, y) + 0.7)
  }
  for (let i = 0; i < 1280; i++) {
    const x = between(-620, 620),
      y = between(-335, 335)
    if (
      height(x, y) < -2 ||
      rand() > [1, 0.31, 0.48, 0.76, 0.18, 0.28, 0.95, 0.33, 0.2][map.index] ||
      Math.hypot(x, y) < 94 ||
      map.pads.some((p) => Math.hypot(p[0] - x, p[1] - y) < 41)
    )
      continue
    if (map.lanes.some((l) => l.nodes.some((a) => Math.hypot(a.x - x, a.y - y) < 36))) continue
    add(
      rand() > 0.92 ? 'bush' : 'grass',
      x,
      y,
      between(0.07, 0.216),
      height(x, y) - 0.8,
      7,
      [0.98, 1.09, 0.84],
    )
  }
  for (const lane of map.lanes) {
    for (let j = 0; j < 122; j++) {
      const a = lane.nodes[Math.floor(rand() * (lane.nodes.length - 1))]
      const b = lane.nodes[lane.nodes.indexOf(a) + 1]
      const t = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI * 0.5
      const dist = between(29, 39) * (rand() > 0.5 ? 1 : -1)
      const x = a.x + Math.cos(t) * dist,
        y = a.y + Math.sin(t) * dist
      if (Math.hypot(x, y) > 77) add('rock', x, y, between(0.016, 0.073), height(x, y) - 0.52)
    }
  }
  const verts = [],
    faces = []
  const N = 240
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= N; j++) {
      const x = (j - N / 2) * 12,
        y = (i - N / 2) * 12
      const a = i * (N + 1) + j,
        b = a + N + 1
      verts.push(x, y, height(x, y))
      if (i < N && j < N) faces.push(a, b, a + 1, a + 1, b, b + 1)
    }
  return { canvas: c.canvas, objects, verts: new Float32Array(verts), faces: new Uint32Array(faces) }
}
