import { CAP, HZ, SPELL, towers, enemies, price, stats, refund } from './rules.js'
import { locate } from './path.js'

// Component columns. A zero id denotes a free slot.
const components = {
  id: Uint32Array,
  kind: Uint8Array,
  lane: Uint8Array,
  x: Float32Array,
  y: Float32Array,
  d: Float32Array,
  hp: Int32Array,
  max: Int32Array,
  chill: Uint8Array,
  slow: Uint8Array,
  ice: Uint8Array,
}

export function createWorld(map) {
  const units = {}
  for (const [key, Type] of Object.entries(components)) units[key] = new Type(CAP)
  const buildings = map.pads.map(() => null)
  for (const [slot, type] of map.initial) buildings[slot] = { type, level: 1, cd: 0 }
  return {
    map,
    units,
    buildings,
    count: 0,
    next: 1,
    frame: 0,
    wave: 0,
    time: 0,
    spawned: 0,
    phase: 'ready',
    hp: map.hp,
    gold: map.gold,
    kills: 0,
    cooldown: 0,
    events: [],
    stress: 0,
  }
}

// The same validation runs for local commands and all incoming socket requests.
export function command(w, c) {
  if (!c || typeof c !== 'object') return '指令无效'
  if (w.phase === 'lost' || w.phase === 'won') return '本局已结束'
  if (c.action === 'start') {
    if (w.phase !== 'ready') return '波次进行中'
    w.phase = 'battle'
    w.wave++
    w.time = w.spawned = 0
    return
  }
  if (c.action === 'spell') {
    if (w.phase !== 'battle') return '开波后可使用霜爆'
    if (w.cooldown) return '霜爆冷却中'
    w.cooldown = SPELL
    const u = w.units
    for (let i = 0; i < CAP; i++)
      if (u.id[i]) {
        u.ice[i] = u.kind[i] === 3 ? HZ : 3 * HZ
        hurt(w, i, Math.round(u.max[i] * 0.22))
      }
    w.events.push(['spell'])
    return
  }
  const { slot, type } = c
  if (!Number.isInteger(slot) || slot < 0 || slot >= w.buildings.length) return '地块不存在'
  const b = w.buildings[slot]
  if (c.action === 'build') {
    if (b) return '此处已有建筑'
    if (!Number.isInteger(type) || !towers[type]) return '建筑不存在'
    if (w.gold < price(type, 0)) return '金币不足'
    w.gold -= price(type, 0)
    w.buildings[slot] = { type, level: 1, cd: 0 }
  } else if (c.action === 'upgrade') {
    if (!b) return '请先建造'
    if (b.level === 3) return '已达到最高等级'
    const cost = price(b.type, b.level)
    if (w.gold < cost) return '金币不足'
    w.gold -= cost
    b.level++
  } else if (c.action === 'sell') {
    if (!b) return '这里没有建筑'
    w.gold += refund(b.type, b.level)
    w.buildings[slot] = null
  } else return '指令无效'
  w.events.push(['build', slot])
}

function place(w, i) {
  const u = w.units
  const [x, y] = locate(w.map.lanes[u.lane[i]], u.d[i], ((u.id[i] * 17) % 23) - 11)
  u.x[i] = x
  u.y[i] = y
}

function spawn(w, lane, kind, d = 0) {
  const u = w.units,
    i = u.id.indexOf(0)
  if (i < 0) return false
  u.id[i] = w.next++
  u.kind[i] = kind
  u.lane[i] = lane
  u.hp[i] = u.max[i] = Math.round(w.map.waves[w.wave - 1].hp * enemies[kind].hp)
  u.chill[i] = u.slow[i] = u.ice[i] = 0
  u.d[i] = d
  place(w, i)
  w.count++
  return true
}

function move(w, wave) {
  const u = w.units
  for (let i = 0; i < CAP; i++) {
    if (!u.id[i]) continue
    if (u.slow[i] && !--u.slow[i]) u.chill[i] = 0
    if (u.ice[i]) {
      u.ice[i]--
      continue
    }
    const k = enemies[u.kind[i]],
      path = w.map.lanes[u.lane[i]]
    u.d[i] += (k.speed * wave.speed * (u.slow[i] ? 0.65 : 1)) / HZ
    if (u.d[i] >= path.length) {
      w.hp = Math.max(0, w.hp - k.leak)
      u.id[i] = 0
      w.count--
      w.events.push(['leak', k.leak])
    } else place(w, i)
  }
}

function hurt(w, i, damage) {
  const u = w.units
  if ((u.hp[i] -= damage) > 0) return
  w.gold += enemies[u.kind[i]].gold
  w.kills++
  w.events.push(['kill', u.x[i], u.y[i]])
  u.id[i] = 0
  w.count--
}

