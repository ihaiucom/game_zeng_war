import { clamp } from '../shared/terrain.js'

export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
export const mobile = (o) => o.group === 'units' && !o.dead && o.speed > 0
const step = 32
const coord = (m, x, y) => ({ x: m.center[0] + (x + 0.5) * step, y: m.center[1] + (y + 0.5) * step })
const cell = (m, p) => [Math.floor((p.x - m.center[0]) / step), Math.floor((p.y - m.center[1]) / step)]
const offsets = new Map()
function disc(r) {
  if (!offsets.has(r)) {
    const list = [],
      n = Math.ceil(r / step)
    for (let x = -n; x <= n; x++)
      for (let y = -n; y <= n; y++) {
        if (
          Math.hypot(Math.max(0, Math.abs(x) - 0.5), Math.max(0, Math.abs(y) - 0.5)) * step < r ||
          (!x && !y)
        )
          list.push([x, y])
      }
    offsets.set(r, list)
  }
  return offsets.get(r)
}

// Cells are combined in a separate layer so removing an object always
// reveals the original terrain, including impassable water and painted masks.
export function rebuildObstacles(sim) {
  const { m } = sim,
    width = m.width * 4
  sim.blocks = new Uint8Array(m.pathing.length)
  sim.clearance = new Map()
  for (const o of sim.actors) {
    if (o.dead || o.group === 'items' || (o.group === 'units' && !o.row?.building)) continue
    const path = o.motion.path || o.row?.pathing?.replaceAll('\\', '/').toLowerCase()
    const mask = sim.movement?.footprints?.[path]
    if (!mask && (path === 'none' || (o.group === 'doodads' && !path))) continue
    const size = o.row?.building ? Math.max(4, Math.round(o.radius / 16)) : 4
    const w = mask?.width || size,
      h = mask?.height || size
    const turns = o.group === 'units' ? 0 : Math.round((o.angle - 270) / 90)
    const c = Math.round(Math.cos((turns * Math.PI) / 2)),
      s = Math.round(Math.sin((turns * Math.PI) / 2))
    const scale = o.scale || [1, 1]
    const sx = Math.max(0.1, scale[0]),
      sy = Math.max(0.1, scale[1])
    const [cx, cy] = cell(m, o)
    const extent = Math.ceil(Math.max(w * sx, h * sy) / 2) + 1
    for (let y = Math.max(0, cy - extent); y <= Math.min(m.height * 4 - 1, cy + extent); y++)
      for (let x = Math.max(0, cx - extent); x <= Math.min(width - 1, cx + extent); x++) {
        const center = coord(m, x, y),
          dx = (center.x - o.x) / step,
          dy = (center.y - o.y) / step
        const i = Math.floor((dx * c + dy * s) / sx + w / 2),
          j = Math.floor((dy * c - dx * s) / sy + h / 2)
        if (i < 0 || i >= w || j < 0 || j >= h) continue
        const bits = mask ? mask.cells[j * w + i] : 2
        sim.blocks[y * width + x] |= (bits & 2 ? 2 | 64 | 128 : 0) | (bits & 4)
      }
  }
}
export function navigation(sim, a) {
  const m = sim.m,
    width = m.width * 4,
    height = m.height * 4
  const mask = a.mask,
    r = Math.round(Math.min(a.radius, 80))
  const key = mask + '/' + r
  if (!sim.clearance.has(key)) {
    const cache = new Uint8Array(m.pathing.length),
      around = disc(r)
    sim.clearance.set(key, (x, y) => {
      if (x < 0 || y < 0 || x >= width || y >= height) return false
      const i = y * width + x
      if (!cache[i]) {
        const ok = around.every(([dx, dy]) => {
          const j = i + dx + dy * width
          return (
            x + dx >= 0 &&
            x + dx < width &&
            y + dy >= 0 &&
            y + dy < height &&
            !((m.pathing[j] | sim.blocks[j]) & mask)
          )
        })
        cache[i] = ok ? 1 : 2
      }
      return cache[i] === 1
    })
  }
  return sim.clearance.get(key)
}
export function canStand(sim, a, p) {
  return navigation(sim, a)(...cell(sim.m, p))
}
export function landing(sim, a, goal, reserved = [], limit = 12) {
  const m = sim.m,
    pass = navigation(sim, a),
    [cx, cy] = cell(m, goal)
  let nearest,
    score = Infinity
  for (let radius = 0; radius <= limit; radius++) {
    for (let dx = -radius; dx <= radius; dx++)
      for (let dy = -radius; dy <= radius; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius || !pass(cx + dx, cy + dy)) continue
        const p = radius ? coord(m, cx + dx, cy + dy) : { x: goal.x, y: goal.y }
        const d = distance(goal, p)
        if (
          d >= score ||
          reserved.some((b) => b !== a && b.flying === a.flying && distance(b, p) < a.radius + b.radius + 1)
        )
          continue
        score = d
        nearest = p
      }
    if (nearest && score < radius * step + step / 2) break
  }
  return nearest
}
const neighbors = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
]
function push(queue, node) {
  let i = queue.length
  while (i > 0) {
    const parent = (i - 1) >> 1
    if (queue[parent].score <= node.score) break
    queue[i] = queue[parent]
    i = parent
  }
  queue[i] = node
}
function pop(queue) {
  const result = queue[0],
    last = queue.pop()
  if (queue.length) {
    let i = 0
    while (i * 2 + 1 < queue.length) {
      let j = i * 2 + 1
      if (j + 1 < queue.length && queue[j + 1].score < queue[j].score) j++
      if (last.score <= queue[j].score) break
      queue[i] = queue[j]
      i = j
    }
    queue[i] = last
  }
  return result
}
function search(m, start, end, pass, reach) {
  const width = m.width * 4,
    [sx, sy] = cell(m, start),
    [ex, ey] = cell(m, end)
  const remaining = (x, y) => Math.hypot(x - ex, y - ey)
  let best = { x: sx, y: sy, g: 0, score: 0 },
    gap = remaining(sx, sy)
  const queue = [best],
    dist = new Map([[sy * width + sx, 0]])
  for (let count = 0; queue.length && count < 16000; count++) {
    const cur = pop(queue)
    if (cur.g > dist.get(cur.y * width + cur.x)) continue
    const d = remaining(cur.x, cur.y)
    if (d < gap) {
      gap = d
      best = cur
    }
    if (d * step <= reach) break
    for (const [dx, dy] of neighbors) {
      const x = cur.x + dx,
        y = cur.y + dy,
        i = y * width + x
      const g = cur.g + (dx && dy ? Math.SQRT2 : 1)
      if (g >= (dist.get(i) ?? Infinity) || !pass(x, y)) continue
      if (dx && dy && (!pass(x, cur.y) || !pass(cur.x, y))) continue
      dist.set(i, g)
      push(queue, { x, y, g, score: g + remaining(x, y) * 1.04, prev: cur })
    }
  }
  const path = []
  for (let node = best; node.prev; node = node.prev) path.push(coord(m, node.x, node.y))
  if (!gap && pass(ex, ey)) path[0] = { x: end.x, y: end.y }
  return path.reverse()
}
export function findRoute(m, start, end, mask, blocked = new Set(), reach = 0) {
  const width = m.width * 4
  return search(
    m,
    start,
    end,
    (x, y) =>
      x >= 0 &&
      y >= 0 &&
      x < width &&
      y < m.height * 4 &&
      !(m.pathing[y * width + x] & mask) &&
      !blocked.has(y * width + x),
    reach
  )
}
// Supercover traversal. A diagonal crossing touches both adjacent cells.
function clearLine(m, start, end, pass) {
  let [x, y] = cell(m, start)
  const [ex, ey] = cell(m, end)
  const dx = end.x - start.x,
    dy = end.y - start.y,
    sx = Math.sign(dx),
    sy = Math.sign(dy)
  const tx = step / Math.abs(dx),
    ty = step / Math.abs(dy)
  let u = dx ? (m.center[0] + step * (x + (dx > 0 ? 1 : 0)) - start.x) / dx : Infinity
  let v = dy ? (m.center[1] + step * (y + (dy > 0 ? 1 : 0)) - start.y) / dy : Infinity
  while (x !== ex || y !== ey) {
    const horiz = y === ey || (x !== ex && u <= v + 1e-8),
      vert = x === ex || (y !== ey && v <= u + 1e-8)
    if (horiz && vert && (!pass(x + sx, y) || !pass(x, y + sy))) return false
    if (horiz) {
      x += sx
      u += tx
    }
    if (vert) {
      y += sy
      v += ty
    }
    if (!pass(x, y)) return false
  }
  return pass(x, y)
}
function simplify(m, start, path, pass) {
  const points = []
  for (let i = 0; i < path.length; i++) {
    let next = Math.min(i + 24, path.length - 1)
    while (next > i && !clearLine(m, start, path[next], pass)) next--
    points.push(path[next])
    start = path[next]
    i = next
  }
  return points
}
export function route(sim, a, goal, reach = 0, avoid = []) {
  if (!a.speed) return
  const pass = navigation(sim, a)
  const [gx, gy] = cell(sim.m, goal)
  const free = avoid.length
    ? (x, y) =>
        pass(x, y) &&
        !avoid.some(
          (b) => distance(b, x === gx && y === gy ? goal : coord(sim.m, x, y)) < a.radius + b.radius
        )
    : pass
  a.path =
    !reach && clearLine(sim.m, a, goal, free)
      ? [{ x: goal.x, y: goal.y }]
      : simplify(sim.m, a, search(sim.m, a, goal, free, reach), free)
  a.walkTo = { x: goal.x, y: goal.y }
  a.repath = sim.time + 0.4
  a.wait = 0
}
export const formations = { block: '方阵', line: '横队', column: '纵队', wedge: '楔形' }
export function formUp(sim, units, goal) {
  if (!units.length) return []
  const center = { x: 0, y: 0 }
  for (const u of units) {
    center.x += u.x / units.length
    center.y += u.y / units.length
  }
  const angle = Math.atan2(goal.y - center.y, goal.x - center.x),
    c = Math.cos(angle),
    s = Math.sin(angle)
  const spacing = Math.max(72, ...units.map((u) => 2 * u.radius + 12))
  const type = sim.formation,
    cols = type === 'column' ? 1 : type === 'line' ? units.length : Math.ceil(Math.sqrt(units.length))
  const slots = units.map((_, i) => {
    if (type === 'wedge') {
      const n = Math.ceil(i / 2)
      return { front: -0.72 * n, side: n * (i % 2 ? -0.78 : 0.78) }
    }
    const row = Math.floor(i / cols),
      rowSize = Math.min(cols, units.length - row * cols)
    return { front: -row, side: (i % cols) - (rowSize - 1) / 2 }
  })
  const front = slots.reduce((v, p) => v + p.front, 0) / units.length,
    side = slots.reduce((v, p) => v + p.side, 0) / units.length
  const pool = [...units],
    reserved = sim.movers.filter((a) => !units.includes(a) && !a.path.length && !a.dead),
    results = []
  for (const p of slots) {
    const offset = (p.side - side) * spacing,
      depth = (p.front - front) * spacing
    const to = { x: goal.x + c * depth - s * offset, y: goal.y + s * depth + c * offset }
    const cost = (a) =>
      Math.abs(-(a.x - center.x) * s + (a.y - center.y) * c - offset) -
      ((a.x - center.x) * c + (a.y - center.y) * s) * 0.3 +
      (a.row?.attacks?.[0]?.range > 180 && cols < units.length ? spacing * 2 : 0)
    const a = pool.reduce((x, y) => (cost(x) < cost(y) ? x : y))
    pool.splice(pool.indexOf(a), 1)
    const dest = landing(sim, a, to, reserved, 10)
    if (!dest) continue
    reserved.push({ ...dest, radius: a.radius, flying: a.flying })
    // In open terrain converge on the assigned lane first, then march in formation.
    let lane = null
    const length = distance(center, goal)
    if (units.length > 1 && length > spacing * 5) {
      const forward = Math.min(
        length * 0.55,
        Math.max(
          spacing * 2,
          distance(a, { x: center.x + dest.x - goal.x, y: center.y + dest.y - goal.y }) * 1.5
        )
      )
      const p = { x: dest.x - (length - forward) * c, y: dest.y - (length - forward) * s }
      const pass = navigation(sim, a)
      if (clearLine(sim.m, a, p, pass) && clearLine(sim.m, p, dest, pass)) lane = p
    }
    results.push({ a, dest, lane, angle: (angle * 180) / Math.PI })
  }
  return results
}

