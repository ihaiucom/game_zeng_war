import { relief } from './relief.js'
import { paint, random, tau } from './paint.js'

// The fallback uses the same elevation samples as the 3D mesh.
function paintBiome(ctx, map, height, portrait) {
  const [soil, water] = [
    [],
    [0x913b29, 0xf45c1c],
    [0xaccce2, 0x3485cf],
    [0x388976, 0x119fbd],
    [0xd69d48, 0x996328],
    [0x7540a5, 0xb779ef],
    [0x96a85a, 0x4e8faf],
    [0x374e8a, 0x4b9bf3],
    [0x833d5d, 0xd93253],
  ][map.index]
  const layer = document.createElement('canvas')
  layer.width = layer.height = 241
  const ink = layer.getContext('2d')
  const image = ink.createImageData(241, 241)
  const data = image.data
  for (let i = 0; i < 241; i++)
    for (let j = 0; j < 241; j++) {
      const x = (j - 120) * 12,
        y = (i - 120) * 12
      const z = height(x, y)
      const tint = z < -5 ? water : soil
      const k = (i * 241 + j) * 4
      const light =
        z < -5
          ? 3 * (z + 14) + 8 * Math.cos(i + j * 0.6)
          : Math.min(48, z + height(x + 12, y) - height(x - 12, y))
      data[k] = (tint >> 16) + light
      data[k + 1] = ((tint >> 8) & 255) + light
      data[k + 2] = (tint & 255) + light
      data[k + 3] = z < -5 ? 247 : 194
    }
  ink.putImageData(image, 0, 0)
  ctx.save()
  if (portrait) ctx.rotate(Math.PI / 2)
  ctx.drawImage(layer, -1446, -1446, 2892, 2892)
  ctx.restore()
}