function target(w, x, y, range, skip) {
  const u = w.units
  let best = -1,
    remaining = Infinity
  for (let j = 0; j < CAP; j++) {
    if (!u.id[j] || (u.x[j] - x) ** 2 + (u.y[j] - y) ** 2 > range ** 2 || skip?.includes(j)) continue
    const left = w.map.lanes[u.lane[j]].length - u.d[j]
    if (left < remaining) {
      best = j
      remaining = left
    }
  }
  return best
}

function attack(w) {
  const u = w.units
  for (let s = 0; s < w.buildings.length; s++) {
    const b = w.buildings[s]
    if (!b || (b.cd > 0 && --b.cd > 0)) continue
    const [x, y] = w.map.pads[s],
      { damage, range, gap } = stats(b.type, b.level)
    let i = target(w, x, y, range)
    if (i < 0) continue
    b.cd = gap
    let tx = u.x[i],
      ty = u.y[i]
    w.events.push(['shot', b.type, x, y, tx, ty, 45])
    if (b.type === 0) {
      u.slow[i] = HZ * 4
      if (++u.chill[i] === 5) {
        u.chill[i] = 0
        u.ice[i] = u.kind[i] === 3 ? 12 : HZ * 2
      }
    }
    hurt(w, i, damage)
    if (b.type === 1) {
      for (let j = 0; j < CAP; j++)
        if (u.id[j] && j !== i && (u.x[j] - tx) ** 2 + (u.y[j] - ty) ** 2 <= 65 ** 2) hurt(w, j, damage)
    } else if (b.type === 2) {
      const visited = [i]
      for (let hop = 0; hop < 3; hop++) {
        i = target(w, tx, ty, 116, visited)
        if (i < 0) break
        visited.push(i)
        w.events.push(['shot', 2, tx, ty, u.x[i], u.y[i], 12])
        tx = u.x[i]
        ty = u.y[i]
        hurt(w, i, damage)
      }
    }
  }
}

export function step(w) {
  if (w.phase !== 'battle') return
  const wave = w.map.waves[w.wave - 1]
  w.frame++
  if (w.cooldown) w.cooldown--
  while (w.spawned < wave.spawns.length && wave.spawns[w.spawned].at <= w.time) {
    const p = wave.spawns[w.spawned]
    if (!spawn(w, p.lane, p.kind)) break
    w.spawned++
  }
  w.time++
  move(w, wave)
  attack(w)
  if (w.stress) {
    while (w.count < w.stress) spawn(w, w.next % w.map.lanes.length, w.next % 3)
    w.hp = w.map.hp
    return
  }
  const result = w.map.result(w)
  if (result) w.phase = result
  else if (w.spawned === wave.spawns.length && !w.count) {
    w.phase = 'ready'
    w.gold += wave.bonus
  }
}

export function stressWorld(map, n = 180) {
  const w = createWorld(map)
  w.stress = Math.max(1, Math.min(CAP, n | 0))
  w.wave = map.waves.length
  w.phase = 'battle'
  w.spawned = map.waves.at(-1).spawns.length
  w.buildings = w.buildings.map((_, i) => ({ type: i % 4, level: 2, cd: i }))
  for (let j = 0; j < w.stress; j++) {
    const lane = j % map.lanes.length
    spawn(w, lane, j % 3, (j / w.stress) * map.lanes[lane].length)
  }
  return w
}

// Compact, transport-neutral presentation model. One consumer per world.
export function snapshot(w) {
  const mobs = [],
    u = w.units
  for (let i = 0; i < CAP; i++)
    if (u.id[i])
      mobs.push([
        u.id[i],
        u.kind[i],
        Math.round(u.x[i] * 10) / 10,
        Math.round(u.y[i] * 10) / 10,
        Math.ceil((100 * u.hp[i]) / u.max[i]),
        u.ice[i] ? 2 : u.slow[i] ? 1 : 0,
      ])
  const buildings = w.buildings.map((b) => (b ? [b.type, b.level] : null))
  return {
    frame: w.frame,
    wave: w.wave,
    phase: w.phase,
    gold: w.gold,
    hp: w.hp,
    kills: w.kills,
    cooldown: w.cooldown,
    spawned: w.spawned,
    buildings,
    mobs,
    events: w.events.splice(0),
  }
}

export function save(w) {
  const { map, events, units, ...state } = w
  const end = units.id.findLastIndex(Boolean) + 1
  const data = {}
  for (const k in components) data[k] = Array.from(units[k].subarray(0, end))
  return JSON.stringify({ map: map.id, state, data })
}

export function restore(map, json) {
  const { map: id, state, data } = JSON.parse(json)
  if (id !== map.id || state.buildings.length !== map.pads.length || state.stress)
    throw Error('存档不兼容')
  const w = Object.assign(createWorld(map), state)
  for (const k in components) w.units[k].set(data[k])
  return w
}
