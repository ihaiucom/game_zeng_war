import { clamp } from '../shared/terrain.js'

export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
export const mobile = (o) => o?.group === 'units' && !o.dead && o.speed > 0
// Keep the target reference alive after arrival. Two radii prevent followers
// constantly starting and stopping when the leader makes small adjustments.
export function follow(a, b) {
  if (!mobile(a) || !mobile(b) || a === b || a.player !== b.player) return false
  a.following = b
  a.followSlot = null
  a.repath = 0
  a.waitingForLeader = false
  return true
}
export function advanceFollow(sim, a, dt, speed) {
  const b = a.following
  if (!mobile(b) || b.hidden) {
    a.following = null
    a.followSlot = null
    a.path = []
    a.walkTo = null
    a.mode = 'stand'
    return
  }
  const goal = a.followSlot?.dest || b
  const gap = a.followSlot ? 8 : a.radius + b.radius + 64
  if (distance(a, goal) <= gap + (a.waitingForLeader ? 72 : 0)) {
    a.path = []
    a.walkTo = null
    a.mode = 'stand'
    a.waitingForLeader = true
    a.angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
    if (a.orders?.length) {
      a.following = null
      a.followSlot = null
    }
    return
  }
  a.waitingForLeader = false
  if (a.repath <= sim.time && (!a.path.length || !a.walkTo || distance(a.walkTo, goal) > 48)) {
    route(sim, a, goal, Math.max(0, gap - 22))
    if (!a.path.length) a.repath = sim.time + 0.65
  }
  if (!a.mods.root && a.path.length) advance(sim, a, dt, speed)
  else a.mode = 'stand'
}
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
    if (o.site && !o.site.started) continue
    if (o.dead || o.hidden || o.group === 'items' || (o.group === 'units' && !o.row?.building)) continue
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
export function landing(sim, a, goal, reserved = [], limit = 12, spacing = 0) {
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
          reserved.some(
            (b) =>
              b !== a && b.flying === a.flying && distance(b, p) < Math.max(spacing, a.radius + b.radius + 1)
          )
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
// Reuse scratch space outside the simulation (and its snapshots). Each
// search is bounded by the actual grid, including long detours around bays.
const searchCosts = new WeakMap()
function search(m, start, end, pass, reach) {
  const width = m.width * 4,
    [sx, sy] = cell(m, start),
    [ex, ey] = cell(m, end)
  if (sx < 0 || sy < 0 || sx >= width || sy >= m.height * 4) return []
  let cost = searchCosts.get(m)
  if (cost?.length !== m.pathing.length) {
    cost = new Float64Array(m.pathing.length)
    searchCosts.set(m, cost)
  } else cost.fill(0)
  // Zero is undiscovered and -1 is settled. Octile distance is consistent
  // with the eight possible steps, so a settled cell never needs reopening.
  const remaining = (x, y) => {
    const dx = Math.abs(x - ex),
      dy = Math.abs(y - ey)
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy)
  }
  let best = { x: sx, y: sy, g: 1, score: 0 },
    gap = Infinity
  const queue = [best]
  cost[sy * width + sx] = 1
  while (queue.length) {
    const cur = pop(queue)
    const index = cur.y * width + cur.x
    if (cur.g !== cost[index]) continue
    cost[index] = -1
    const d = Math.hypot(cur.x - ex, cur.y - ey)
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
      if ((cost[i] && g >= cost[i]) || !pass(x, y)) continue
      if (dx && dy && (!pass(x, cur.y) || !pass(cur.x, y))) continue
      cost[i] = g
      push(queue, { x, y, g, score: g + remaining(x, y), prev: cur })
    }
  }
  const path = []
  for (let node = best; node.prev; node = node.prev) path.push(coord(m, node.x, node.y))
  if (!gap && pass(ex, ey) && distance(start, end) > 0.01) path[0] = { x: end.x, y: end.y }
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
// Flood from the mover to the first reachable approach cell. Unlike a route
// to a single goal, a partial path ending on the wrong bank is never a match.
export function reachableRoute(sim, a, goals, reach) {
  if (!goals.length) return
  const m = sim.m,
    width = m.width * 4,
    height = m.height * 4,
    pass = navigation(sim, a)
  const [sx, sy] = cell(m, a),
    start = sy * width + sx
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return
  const targets = new Map()
  const r = Math.ceil(reach / step)
  for (const goal of goals) {
    const [cx, cy] = cell(m, goal)
    for (let y = Math.max(0, cy - r); y <= Math.min(height - 1, cy + r); y++)
      for (let x = Math.max(0, cx - r); x <= Math.min(width - 1, cx + r); x++) {
        const i = y * width + x
        if (!targets.has(i) && pass(x, y) && distance(coord(m, x, y), goal) <= reach) targets.set(i, goal)
      }
  }
  if (!targets.size) return
  const prev = new Int32Array(width * height)
  const queue = new Int32Array(width * height)
  queue[0] = start
  prev[start] = -1
  let end = 1
  for (let j = 0; j < end; j++) {
    const i = queue[j],
      x = i % width,
      y = Math.floor(i / width)
    if (targets.has(i)) {
      const path = []
      for (let k = i; k !== start; k = prev[k] - 1) path.push(coord(m, k % width, Math.floor(k / width)))
      return { target: targets.get(i), path: simplify(m, a, path.reverse(), pass) }
    }
    for (const [dx, dy] of neighbors) {
      const k = i + dx + dy * width
      if (prev[k] || !pass(x + dx, y + dy)) continue
      if (dx && dy && (!pass(x + dx, y) || !pass(x, y + dy))) continue
      prev[k] = i + 1
      queue[end++] = k
    }
  }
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
  // Aim directly at the edge of the range circle on open ground. Snapping
  // that point to grid cells on each repath made chasing units zigzag.
  const length = distance(a, goal)
  const ratio = reach ? Math.max(0, 1 - reach / Math.max(1, length)) : 1
  const edge = reach ? { x: a.x + (goal.x - a.x) * ratio, y: a.y + (goal.y - a.y) * ratio } : goal
  a.path = clearLine(sim.m, a, edge, free)
    ? ratio
      ? [{ x: edge.x, y: edge.y }]
      : []
    : simplify(sim.m, a, search(sim.m, a, goal, free, reach), free)
  a.walkTo = { x: goal.x, y: goal.y }
  a.repath = sim.time + 0.4
  a.wait = 0
}
export const formations = { block: '方阵', line: '横队', column: '纵队', wedge: '楔形' }
// Prefer the effective ground attack (including research), then air or siege.
// A worker's tree-only attack isn't a combat weapon.
function combatRange(a) {
  const attacks = a.row?.attacks || []
  let fallback = Infinity
  for (const v of attacks) {
    if (v.enabled === false) continue
    const targets = v.targets?.split(',')
    if (!targets || targets.includes('ground')) return v.range || 80
    if (targets.includes('structure') || targets.includes('air')) fallback = Math.min(fallback, v.range || 80)
  }
  return fallback
}

