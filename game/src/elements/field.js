import { edge, ratio, stages } from './rules.js'

// The central floor is planar so the same projection works for touches and telegraphs.
export function arenaLand(stage) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1800
  const c = canvas.getContext('2d')
  c.fillStyle = 'black'
  c.fillRect(0, 0, 1800, 1800)
  c.translate(900, 900)
  const tau = 2 * Math.PI
  const scene = stages.indexOf(stage)
  const contour = (k) => {
    c.beginPath()
    for (let i = 0; i < 192; i++) {
      const { x, y } = edge(scene, (tau * i) / 192, k)
      c.lineTo(x, y)
    }
    c.closePath()
  }
  function ellipse(k, width, color) {
    contour(k)
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  }
  // This is the road mask sampled by the terrain shader, shared across both backends.
  c.save()
  contour(1)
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
  c.arc(0, 0, [102, 97, 75, 89, 115][scene], 0, tau)
  c.fillStyle = 'red'
  c.fill()
  c.lineWidth = 8
  c.strokeStyle = '#550000'
  c.stroke()
  for (const [x, y, r] of stage.pads) {
    c.beginPath()
    c.arc(x, y, r, 0, tau)
    c.fillStyle = scene === 1 ? '#420000' : '#980000'
    c.fill()
    c.strokeStyle = '#ed0000'
    c.lineWidth = 5
    c.stroke()
  }
  const height = (x, y) => {
    const d = ratio(scene, x, y)
    if (d < 1 && scene === 1 && stage.pads.some(([a, b, r]) => Math.hypot(x - a, y - b) < r * 0.72))
      return -12
    if (d <= 1.055) return 0
    const ridge = 30 * Math.cos(x * 0.027) * Math.sin(y * 0.022) + 15 * Math.cos(x * 0.04 + y * 0.05)
    const coast = [0, 3].includes(stage.index) ? 1.25 + 0.075 * Math.sin(x * 0.031 + y * 0.01) : 1.25
    if (d < coast || (scene === 3 && d < 2.15) || (scene === 2 && d < 1.58)) return -24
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
      { x, y } = edge(scene, a, k)
    if ((scene === 3 && k < 2.15) || (scene === 2 && k < 1.58)) continue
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
      edge(scene, a, k).x,
      edge(scene, a, k).y,
      -1,
      a,
      0.04 + rand() * 0.14,
      [1, 1, 1],
      2,
    ])
  }
  // Scene silhouettes use the shared cache, so advancing a floor never downloads a second model set.
  const landmark = (key, a, scale, z, offset = 1.05, tag = 1) => {
    const { x, y } = edge(scene, a, offset)
    objects.push([key, x, y, z, a + Math.PI, scale, stage.tint, tag])
  }
  for (let j = 0; j < 8; j++) {
    const a = (j * tau) / 8
    if (scene === 0 && j % 2) {
      landmark('banner', a, 0.76, 0, 1.01)
      for (let i = -1; i <= 1; i++) landmark(i ? 'tree' : 'oak', a + i * 0.09, 0.28, -8, 1.14, 2)
    }
    if (scene === 1) {
      landmark('brazier', a + Math.PI / 8, 0.9, -2, 1.015)
      landmark('rock', a + Math.PI / 8, 0.84, -20, 1.18, 2)
    }
    if (scene === 2) {
      landmark('lion', a, 0.31, -2, 1.014)
      landmark('plinth', a, 0.92, -14, 1.014, 8)
    }
    if (scene === 3 && j % 2 === 0) {
      for (const off of [-0.27, 0.27]) {
        landmark('plinth', a + off, 0.97, -11, 1.045, 8)
        landmark('crystal', a + off, 0.23, 0, 1.045, 6)
      }
    }
  }
  if (scene === 4)
    for (let j = 0; j < 5; j++) {
      const a = (j * tau) / 5 + Math.PI / 10
      landmark('lion', a, 0.38, -1, 1.04)
      landmark('brazier', a + 0.14, 0.63, -1, 1.07)
      landmark('brazier', a - 0.14, 0.63, -1, 1.07)
    }
  return { canvas, verts: new Float32Array(verts), faces: new Uint32Array(faces), objects }
}
