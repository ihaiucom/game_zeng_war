// Sample Catmull-Rom once. Both simulation and terrain use arc-length coordinates.
export function route(points) {
  const p = [points[0], ...points, points.at(-1)]
  const nodes = []
  let length = 0
  function add(x, y) {
    const prev = nodes.at(-1)
    if (prev) length += Math.hypot(x - prev.x, y - prev.y)
    nodes.push({ x, y, d: length })
  }
  for (let i = 1; i < p.length - 2; i++) {
    for (let j = 0; j < 16; j++) {
      const t = j / 16
      const at = (k) => {
        const a = p[i - 1][k],
          b = p[i][k],
          c = p[i + 1][k],
          d = p[i + 2][k]
        return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
      }
      add(at(0), at(1))
    }
  }
  add(...points.at(-1))
  return { nodes, length }
}

export function locate(path, d, offset = 0) {
  let lo = 0,
    hi = path.nodes.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (path.nodes[mid].d < d) lo = mid
    else hi = mid
  }
  const a = path.nodes[lo],
    b = path.nodes[hi]
  const t = (d - a.d) / (b.d - a.d),
    r = offset / (b.d - a.d)
  return [a.x + (b.x - a.x) * t - r * (b.y - a.y), a.y + (b.y - a.y) * t + r * (b.x - a.x)]
}