function spacingFor(a) {
  // Selection rings and the model extend well beyond the pathing cylinder.
  const scale = Math.max(a.scale?.[0] || 1, a.scale?.[1] || 1) * (1 + (a.mods?.growth || 0))
  return Math.max(
    152,
    2 * a.radius + 48,
    scale * Math.max(132 * (a.row?.scale || 1), 108 * (a.motion?.selectionScale || 1))
  )
}

function formationSlots(type, members) {
  const sorted = members.sort((a, b) => a.range - b.range || b.forward - a.forward)
  const width = Math.ceil(Math.sqrt(sorted.length))
  const slots = []
  let row = 0
  for (let i = 0; i < sorted.length; row++) {
    let count =
      type === 'line' ? sorted.length : type === 'column' ? 1 : type === 'wedge' ? (row ? 2 : 1) : width
    if (type === 'block') {
      // Keep melee and back-line units in distinct ranks, even for a pair.
      const range = sorted[i].range
      for (let j = 1; j < count && i + j < sorted.length; j++) {
        const next = sorted[i + j].range
        if ((range <= 160 && next > 160) || next - range >= 200) {
          count = j
          break
        }
      }
    }
    const rank = sorted.slice(i, i + count)
    const ranges = type === 'line' ? [...new Set(rank.map((p) => p.range))] : []
    // Preserve left-to-right order within the rank to reduce crossings.
    rank.forEach((p) => {
      p.front = type === 'wedge' ? -0.8 * row : -row
      if (ranges.length > 1) p.front = (-0.65 * ranges.indexOf(p.range)) / (ranges.length - 1)
    })
    rank.sort((a, b) => a.side - b.side)
    rank.forEach((p, j) => {
      p.side = type === 'wedge' ? row * (j ? 0.8 : -0.8) : j - (rank.length - 1) / 2
      slots.push(p)
    })
    i += rank.length
  }
  return slots
}

