import { area, field } from './rules.js'

// The central floor is planar so the same projection works for touches and telegraphs.
export function arenaLand(stage) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1800
  const c = canvas.getContext('2d')
  c.fillStyle = 'black'
  c.fillRect(0, 0, 1800, 1800)
  c.translate(900, 900)
  const tau = 2 * Math.PI
  function ellipse(k, width, color) {
    c.beginPath()
    c.ellipse(0, 0, field.x * k, field.y * k, 0, 0, tau)
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  }
  // This is the road mask sampled by the terrain shader, shared across both backends.
  c.save()
  c.beginPath()
  c.ellipse(0, 0, field.x, field.y, 0, 0, tau)
  c.clip()
  function stroke(points, width, color = '#ce0000') {
    c.beginPath()
    for (const [x, y] of points) c.lineTo(x, y)
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  }
  switch (stage.index) {
    case 0:
      ellipse(0.76, 74, '#a00000')
      for (let i = 0; i < 8; i++) {
        c.rotate(tau / 8)
        stroke(
          [
            [119, 0],
            [i % 2 ? 333 : 283, 0],
          ],
          28,
        )
      }
      break
    case 1:
      // Broken radial plates around the furnace.
      ellipse(0.58, 228, '#cf0000')
      for (let i = 0; i < 10; i++) {
        c.rotate(tau / 10)
        stroke(
          [
            [100, 0],
            [200, 0],
            [238, 30],
            [273, 15],
            [500, 43],
          ],
          17,
          '#170000',
        )
      }
      break
    case 3:
      for (const side of [-1, 1]) {
        for (const width of [38, 5]) {
          c.beginPath()
          c.moveTo(-485, 0)
          c.bezierCurveTo(-255, side * 650, 255, -side * 650, 485, 0)
          c.strokeStyle = width === 38 ? '#ee0000' : '#260000'
          c.lineWidth = width
          c.stroke()
        }
      }
      ellipse(0.82, 14, 'red')
      break
    case 6:
      for (let i = 0; i < 2; i++) {
        c.rotate(Math.PI / 2)
        for (const side of [-1, 1]) {
          stroke(
            [
              [-490, side * 103],
              [490, side * 103],
            ],
            44,
          )
          stroke(
            [
              [-490, side * 158],
              [490, side * 158],
            ],
            8,
            'red',
          )
        }
      }
      for (const side of [-1, 1])
        stroke(
          [
            [side * 200, -185],
            [side * 394, 0],
            [side * 200, 185],
          ],
          28,
        )
      break
    case 8:
      ellipse(0.83, 56, '#bf0000')
      for (let i = 0; i < 5; i++) {
        c.rotate(tau / 5)
        stroke(
          [
            [118, -118],
            [276, 0],
            [118, 118],
          ],
          36,
          'red',
        )
        stroke(
          [
            [152, -55],
            [223, 0],
            [152, 55],
          ],
          8,
        )
      }
  }
  c.restore()
  ellipse(1, 32, 'red')
  ellipse(0.92, 6, 'red')
  c.beginPath()
  c.arc(0, 0, 150, 0, tau)
  c.fillStyle = 'red'
  c.fill()
  c.lineWidth = 8
  c.strokeStyle = '#550000'
  c.stroke()
  const height = (x, y) => {
    const d = area(x, y)
    if (d <= 1.055) return 0
    const ridge = 30 * Math.cos(x * 0.027) * Math.sin(y * 0.022) + 15 * Math.cos(x * 0.04 + y * 0.05)
    const coast = [0, 3].includes(stage.index) ? 1.25 + 0.075 * Math.sin(x * 0.031 + y * 0.01) : 1.25
    if (d < coast) return -24
    return Math.min(1, (d - coast) * 4) * (ridge + 42) - 15
  }
  const verts = [],
    faces = [],
    N = 180
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= N; j++) {
      const x = (j - N / 2) * 16,
        y = (i - N / 2) * 16,
        a = i * (N + 1) + j,
        b = a + N + 1
      verts.push(x, y, height(x, y))
      if (i < N && j < N) faces.push(a, b, a + 1, a + 1, b, b + 1)
    }
  const objects = []
  let seed = 910 + stage.index
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const woods = stage.index === 0 || stage.index === 3
  for (let i = 0; i < 420; i++) {
    const a = tau * rand(),
      k = 1.26 + rand() * 1.26,
      x = k * field.x * Math.cos(a),
      y = k * field.y * Math.sin(a)
    const key = rand() < 0.46 ? 'rock' : woods ? ['tree', 'pine', 'oak'][i % 3] : 'crystal'
    const scale = key === 'rock' ? 0.36 + rand() * 0.81 : 0.098 + rand() * 0.26
    objects.push([
      key,
      x,
      y,
      height(x, y) - 7,
      a,
      scale,
      key === 'crystal' ? stage.tint : [0.95, 1, 0.89],
      key === 'crystal' ? 6 : 2,
    ])
  }
  for (let i = 0; i < 200; i++) {
    const a = tau * rand(),
      k = 1 + rand() * 0.048
    objects.push([
      woods && i % 2 ? 'grass' : 'rock',
      k * field.x * Math.cos(a),
      k * field.y * Math.sin(a),
      -1,
      a,
      0.04 + rand() * 0.14,
      [1, 1, 1],
      2,
    ])
  }
  return { canvas, verts: new Float32Array(verts), faces: new Uint32Array(faces), objects }
}
