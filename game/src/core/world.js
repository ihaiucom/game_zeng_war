import { CAP, HZ, SPELL, towers, enemies, price, refund } from './rules.js'
import { locate } from './path.js'
import { fieldTick, highTide } from './conditions.js'
import { award, countTypes, draftFor, novaRadius, power, priorities, supplies } from './tactics.js'
import { cast, statusColumns, statusTick, healAllies, resetStatus } from './skills.js'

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
  shield: Int32Array,
  chill: Uint8Array,
  slow: Uint8Array,
  ice: Uint8Array,
  rage: Uint8Array,
  age: Uint32Array,
  ...statusColumns,
  mark: Uint8Array, // 1 carries gold, 2 is a crystal fragment
}
const tower = (type) => ({
  type,
  level: 1,
  cd: 0,
  branch: 0,
  aim: type === 7 ? 4 : 0,
  stun: 0,
  kills: 0,
  damage: 0,
  xp: 0,
  fought: false,
  strikes: 0,
})

export function createWorld(map, { heroic = false, seed = 73, loot = false } = {}) {
  const units = {}
  for (const [key, Type] of Object.entries(components)) units[key] = new Type(CAP)
  const buildings = map.pads.map(() => null)
  for (const [slot, type] of map.initial) buildings[slot] = tower(type)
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
    seed: seed >>> 0,
    heroic: heroic === true,
    loot: loot === true,
    drills: 0,
    posts: map.posts,
    relics: [],
    draft: [],
    rerolls: 1,
    bounty: false,
    perfect: 0,
    contracts: 0,
    openingHp: map.hp,
    openingKills: 0,
    last: null,
    energy: 100,
    casts: 0,
    bossKills: 0,
    supply: '',
    repairs: 2,
    condition: map.condition,
    cargoGold: 0,
    shardCount: 0,
    strike: null,
    pending: [],
  }
}