export function formUp(sim, units, goal, queued = false, leader = null) {
  if (!units.length) return []
  const members = units.map((a) => {
    const last = queued && a.orders?.at(-1)
    const start = queued ? last?.target || last?.point || a.walkTo || a : a
    return { a, x: start.x, y: start.y, range: combatRange(a) }
  })
  const center = { x: 0, y: 0 }
  for (const u of members) {
    center.x += u.x / units.length
    center.y += u.y / units.length
  }
  const angle = leader?.path.length
      ? (leader.angle * Math.PI) / 180
      : Math.atan2(goal.y - center.y, goal.x - center.x),
    c = Math.cos(angle),
    s = Math.sin(angle)
  const spacing = Math.max(...units.map(spacingFor))
  for (const u of members) {
    u.side = -(u.x - center.x) * s + (u.y - center.y) * c
    u.forward = (u.x - center.x) * c + (u.y - center.y) * s
  }
  const slots = formationSlots(sim.formation || 'block', members)
  const front = leader
      ? Math.max(1, spacingFor(leader) / spacing)
      : slots.reduce((v, p) => v + p.front, 0) / units.length,
    side = slots.reduce((v, p) => v + p.side, 0) / units.length
  const reserved = sim.movers.filter((a) => !units.includes(a) && !a.path.length && !a.dead && !a.inside),
    results = []
  const length = distance(center, goal)
  const join = spacing * Math.max(2, (front - slots.at(-1).front) * 1.12 + 1)
  let longest = 0
  for (const member of slots) {
    const { a, side: lateral, front: rank } = member
    const offset = (lateral - side) * spacing,
      depth = (rank - front) * spacing * 1.12
    const to = { x: goal.x + c * depth - s * offset, y: goal.y + s * depth + c * offset }
    // Preserve some breathing room when an obstacle displaces a slot. In a
    // tight passage, fall back to physical clearance instead of losing orders.
    const dest =
      landing(sim, a, to, reserved, 10, units.length > 1 ? spacing * 0.84 : 0) ||
      (units.length > 1 && (landing(sim, a, to, reserved, 10) || landing(sim, a, goal, reserved, 20)))
    if (!dest) continue
    reserved.push({ ...dest, radius: a.radius, flying: a.flying })
    let lane = null
    if (!leader && units.length > 1 && length > join * 1.3) {
      lane = { x: dest.x - (length - join) * c, y: dest.y - (length - join) * s }
      lane.factor = distance(member, lane)
      longest = Math.max(longest, lane.factor)
    }
    results.push({ a, dest, lane, angle: (angle * 180) / Math.PI })
  }
  // Reach the first rank-aligned waypoints together, then move at the
  // squad's shared pace. Rear ranks otherwise catch up to the vanguard.
  for (const { lane } of results) if (lane) lane.factor = Math.max(0.2, lane.factor / (longest || 1))
  return results
}