// Two front-line units can emerge from a bottleneck in reverse order.
// Exchange equivalent slots when doing so shortens their combined march.
export function regroup(sim) {
  const marching = sim.movers.filter(
    (a) => a.squad && a.walkTo && a.path.length && !a.dead && !a.target && !a.cast
  )
  for (let i = 0; i < marching.length; i++)
    for (let j = 0; j < i; j++) {
      const a = marching[i],
        b = marching[j]
      if (a.squad !== b.squad || a.mask !== b.mask || a.radius !== b.radius || distance(a, b) > 240) continue
      const x = a.walkTo,
        y = b.walkTo
      if (distance(a, x) ** 2 + distance(b, y) ** 2 < distance(a, y) ** 2 + distance(b, x) ** 2 + 1200)
        continue
      if (!clearLine(sim.m, a, y, navigation(sim, a)) || !clearLine(sim.m, b, x, navigation(sim, b))) continue
      route(sim, a, y)
      route(sim, b, x)
      if (a.march) a.march = y
      if (b.march) b.march = x
      if (a.patrol) a.patrol[1] = y
      if (b.patrol) b.patrol[1] = x
    }
}

// Integrate short steps and try tangential motion before replanning.
// A stopped unit is a local obstacle, never a permanent edit to the WPM.
export function advance(sim, a, dt, speed) {
  let left = dt * speed
  const crowd = sim.movers.filter(
    (b) => b !== a && !b.dead && a.flying === b.flying && distance(a, b) < a.radius + b.radius + left + 38
  )
  while (left > 0.0001 && a.path.length) {
    const goal = a.path[0],
      dist = distance(a, goal),
      len = Math.min(left, dist, 10)
    if (dist < 0.01) {
      a.path.shift()
      continue
    }
    const dir = Math.atan2(goal.y - a.y, goal.x - a.x)
    let moved = false
    for (const turn of [0, -0.55, 0.55, -1.05, 1.05, -1.57, 1.57]) {
      const p = { x: a.x + Math.cos(dir + turn) * len, y: a.y + Math.sin(dir + turn) * len }
      if (
        !canStand(sim, a, p) ||
        crowd.some((b) => distance(p, b) < Math.min(a.radius + b.radius, distance(a, b)) - 0.001)
      )
        continue
      if (turn && distance(goal, p) > dist - 0.01) continue
      a.x = p.x
      a.y = p.y
      a.angle = (dir * 180) / Math.PI
      if (!turn && dist <= len + 0.001) a.path.shift()
      left -= len
      moved = true
      break
    }
    if (!moved) {
      a.wait = (a.wait || 0) + dt
      if (a.wait > 0.28 && a.walkTo) {
        const old = a.walkTo
        route(
          sim,
          a,
          old,
          a.target ? Math.max(0, a.radius + a.target.radius) : 0,
          sim.movers.filter(
            (b) =>
              b !== a &&
              !b.dead &&
              a.flying === b.flying &&
              distance(a, b) < 320 &&
              (!b.path.length || b.wait > 0.05)
          )
        )
        if (!a.path.length && distance(a, old) > step && !a.target) a.walkTo = null
      }
      break
    }
    a.wait = 0
  }
  if (!a.path.length) {
    a.walkTo = null
    a.squad = null
    if (a.facing != null) {
      a.angle = a.facing
      a.facing = null
    }
    a.pace = null
  }
  a.mode = a.path.length ? 'walk' : 'stand'
}