export function command(w, c) {
  if (!c || typeof c !== 'object') return '指令无效'
  if (c.action === 'loot') {
    if (typeof c.active !== 'boolean') return '战利品设置无效'
    w.loot = c.active
    if (!w.loot && w.draft.length) w.drills++
    if (!w.loot) w.draft = []
    return
  }
  if (w.phase === 'lost' || w.phase === 'won') return '本局已结束'
  const u = w.units
  if (c.action === 'supply') {
    if (w.phase !== 'ready' || c.wave !== w.wave || w.draft.length) return '请在备战时完成当前选择后补给'
    if (w.supply) return '每波只能补给一次'
    if (!['repair', 'mana', 'banner'].includes(c.id)) return '无效的补给'
    if (c.id === 'repair' && (!w.repairs || w.hp >= w.map.hp)) return '本波无法修复晶塔'
    if (c.id === 'mana' && w.energy === 100 && !w.cooldown) return '法术已就绪'
    const cost = supplies[c.id].cost
    if (w.gold < cost) return '金币不足'
    w.gold -= cost
    w.supply = c.id
    if (c.id === 'repair') {
      w.repairs--
      w.hp = Math.min(w.map.hp, w.hp + 4)
    }
    if (c.id === 'mana') {
      w.cooldown = 0
      w.energy = 100
    }
    w.events.push(['supply', c.id])
    return
  }
  if (c.action === 'draft' || c.action === 'reroll') {
    if (w.phase !== 'ready' || !w.draft.length || c.wave !== w.wave) return '本波奖励已经领取'
    if (c.action === 'reroll') {
      if (!w.rerolls) return '本局已刷新过'
      w.draft = draftFor(w, true)
      w.rerolls--
      return
    }
    if (!w.draft.includes(c.id)) return '请从本次奖励中选择'
    w.relics.push(c.id)
    w.draft = []
    if (c.id === 'gold') w.gold += 150
    if (c.id === 'rescue') w.hp = Math.min(w.map.hp, w.hp + 6)
    if (c.id === 'frost') w.cooldown = Math.min(w.cooldown, HZ * 21)
    w.events.push(['reward', c.id])
    return
  }
  if (c.action === 'bounty') {
    if (w.phase !== 'ready' || c.wave !== w.wave || typeof c.active !== 'boolean')
      return '只能在开战前更改悬赏'
    w.bounty = c.active
    return
  }
  if (c.action === 'start') {
    if (w.phase !== 'ready') return '波次进行中'
    if (w.draft.length) return '请先选择战利品'
    w.phase = 'battle'
    w.wave++
    w.time = w.spawned = w.shardCount = 0
    w.strike = null
    w.openingHp = w.hp
    w.openingKills = w.kills
    return
  }
  if (c.action === 'spell') {
    if (w.phase !== 'battle' || !w.count) return '敌人出现后可使用霜爆'
    if (w.cooldown) return '霜爆冷却中'
    const improved = w.relics.includes('frost')
    w.cooldown = improved ? 21 * HZ : SPELL
    w.casts++
    for (let i = 0; i < CAP; i++)
      if (u.id[i]) {
        u.ice[i] = Math.max(u.ice[i], (u.kind[i] === 3 ? 1 : 3) * HZ + (improved ? HZ : 0))
        hurt(w, i, Math.round(u.max[i] * 0.22))
      }
    w.events.push(['spell'])
    return
  }
  if (c.action === 'meteor') {
    if (w.phase !== 'battle' || !w.count) return '敌人出现后可使用星陨'
    if (w.energy < 100) return '击杀敌人可为星陨充能'
    const { x, y } = c,
      radius = novaRadius(w)
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 750 || Math.abs(y) > 500)
      return '请选择战场内的目标'
    let hits = 0
    for (let i = 0; i < CAP; i++)
      if (u.id[i] && (u.x[i] - x) ** 2 + (u.y[i] - y) ** 2 <= radius ** 2) {
        if (!hits++) {
          w.energy = 0
          w.casts++
        }
        u.shield[i] = 0
        hurt(w, i, Math.ceil(u.max[i] * (u.kind[i] === 3 ? 0.32 : 0.76)) + 24)
      }
    if (!hits) return '范围内没有敌人，星陨能量已保留'
    w.events.push(['meteor', x, y, radius])
    return
  }
  const { slot, type } = c
  if (!Number.isInteger(slot) || slot < 0 || slot >= w.buildings.length) return '地块不存在'
  const b = w.buildings[slot]
  if (c.action === 'build') {
    if (b) return '此处已有守卫'
    if (!Number.isInteger(type) || !towers[type]) return '建筑不存在'
    if (w.gold < price(type, 0)) return '金币不足'
    w.gold -= price(type, 0)
    w.buildings[slot] = tower(type)
  } else if (c.action === 'upgrade') {
    if (!b) return '请先建造'
    if (b.level >= 3) return '已达到最高等级'
    if (b.level === 2 && ![1, 2].includes(c.branch)) return '请选择转职方向'
    if (b.level === 1 && c.branch !== undefined) return '请先升至 2 级'
    const cost = price(b.type, b.level)
    if (w.gold < cost) return '金币不足'
    w.gold -= cost
    if (++b.level === 3) b.branch = c.branch
  } else if (c.action === 'aim') {
    if (!b || !Number.isInteger(c.aim) || !priorities[c.aim]) return '目标无效'
    b.aim = c.aim
    return
  } else if (c.action === 'sell') {
    if (!b) return '这里没有建筑'
    w.gold += refund(b.type, b.level)
    if (b.type === 4) for (let i = 0; i < CAP; i++) if (u.source[i] === slot + 1) u.source[i] = 0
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
function spawn(w, lane, kind, d = 0, mark = 0, hp = 0) {
  const u = w.units,
    i = u.id.indexOf(0)
  if (i < 0) return false
  u.id[i] = w.next++
  u.kind[i] = kind
  u.lane[i] = lane
  const wave = w.map.waves[w.wave - 1]
  u.mark[i] = mark
  u.hp[i] = u.max[i] =
    hp || Math.round(wave.hp * enemies[kind].hp * (w.heroic ? 1.29 : 1) * (w.bounty ? 1.22 : 1))
  resetStatus(u, i)
  u.shield[i] =
    kind === 6
      ? Math.round(u.max[i] * 0.55)
      : wave.trait === 'ward' && kind === 2
        ? Math.round(u.max[i] * 0.45)
        : 0
  u.age[i] = u.rage[i] = u.chill[i] = u.slow[i] = u.ice[i] = 0
  u.d[i] = d
  place(w, i)
  w.count++
  return true
}
function bossSkill(w, i, trait) {
  const u = w.units,
    x = u.x[i],
    y = u.y[i]
  if (trait === 'wrath' && u.hp[i] * 2 <= u.max[i] && !u.rage[i]) {
    u.rage[i] = 1
    u.shield[i] = Math.ceil(u.max[i] * 0.2)
  } else if (trait === 'rally' && u.age[i] % (4 * HZ) === 0) {
    healAllies(w, i, 148, 0.23)
  } else if (trait === 'quake' && u.age[i] % (5 * HZ) === 0) {
    for (const [j, b] of w.buildings.entries()) {
      if (!b) continue
      const [a, d] = w.map.pads[j]
      if ((a - x) ** 2 + (d - y) ** 2 <= 148 ** 2) b.stun = 32
    }
  } else return
  w.events.push(['pulse', x, y, trait])
}
function move(w, wave) {
  const u = w.units
  const current = w.condition === 'tide' ? (highTide(w.time) ? 1.55 : 0.85) : 1
  for (let i = 0; i < CAP; i++) {
    if (!u.id[i]) continue
    u.age[i]++
    if (!statusTick(w, i, hurt)) continue
    if (u.slow[i] && !--u.slow[i]) u.chill[i] = 0
    if (u.ice[i]) {
      u.ice[i]--
      continue
    }
    const k = enemies[u.kind[i]],
      path = w.map.lanes[u.lane[i]]
    if (u.kind[i] === 3 && !u.silence[i]) {
      bossSkill(w, i, wave.trait)
      if (w.condition === 'eclipse' && w.wave === w.map.waves.length) {
        bossSkill(w, i, 'quake')
        bossSkill(w, i, 'wrath')
      }
    }
    if (u.kind[i] === 5 && !u.silence[i] && u.age[i] % (HZ * 3) === 0) {
      if (healAllies(w, i, 112, 0.14)) w.events.push(['heal', u.x[i], u.y[i]])
    }
    if (wave.trait === 'regen' && !u.poison[i] && u.age[i] % HZ === 0)
      u.hp[i] = Math.min(u.max[i], u.hp[i] + Math.ceil(u.max[i] * 0.06))
    if (wave.trait === 'dash' && u.kind[i] === 1 && u.d[i] > path.length * 0.5) u.rage[i] = 1
    const before = u.d[i]
    u.d[i] +=
      (k.speed *
        wave.speed *
        current *
        (u.rage[i] ? 1.52 : 1) *
        (w.bounty ? 1.12 : 1) *
        (w.heroic ? 1.07 : 1) *
        (u.slow[i] && u.kind[i] !== 4 ? 0.65 : 1)) /
      HZ
    if (u.kind[i] === 7 && before < path.length / 2 && u.d[i] >= path.length / 2 && !u.blinked[i]) {
      u.blinked[i] = 1
      if (!u.slow[i] && !u.poison[i]) {
        w.events.push(['blink', u.x[i], u.y[i]])
        u.d[i] += 86
      }
    }
    if (u.mark[i] === 1 && u.d[i] >= path.length * 0.5) u.mark[i] = 0
    if (u.d[i] >= path.length) {
      w.hp = Math.max(0, w.hp - k.leak)
      u.id[i] = 0
      w.count--
      w.events.push(['leak', k.leak])
    } else place(w, i)
  }
}
function hurt(w, i, damage, b, v) {
  const u = w.units
  if (b) {
    if (((u.slow[i] && u.kind[i] !== 4) || u.ice[i]) && w.relics.includes('shatter')) damage *= 1.35
    if (u.kind[i] === 2 || u.kind[i] === 3) {
      if (b.type === 1 && b.branch === 2) damage *= 2.3
      if (w.relics.includes('hunt')) damage *= 1.38
    }
    if (v?.pair && b.type % 4 === 0 && ((u.slow[i] && u.kind[i] !== 4) || u.poison[i])) damage *= 1.25
    if (v?.pair && b.type % 4 === 3 && u.hp[i] * 2 < u.max[i]) damage *= 1.35
    if (u.blessing[i]) damage *= 1 + u.expose[i] / 100
    if (b.type === 0 && b.branch === 2 && u.ice[i]) damage *= 1.8
    if (b.type === 3 && b.branch === 1 && u.hp[i] * 4 <= u.max[i])
      damage = u.kind[i] === 3 ? damage * 2 : u.hp[i] + u.shield[i]
    damage = Math.round(damage)
    b.damage = (b.damage || 0) + Math.min(u.hp[i] + u.shield[i], damage)
  }
  const blocked = Math.min(damage, u.shield[i])
  u.shield[i] -= blocked
  if ((u.hp[i] -= damage - blocked) > 0) return
  if (u.mark[i] !== 2) w.gold += enemies[u.kind[i]].gold
  if (u.mark[i] === 1) {
    w.gold += 18
    w.cargoGold += 18
    w.events.push(['cargo', u.x[i], u.y[i]])
  }
  // Spawn after attack resolution. The killing blast must not hit newly created fragments.
  if (w.condition === 'split' && u.kind[i] === 2) {
    const hp = Math.ceil(u.max[i] * 0.15)
    for (const offset of [0, 24]) w.pending.push([u.lane[i], Math.max(0, u.d[i] - offset), hp])
  }
  if (u.kind[i] === 3) w.bossKills++
  w.energy = Math.min(100, w.energy + (w.relics.includes('comet') ? 6 : 3))
  if (b) b.kills = (b.kills || 0) + 1
  w.kills++
  w.events.push(['kill', u.x[i], u.y[i]])
  u.id[i] = 0
  w.count--
}

function target(w, x, y, range, skip, aim = 0) {
  const u = w.units
  let best = -1,
    remaining = Infinity,
    rank = -1
  for (let j = 0; j < CAP; j++) {
    if (!u.id[j] || (u.x[j] - x) ** 2 + (u.y[j] - y) ** 2 > range ** 2 || skip?.includes(j)) continue
    const left = w.map.lanes[u.lane[j]].length - u.d[j]
    const score =
      aim === 1
        ? u.max[j]
        : aim === 2
          ? Number(u.kind[j] === 1 || u.kind[j] === 4 || u.kind[j] === 7)
          : aim === 3
            ? Number(u.kind[j] === 5)
            : aim === 4
              ? u.shield[j]
              : 0
    if (score > rank || (score === rank && left < remaining)) {
      best = j
      remaining = left
      rank = score
    }
  }
  return best
}

function attack(w) {
  const u = w.units,
    counts = countTypes(w.buildings)
  for (let s = 0; s < w.buildings.length; s++) {
    const b = w.buildings[s]
    if (!b) continue
    if (b.stun > 0) {
      b.stun--
      continue
    }
    if (b.cd > 0 && --b.cd > 0) continue
    const [x, y] = w.map.pads[s],
      v = power(w, b.type, b.level, b.branch, counts, s)
    let i = target(w, x, y, v.range, null, b.aim)
    if (i < 0) continue
    b.fought = true
    b.cd = v.gap
    let tx = u.x[i],
      ty = u.y[i]
    w.events.push(['shot', b.type, x, y, tx, ty, 45])
    if (b.type >= 4) {
      cast(w, s, i, v, hurt, target, place)
    } else if (b.type === 0) {
      const visited = []
      for (let n = 0; n < v.arrows; n++) {
        if (n) {
          i = target(w, x, y, v.range, visited, b.aim)
          if (i < 0) break
          w.events.push(['shot', 0, x, y, u.x[i], u.y[i], 44])
        }
        visited.push(i)
        u.slow[i] = HZ * 4
        if (++u.chill[i] >= v.freeze) {
          u.chill[i] = 0
          u.ice[i] = Math.max(u.ice[i], u.kind[i] === 3 ? 12 : HZ * 2)
        }
        hurt(w, i, v.damage, b, v)
      }
    } else if (b.type === 2) {
      const visited = []
      for (let hop = 0; hop <= v.jumps; hop++) {
        if (hop) {
          i = target(w, tx, ty, b.branch === 1 ? 150 : 116, visited)
          if (i < 0) break
          w.events.push(['shot', 2, tx, ty, u.x[i], u.y[i], 12])
          tx = u.x[i]
          ty = u.y[i]
        }
        visited.push(i)
        if (b.branch === 2) u.ice[i] = Math.max(u.ice[i], u.kind[i] === 3 ? 4 : 8)
        hurt(w, i, v.damage, b, v)
      }
    } else {
      hurt(w, i, v.damage, b, v)
      if (b.type === 1)
        for (let j = 0; j < CAP; j++)
          if (u.id[j] && j !== i && (u.x[j] - tx) ** 2 + (u.y[j] - ty) ** 2 <= v.radius ** 2)
            hurt(w, j, v.damage, b, v)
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
    if (!spawn(w, p.lane, p.kind, 0, p.cargo ? 1 : 0)) break
    w.spawned++
  }
  w.time++
  move(w, wave)
  if (w.condition && !w.stress) fieldTick(w, hurt)
  attack(w)
  while (w.pending.length && w.count < CAP) {
    const [lane, d, hp] = w.pending.shift()
    spawn(w, lane, 0, d, 2, hp)
    w.shardCount++
  }
  if (w.stress) {
    while (w.count < w.stress)
      spawn(w, w.next % w.map.lanes.length, stressKinds[w.next % stressKinds.length])
    w.hp = w.map.hp
    return
  }
  if (!w.count && w.spawned === wave.spawns.length) w.strike = null
  const result = w.map.result(w)
  if (result) w.phase = result
  else if (w.spawned === wave.spawns.length && !w.count) w.phase = 'ready'
  if (w.phase === 'ready' || w.phase === 'won') {
    for (const b of w.buildings) if (b) b.cd = b.stun = 0
    award(w)
  }
}

const stressKinds = [0, 1, 2, 4, 1, 6, 7, 0, 1, 4, 2, 7, 0, 1, 4, 6, 2, 0, 5]
export function stressWorld(map, n = 180) {
  const w = createWorld(map)
  w.stress = Math.max(1, Math.min(CAP, n | 0))
  w.wave = map.waves.length
  w.phase = 'battle'
  w.spawned = map.waves.at(-1).spawns.length
  w.buildings = w.buildings.map((_, i) => ({
    ...tower(i % towers.length),
    level: 3,
    branch: 1,
    xp: 8,
    cd: i,
  }))
  for (let j = 0; j < w.stress; j++) {
    const lane = j % map.lanes.length
    spawn(w, lane, stressKinds[j % stressKinds.length], (j / w.stress) * map.lanes[lane].length)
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
        u.ice[i] ? 2 : u.slow[i] && u.kind[i] !== 4 ? 1 : 0,
        u.shield[i] ? 1 : u.rage[i] ? 2 : 0,
        u.mark[i],
        (u.poison[i] ? 1 : 0) | (u.blessing[i] ? 2 : 0) | (u.silence[i] ? 4 : 0),
      ])
  const buildings = w.buildings.map((b) =>
    b ? [b.type, b.level, b.branch || 0, b.aim || 0, b.stun || 0, b.xp || 0] : null,
  )
  const tally = w.buildings.map((b) => (b ? [b.damage || 0, b.kills || 0] : null))
  const { map, units, events, seed, pending, ...state } = w
  return {
    ...state,
    relics: w.relics.slice(),
    draft: w.draft.slice(),
    mapId: map.id,
    buildings,
    tally,
    mobs,
    events: events.splice(0),
  }
}

export function save(w) {
  const { map, events, units, ...state } = w
  const end = units.id.findLastIndex(Boolean) + 1,
    data = {}
  for (const k in components) data[k] = Array.from(units[k].subarray(0, end))
  return JSON.stringify({ map: map.id, state, data })
}
export function restore(map, json) {
  const { map: id, state, data } = JSON.parse(json)
  if (id !== map.id || state.buildings.length !== map.pads.length || state.stress)
    throw Error('存档不兼容')
  const w = Object.assign(createWorld(map), state)
  if (state.loot === undefined) {
    w.drills = Math.max(
      0,
      (map.rewards ?? []).filter((n) => n <= w.wave - Number(w.phase === 'battle')).length -
        w.relics.length,
    )
    w.draft = []
  }
  for (const k in components) if (data[k]) w.units[k].set(data[k])
  w.buildings = w.buildings.map((b) =>
    b ? { ...tower(b.type), ...b, branch: b.branch ?? (b.level === 3 ? 1 : 0) } : null,
  )
  if (!state.relics) {
    w.openingHp = w.hp
    w.openingKills = w.kills
    // Legacy saves used the same number of enemies and slots, but a different spawn cadence.
    if (w.phase === 'battle') w.spawned = Math.min(w.spawned, map.waves[w.wave - 1].spawns.length)
  }
  return w
}