export function marchTo(sim, a, dest, lane) {
  if (lane) {
    const pass = navigation(sim, a)
    if (clearLine(sim.m, a, lane, pass) && clearLine(sim.m, lane, dest, pass)) {
      a.path = [lane, dest]
      a.walkTo = dest
      a.repath = sim.time + 0.4
      a.wait = 0
      return
    }
  }
  route(sim, a, dest)
}

// Include individually rallied reinforcements. Keep the same slots while
// the leader is at rest so a follower can't continually displace its peers.
function groupFollowers(sim) {
  const groups = new Map()
  for (const a of sim.movers) {
    const b = a.following
    if (!b || a.dead || !mobile(b)) continue
    if (!groups.has(b)) groups.set(b, [])
    groups.get(b).push(a)
  }
  for (const [leader, group] of groups) {
    if (group.length < 2) {
      group[0].followSlot = null
      continue
    }
    const plan = group[0].followSlot?.plan
    if (
      plan &&
      plan.size === group.length &&
      plan.type === sim.formation &&
      group.every((a) => a.followSlot?.plan === plan) &&
      distance(plan, leader) < 80
    )
      continue
    const next = { x: leader.x, y: leader.y, type: sim.formation, size: group.length }
    for (const a of group) a.followSlot = null
    for (const { a, dest } of formUp(sim, group, leader, false, leader)) a.followSlot = { dest, plan: next }
  }
}

// Two front-line units can emerge from a bottleneck in reverse order.
// Exchange equivalent slots when doing so shortens their combined march.
export function regroup(sim) {
  groupFollowers(sim)
  const marching = sim.movers.filter(
    (a) => a.squad && a.walkTo && a.path.length && !a.dead && !a.target && !a.cast
  )
  for (let i = 0; i < marching.length; i++)
    for (let j = 0; j < i; j++) {
      const a = marching[i],
        b = marching[j]
      if (
        a.squad !== b.squad ||
        a.mask !== b.mask ||
        a.radius !== b.radius ||
        distance(a, b) > 240 ||
        combatRange(a) !== combatRange(b)
      )
        continue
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
  let left = dt * speed * (a.path[0]?.factor ?? 1)
  const crowd = sim.movers.filter(
    (b) =>
      b !== a &&
      !b.dead &&
      !b.inside &&
      a.flying === b.flying &&
      distance(a, b) < a.radius + b.radius + left + 38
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
    // A pathing cell edge can require sliding exactly along an axis.
    const axis = dir - Math.round(dir / (Math.PI / 2)) * (Math.PI / 2)
    for (const turn of [0, -0.55, 0.55, -1.05, 1.05, -axis, (Math.sign(axis) * Math.PI) / 2 - axis]) {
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
              !b.inside &&
              a.flying === b.flying &&
              distance(a, b) < 320 &&
              (!b.path.length || b.wait > 0.05)
          )
        )
        // A temporary wall of other movers can hide every exit from the
        // current cell. Don't discard the squad's destination in that case.
        if (!a.path.length && a.squad && distance(a, old) > step && crowd.some((b) => b.path.length))
          route(sim, a, old)
      }
      break
    }
    a.wait = 0
  }
  // A detour around another mover may finish at the edge of the goal
  // cell. Yield to passing troops before taking the last step into place.
  if (!a.path.length && a.squad && a.walkTo) {
    const gap = distance(a, a.walkTo)
    if (
      gap > 0.01 &&
      gap <= step &&
      clearLine(sim.m, a, a.walkTo, navigation(sim, a)) &&
      !crowd.some((b) => !b.path.length && distance(b, a.walkTo) < a.radius + b.radius)
    ) {
      a.path = [a.walkTo]
      a.wait = 0.08
    }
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