// A single cached painting, rebuilt only when the camera changes.
export function terrain(canvas, map, cam) {
  const { width, height, scale, cx, cy, project, portrait } = cam
  const density = Math.min(devicePixelRatio, 1.65, 2550 / Math.max(width, height))
  canvas.width = width * density
  canvas.height = height * density
  const c = canvas.getContext('2d', { alpha: false })
  c.scale(density, density)
  c.translate(cx, cy)
  c.scale(scale, scale)
  const { circle, poly, line, path, grad, glow, at } = paint(c)
  const rnd = random(8473),
    range = (a, b) => a + rnd() * (b - a),
    pick = (a) => a[Math.floor(rnd() * a.length)]
  const W = width / scale / 2,
    H = Math.max(height - cy, cy) / scale
  const X = portrait ? H : W,
    Y = portrait ? W : H
  const area = Math.min(3e6, 4 * W * H)
  c.fillStyle = grad(-H, H, '#25594b', '#599749', '#86ae4a', '#509448', '#154b42')
  c.fillRect(-W, -H, W * 2, H * 2)
  for (let i = 0; i < area / 4500; i++) {
    const x = range(-W, W),
      y = range(-H, H),
      r = range(34, 142)
    circle(
      x,
      y,
      r,
      r,
      glow(x, y, r, pick(['#caf16855', '#d9e35c55', '#10433255', '#72d85855']), '#618d4600'),
    )
  }
  for (let i = 0; i < area / 65; i++) {
    const x = range(-W, W),
      y = range(-H, H),
      r = range(0.6, 5)
    circle(x, y, r, r * 0.55, pick(['#37763c35', '#2b642f35', '#d0ea6136', '#f4ee922c', '#60813435']))
    if (i % 7 === 0)
      line([x - 3, y - 3, x, y, x + 1, y - 5], pick(['#bde6577d', '#2a733583', '#cff46e75']), 1.35)
  }
  function rock(x, y, size) {
    at(x, y, size, () => {
      circle(2, 2, 12, 5, '#15383773')
      poly([-10, -2, -7, -9, 0, -12, 8, -9, 11, -1, 6, 3, -7, 3], '#485963', '#2d4d43', 1.5)
      poly([-9, -2, -6, -9, 0, -11, 7, -8, 2, -5, -2, 1], '#899698')
      poly([-7, -8, -1, -12, 6, -9, 1, -7], '#ccd2aa')
      poly([1, -6, 7, -8, 8, -3, 4, 0], '#67767c')
    })
  }
  // A glacial stream winds through the outer banks.
  const stream = (x, s) =>
    s * (311 + 24 * Math.sin(x * 0.011 + s) + 10 * Math.sin(x * 0.028) + 0.00026 * x * x)
  const surface = relief(map)
  if (map.index) paintBiome(c, map, surface, portrait)
  else
    for (const s of [-1, 1]) {
      const pts = []
      for (let x = -X - 18; x < X + 20; x += 5) pts.push(...project(x, stream(x, s)))
      for (const [w, color] of [
        [119, '#48814c'],
        [109, '#b4b165'],
        [103, '#745f46'],
        [97, '#423f3c'],
        [90, '#a2e6bd'],
        [84, '#49bfb7'],
        [71, '#248f9f'],
        [51, '#1f8498'],
      ])
        line(pts, color, w)
      for (let i = 0; i < X * 1.2; i++) {
        const x = range(-X, X),
          d = range(-48, 48),
          [a, b] = project(x, stream(x, s) + d)
        if (Math.abs(d) > 39 && rnd() > 0.44) rock(a, b, range(0.35, 1.35))
        else
          line([a, b, a + range(2, 14), b], pick(['#a9fff869', '#b5fdd237', '#154e7733']), range(1, 2.2))
      }
      // Wooden footbridge.
      const x = s * 26,
        y = stream(x, s)
      at(
        ...project(x, y),
        1,
        () => {
          for (const a of [-24, 24]) line([a, -63, a, 60], '#4a3429', 7)
          for (let j = -6; j < 7; j++) {
            at(
              0,
              j * 10,
              1,
              () => {
                poly(
                  [-31, -5, 31, -5, 31, 5, -31, 5],
                  pick(['#b57436', '#a46332', '#c48642']),
                  '#5d402d',
                  1.6,
                )
                line([-28, -3, 29, -3], '#e8b96a', 1.4)
                line([-20, 1, range(1, 28), 1], '#60331788', 1)
                for (const k of [-24, 24]) circle(k, 0, 1.2, 1.2, '#49312c')
              },
              range(-0.04, 0.04),
            )
          }
          for (const a of [-30, 30])
            for (const b of [-55, 0, 55]) {
              line([a, b, a, b - 10], '#503024', 8)
              circle(a, b - 10, 4, 3, '#f0ba70', '#693f26', 1)
            }
        },
        portrait ? 1.57 : 0.05,
      )
    }
  const routes = map.lanes.map((l) => l.nodes.map((p) => project(p.x, p.y)))
  for (const [width, color] of [
    [71, '#487d34'],
    [65, '#a6b545'],
    [60, '#795732'],
    [56, '#bc8043'],
    [50, '#dfa55e'],
    [39, '#e9b971'],
  ]) {
    for (const pts of routes) line(pts.flat(), color, width)
  }
  for (const points of routes) {
    for (let j = 0; j < 1100; j++) {
      const i = Math.floor(rnd() * (points.length - 1))
      const [a, b] = points[i],
        [u, v] = points[i + 1]
      const angle = Math.atan2(v - b, u - a)
      const dist = j % 5 ? range(-25, 25) : (rnd() > 0.5 ? -1 : 1) * range(26, 39)
      const x = a - Math.sin(angle) * dist,
        y = b + Math.cos(angle) * dist
      if (Math.abs(dist) < 26) {
        const r = range(0.5, 3.5)
        circle(x, y, r, r * 0.63, pick(['#94572842', '#ffdb945a', '#c789464a', '#f6c77470']))
        if (j % 27 === 0)
          at(
            x,
            y,
            range(0.55, 1.2),
            () => {
              poly([-6, -1, -4, -4, 4, -4, 7, 0, 4, 3, -4, 3], '#d39b56', '#b4723866', 1)
              line([-5, -2, -3, -4, 4, -4], '#fbd48a', 1.4)
            },
            angle,
          )
      } else if (j % 20 === 0) rock(x, y, range(0.2, 0.55))
      else circle(x, y, range(1, 5), range(1, 3), pick(['#6a9436', '#9cb441', '#bdc94c']))
    }
    for (const i of [23, 26, 78, 81]) {
      const [x, y] = points[i],
        [u, v] = points[i + 1]
      at(x, y, 1, () => line([-3, -5, 2, 0, -3, 5], '#fff1b588', 2.8), Math.atan2(v - y, u - x))
    }
  }
  function pine(x, y, size, tone) {
    const palettes = [
      ['#124b3e', '#1f7350', '#41994c', '#84bb4c'],
      ['#143e3a', '#236549', '#308157', '#64ad63'],
      ['#224d32', '#3f803e', '#70aa3c', '#bbce50'],
    ]
    const [dark, low, mid, lit] = palettes[tone]
    at(x, y, size, () => {
      circle(6, 0, 27, 10, '#163c2bb0')
      line([0, -23, 0, -4], '#473727', 9)
      line([-2, -21, -2, -4], '#af7341', 3)
      for (let i = 0; i < 3; i++)
        at(0, -10 - 16 * i, 1 - i * 0.145, () => {
          path(
            'M0 -43 Q-12 -22 -25 -15 L-19 -14 L-30 -4 L-21 -4 L-24 1 L-11 0 L-6 5 L1 2 L12 6 L13 1 L26 0 L21 -6 L29 -6 Q12 -21 0 -43',
            dark,
            '#183f34',
            1.7,
          )
          path(
            'M0 -42 Q-10 -23 -23 -16 L-15 -16 L-26 -6 L-13 -8 L-15 -4 L-6 -6 L-2 0 L6 -5 L16 -2 L15 -7 L25 -7 L14 -16 L19 -15 Z',
            low,
          )
          path(
            'M-1 -41 Q-8 -25 -21 -17 L-15 -18 L-23 -9 L-9 -13 L-10 -8 L-1 -14 L5 -9 L4 -17 L14 -13 L10 -22 Z',
            mid,
          )
          path('M-1 -42 Q-9 -25 -19 -18 L-12 -20 L-17 -15 L-6 -21 L-7 -17 L-2 -22 L3 -20 Z', lit)
        })
    })
  }
  function shrub(x, y, r) {
    circle(x, y, r * 1.35, r * 0.57, '#214a32a6')
    for (let n = -1; n <= 1; n++) {
      const a = x + n * r * 0.67,
        b = y - r * (n ? 0.48 : 0.83)
      circle(a, b, r * 0.71, r * 0.64, '#316938', '#275831', 1)
      circle(a - 1, b - 2, r * 0.64, r * 0.52, '#6eaa39')
      circle(a - 3, b - r * 0.42, r * 0.41, r * 0.22, '#b5d948')
    }
  }
  const objects = []
  for (let j = 0; j < area / 1800; j++) {
    const x = range(-X, X),
      y = range(-Y, Y)
    const [a, b] = project(x, y)
    const outer = Math.abs(x) > 555 || Math.abs(y) > 365
    const bank = Math.abs(y - stream(x, Math.sign(y) || 1))
    if (map.index ? surface(x, y) < -3 : bank < 56) continue
    const edge = Math.abs(x) > 437 || Math.abs(y) > 249
    if (!edge && rnd() < 0.83) continue
    const type = rnd()
    const tree =
      type < ([0.66, 0.24, 0.52, 0.66, 0.16, 0.24, 0.72, 0.29, 0.21][map.index] ?? 0.66) && edge
    const size = range(0.57, outer ? 1.65 : 1.14)
    if (
      !outer &&
      (routes.some((arr) =>
        arr.some(([u, v]) => Math.hypot(a - u, b - v - (tree ? 26 : 0)) < (tree ? 67 : 48)),
      ) ||
        map.pads.some((p) => {
          const [u, v] = project(...p)
          return Math.hypot(a - u, b - v) < (tree ? 86 : 59)
        }) ||
        Math.hypot(a, b) < 118)
    )
      continue
    objects.push([
      b,
      () =>
        tree
          ? pine(a, b, size, pick([0, 1, 2]))
          : type > 0.78
            ? rock(a, b, size * 1.6)
            : shrub(a, b, size * 13),
    ])
  }
  objects.sort((a, b) => a[0] - b[0]).forEach((o) => o[1]())
  for (let j = 0; j < 220; j++) {
    const x = range(-W, W),
      y = range(-H, H)
    const wx = portrait ? y : x,
      wy = portrait ? -x : y
    if (map.index ? surface(wx, wy) < -2 : Math.abs(wy - stream(wx, Math.sign(wy) || 1)) < 60) continue
    if (routes.some((arr) => arr.some(([u, v]) => Math.hypot(x - u, y - v) < 35))) continue
    const color = pick(['#ffec87', '#ffe5da', '#dbabff', '#ff9962'])
    for (let n = 0; n < 4; n++) {
      const a = x + range(-9, 9),
        b = y + range(-7, 7)
      line([a, b, a + 2, b - 4], '#417136', 1.6)
      circle(a + 1, b - 4, 1.7, 1.4, color)
    }
  }
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.scale(canvas.width, canvas.height)
  c.fillStyle = glow(0.5, 0.48, 0.69, '#00000000', '#08233700', '#051a2a99')
  c.fillRect(0, 0, 1, 1)
}
