export const tau = Math.PI * 2
export function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
export function paint(c) {
  c.lineJoin = 'round'
  c.lineCap = 'round'
  function ink(fill, line, w = 1) {
    if (fill) {
      c.fillStyle = fill
      c.fill()
    }
    if (line) {
      c.lineWidth = w
      c.strokeStyle = line
      c.stroke()
    }
  }
  function circle(x, y, r, h, fill, line, w) {
    c.beginPath()
    c.ellipse(x, y, r, h, 0, 0, tau)
    ink(fill, line, w)
  }
  function poly(pts, fill, line, w, close = true) {
    c.beginPath()
    for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1])
    if (close) c.closePath()
    ink(fill, line, w)
  }
  const line = (pts, color, width) => poly(pts, null, color, width, false)
  function path(str, fill, stroke, w = 1) {
    const p = new Path2D(str)
    if (fill) {
      c.fillStyle = fill
      c.fill(p)
    }
    if (stroke) {
      c.strokeStyle = stroke
      c.lineWidth = w
      c.stroke(p)
    }
  }
  function stops(g, colors) {
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v))
    return g
  }
  const grad = (y, h, ...colors) => stops(c.createLinearGradient(0, y, 0, h), colors)
  const glow = (x, y, r, ...colors) => stops(c.createRadialGradient(x, y, 0, x, y, r), colors)
  function at(x, y, s, fn, angle = 0) {
    c.save()
    c.translate(x, y)
    c.scale(s, s)
    c.rotate(angle)
    fn()
    c.restore()
  }
  return { circle, poly, line, path, grad, glow, at }
}
