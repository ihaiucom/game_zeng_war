import { statsAt } from '../shared/catalog.js'
import { clamp } from '../shared/terrain.js'
import { flightSpeed } from './weapons.js'

const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y)
const combatant = (o) => o.group === 'units' && o.id !== 'sloc'
const step = 32
// A* on the map's native pathing samples. Keep diagonal moves out of blocked corners.
export function findRoute(m, start, end, mask, blocked = new Set(), reach = 0) {
  const w = m.width * 4,
    h = m.height * 4
  const toGrid = (p, i) => clamp(Math.floor((p - m.center[i]) / step), 0, (i ? h : w) - 1)
  const sx = toGrid(start.x, 0),
    sy = toGrid(start.y, 1),
    ex = toGrid(end.x, 0),
    ey = toGrid(end.y, 1)
  const root = sy * w + sx,
    goal = ey * w + ex
  const pass = (x, y) =>
    x >= 0 && x < w && y >= 0 && y < h && !(m.pathing[y * w + x] & mask) && !blocked.has(y * w + x)
  const cost = (x, y) => Math.hypot(x - ex, y - ey)
  const q = [{ i: root, x: sx, y: sy, g: 0, f: cost(sx, sy) }],
    dist = new Map([[root, 0]]),
    prev = new Map()
  let nearest = q[0],
    best = nearest.f
  for (let count = 0; q.length && count < 9500; count++) {
    let j = 0
    for (let k = 1; k < q.length; k++) if (q[k].f < q[j].f) j = k
    const cur = q[j],
      last = q.pop()
    if (j < q.length) q[j] = last
    if (cur.g > dist.get(cur.i)) continue
    const remaining = cost(cur.x, cur.y)
    if (remaining < best) {
      nearest = cur
      best = remaining
    }
    if (remaining <= reach / step) break
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const x = cur.x + a,
          y = cur.y + b,
          i = y * w + x
        if (!pass(x, y) || (a && b && (!pass(x, cur.y) || !pass(cur.x, y)))) continue
        const g = cur.g + (a && b ? 1.414 : 1)
        if (g >= (dist.get(i) ?? Infinity)) continue
        dist.set(i, g)
        prev.set(i, cur.i)
        q.push({ x, y, i, g, f: g + cost(x, y) * 1.08 })
      }
  }
  const path = []
  for (let i = nearest.i; i !== root; i = prev.get(i)) {
    path.push({ x: m.center[0] + ((i % w) + 0.5) * step, y: m.center[1] + (Math.floor(i / w) + 0.5) * step })
  }
  if (nearest.i === goal && pass(ex, ey)) path[0] = { x: end.x, y: end.y }
  return path.reverse()
}
function spawn(o, w) {
  const row = w.row(o)
  const stats = row?.stats ? statsAt(row, Math.max(o.level, 1), w.db.mechanics) : {}
  const max = Math.max(1, Math.round(stats.hp || row?.hp || 100)),
    hp = Math.round(max * (o.life < 0 || o.life === 255 ? 1 : o.life / 100))
  const mana = Math.round(stats.manan || 0)
  return {
    ...o,
    inventory: structuredClone(o.inventory),
    source: o,
    row,
    stats,
    max,
    hp,
    mana: o.mana < 0 ? mana : o.mana,
    maximumMana: mana,
    mode: hp ? 'stand' : 'death',
    speed: row?.building ? 0 : stats.spd || 0,
    flying: stats.moveheight > 30,
    target: null,
    path: [],
    cooldown: 0,
    check: 0,
    fire: null,
    swing: 0,
    dead: !hp,
  }
}
function stop(a) {
  a.path = []
  a.target = null
  a.fire = null
  a.walkTo = null
  a.mode = a.dead ? 'death' : 'stand'
}
function weapon(a, b) {
  return a.row?.attacks?.find(
    (v) =>
      v.enabled !== false &&
      (!v.targets || v.targets.includes(b.flying ? 'air' : b.row?.building ? 'structure' : 'ground'))
  )
}
function actionRange(a, b) {
  return b.group === 'items' ? 96 : Math.max(82, weapon(a, b)?.range || 80) + (b.row?.building ? 110 : 0)
}
function route(sim, a, b, reach = 0) {
  if (!a.speed) return
  const mask = a.flying ? 4 : 2
  a.path = findRoute(sim.m, a, b, mask, a.flying ? undefined : sim.blocked, reach)
  a.walkTo = { x: b.x, y: b.y }
  a.repath = sim.time + 0.45
}
export function prepareRun(w, previous) {
  const sim = previous || { time: 0, actors: [], shots: [], speed: 1 }
  const old = new Map(sim.actors.map((o) => [o.key, o]))
  sim.m = w.doc.terrain
  sim.paused = false
  sim.actors = w.doc.objects
    .filter((o) => o.id !== 'sloc')
    .map((o) => {
      const actor = old.get(o.key)
      return actor?.source === o ? actor : spawn(o, w)
    })
  const alive = new Set(sim.actors)
  sim.shots = sim.shots.filter((s) => alive.has(s.target) && alive.has(s.from))
  sim.blocked = new Set()
  for (const a of sim.actors) {
    if (
      a.dead ||
      (!a.row?.building &&
        !(a.group === 'destructibles' && a.row?.pathing !== 'none') &&
        !(a.group === 'doodads' && a.row?.pathing && a.row.pathing !== 'none'))
    )
      continue
    const [cx, cy] = sim.m.center,
      r = a.row?.building ? 100 : 44
    for (let j = Math.floor((a.y - cy - r) / step); j < Math.ceil((a.y - cy + r) / step); j++)
      for (let i = Math.floor((a.x - cx - r) / step); i < Math.ceil((a.x - cx + r) / step); i++)
        sim.blocked.add(j * sim.m.width * 4 + i)
  }
  for (const a of sim.actors) {
    if (a.target && !alive.has(a.target)) stop(a)
    if (a.target) route(sim, a, a.target, actionRange(a, a.target) * 0.8)
    else if (a.walkTo) route(sim, a, a.walkTo)
  }
  return sim
}
export function order(w, point, target) {
  const sim = w.run
  const units = sim.actors.filter((a) => w.selected.has(a.key) && combatant(a) && !a.dead)
  if (!units.length) return w.notify('先选择要下达指令的单位')
  let moved = false
  units.forEach((a, i) => {
    stop(a)
    if (
      target &&
      target !== a &&
      (target.group === 'items' ||
        target.group === 'destructibles' ||
        (target.player !== a.player && combatant(target))) &&
      !target.dead
    ) {
      if (target.group !== 'items' && !weapon(a, target)) return
      a.target = target
      route(sim, a, target, actionRange(a, target) * 0.78)
      moved = true
    } else if (point && a.speed) {
      const cols = Math.ceil(Math.sqrt(units.length)),
        rows = Math.ceil(units.length / cols)
      route(sim, a, {
        x: point.x + 72 * ((i % cols) - (cols - 1) / 2),
        y: point.y + 72 * (Math.floor(i / cols) - (rows - 1) / 2),
      })
      if (a.path.length) moved = true
    }
    a.check = sim.time + 1
  })
  if (!moved) w.notify('目标不可达，或单位无法执行该指令')
  else {
    w.marker = { ...point, t: performance.now() }
    w.speak(units[0], target ? 'yesattack' : 'yes')
  }
}
export function halt(w) {
  for (const a of w.run.actors)
    if (w.selected.has(a.key)) {
      stop(a)
      a.check = w.run.time + 2
    }
}
function pickup(a, b, w) {
  const slot = [0, 1, 2, 3, 4, 5].find((s) => !a.inventory.some((v) => v.slot === s))
  if (slot === undefined) w.notify('物品栏已满')
  else {
    a.inventory.push({ slot, id: b.id })
    b.hidden = true
    b.dead = true
    w.notify('拾取了' + (b.row?.name || b.id))
  }
  stop(a)
}
function damage(sim, a, b) {
  if (b.dead) return
  const atk = weapon(a, b)
  if (!atk) return
  const power = (atk.min + atk.max) / 2 + (a.stats.bonus || 0),
    def = Math.max(0, b.stats.def || 0)
  b.hp = Math.max(0, b.hp - Math.max(1, Math.round(power / (1 + 0.06 * def))))
  b.hit = sim.time + 0.16
  if (!b.hp) {
    b.dead = true
    stop(b)
    b.fell = sim.time
    if (b.group === 'destructibles' || b.row?.building) sim.rebuild = true
  }
}
function advance(a, dt) {
  let length = dt * a.speed
  while (length > 0 && a.path.length) {
    const p = a.path[0],
      dist = distance(a, p)
    a.angle = (Math.atan2(p.y - a.y, p.x - a.x) * 180) / Math.PI
    if (dist <= length) {
      a.x = p.x
      a.y = p.y
      a.path.shift()
      length -= dist
    } else {
      a.x += ((p.x - a.x) * length) / dist
      a.y += ((p.y - a.y) * length) / dist
      length = 0
    }
  }
  if (!a.path.length) a.walkTo = null
  a.mode = a.path.length ? 'walk' : 'stand'
}
export function tickRun(w, dt) {
  const sim = w.run
  if (!sim || sim.paused) return
  if (sim.rebuild) {
    sim.rebuild = false
    prepareRun(w, sim)
  }
  sim.time += dt
  const t = sim.time
  for (const shot of sim.shots)
    if (!shot.done && t >= shot.end) {
      shot.done = true
      shot.dest = { x: shot.target.x, y: shot.target.y }
      damage(sim, shot.from, shot.target)
    }
  sim.shots = sim.shots.filter((s) => t < s.end + (s.instant ? 1.6 : 0.65))
  for (const a of sim.actors) {
    if (a.dead || !combatant(a)) continue
    if (a.target?.dead) stop(a)
    if (!a.target && !a.path.length && t > a.check && a.row?.attacks?.length && a.player !== 15) {
      a.check = t + 0.55
      let nearest = a.acquire === -2 ? 200 : a.acquire > 0 ? a.acquire : Math.max(500, a.row.attacks[0].range)
      for (const b of sim.actors) {
        if (b.dead || !combatant(b) || a.player === b.player || b.player === 15 || !weapon(a, b)) continue
        const d = distance(a, b)
        if (d < nearest && (a.speed || d <= actionRange(a, b))) {
          nearest = d
          a.target = b
        }
      }
    }
    const b = a.target
    if (b) {
      const reach = actionRange(a, b)
      if (distance(a, b) <= reach) {
        a.path = []
        a.walkTo = null
        if (b.group === 'items') {
          pickup(a, b, w)
          continue
        }
        a.angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
        const atk = weapon(a, b)
        if (!atk) {
          stop(a)
          continue
        }
        if (a.cooldown <= t && !a.fire) {
          a.cooldown = t + Math.max(0.2, atk.cooldown || 1.5)
          a.fire = t + Math.min(atk.point || 0.25, atk.cooldown || 1)
          a.swing++
        }
        if (a.fire && t >= a.fire) {
          a.fire = null
          if (atk.model && atk.kind === 'instant') {
            damage(sim, a, b)
            sim.shots.push({
              key: 'impact-' + a.key + '-' + a.swing,
              model: atk.model,
              from: a,
              target: b,
              x: b.x,
              y: b.y,
              dest: { x: b.x, y: b.y },
              start: t,
              end: t,
              arc: 0,
              instant: true,
              done: true,
            })
          } else if (atk.model && atk.kind !== 'normal') {
            const [side, forward] = a.row.launch || [0, 0],
              rad = (a.angle * Math.PI) / 180
            const x = a.x + forward * Math.cos(rad) + side * Math.sin(rad),
              y = a.y + forward * Math.sin(rad) - side * Math.cos(rad)
            sim.shots.push({
              key: 'shot-' + a.key + '-' + a.swing,
              model: atk.model,
              from: a,
              target: b,
              x,
              y,
              start: t,
              end: t + Math.max(0.08, distance({ x, y }, b) / flightSpeed(atk)),
              arc: atk.arc || 0,
              ground: atk.kind === 'artillery',
            })
          } else damage(sim, a, b)
        }
        a.mode = a.fire || a.cooldown - t > (atk.cooldown || 1.5) * 0.38 ? 'attack' : 'stand'
        continue
      }
      a.fire = null
      if (a.speed && (!a.repath || a.repath < t) && (!a.path.length || distance(a.walkTo, b) > 64))
        route(sim, a, b, reach * 0.78)
      if (!a.path.length) {
        stop(a)
        a.check = t + 0.8
      }
    }
    if (a.path.length) advance(a, dt)
    else a.mode = 'stand'
  }
}
