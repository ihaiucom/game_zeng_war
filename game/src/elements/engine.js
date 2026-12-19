import { HZ, stages, roles, spells, attributes, cost, monsters, home, bound, distance } from './rules.js'
import { nearest, target, cast, hit, hurt, heroAttack, danger } from './magic.js'

const version = 'elements-v1'
function refresh(h) {
  const { max, capacity } = attributes(h)
  const [x, y] = home[h.seat - 1]
  Object.assign(h, {
    x,
    y,
    max,
    capacity,
    hp: max,
    mp: capacity,
    angle: Math.PI / 2,
    ready: false,
    cd: [0, 0, 0],
    dash: 0,
    immune: 0,
    attack: 0,
    haste: 0,
    ward: 0,
    shield: 0,
    taunt: 0,
    hurt: 0,
    rescue: 0,
    swing: 0,
    walk: false,
    to: null,
    dir: null,
    lock: 0,
  })
  return h
}
function change(h, role) {
  h.role = role
  h.deck = [...roles[role].deck]
  refresh(h)
}
export function create(options = {}, previous) {
  const team = !!previous?.team || options.kind === 'create'
  return {
    map: { id: version },
    team,
    phase: 'ready',
    stage: 0,
    wave: 0,
    clock: 0,
    seq: 0,
    kills: 0,
    next: 0,
    events: [],
    enemies: [],
    zones: [],
    hard: previous?.hard ?? options.hard === true,
    heroes: roles.map((r, i) =>
      refresh({
        seat: i + 1,
        online: !team && !i,
        claimed: !team && !i,
        role: i,
        deck: [...r.deck],
        gear: [0, 0, 0, 0],
        gold: 90,
        level: 1,
        damage: 0,
        kills: 0,
        healing: 0,
        saves: 0,
      }),
    ),
  }
}
export function roster(w, players) {
  for (const h of w.heroes) {
    const p = players.find((p) => p.seat === h.seat)
    h.online = !!p?.online
    h.claimed = !!p
    if (!h.online) {
      h.ready = false
      h.dir = null
      h.to = null
      h.lock = 0
    }
  }
  if (w.phase === 'ready') checkStart(w)
}
function checkStart(w) {
  const members = w.heroes.filter((h) => h.online)
  if (members.length && members.every((h) => h.ready)) {
    w.phase = 'battle'
    for (const h of w.heroes) h.ready = false
    wave(w)
  }
}
function camp(w, h, c) {
  switch (c.action) {
    case 'start':
      h.ready = !h.ready
      checkStart(w)
      return
    case 'difficulty':
      if (w.stage || h !== w.heroes.find((h) => h.online)) return '首关由队长选择难度'
      w.hard = !w.hard
      for (const u of w.heroes) u.ready = false
      return
    case 'role': {
      if (!Number.isInteger(c.role) || !roles[c.role]) return '未知职业'
      if (h.role === c.role) return
      const bot = w.heroes.find((u) => u.role === c.role && !u.claimed)
      if (bot) change(bot, h.role)
      change(h, c.role)
      return
    }
    case 'equip': {
      if (
        !Number.isInteger(c.slot) ||
        c.slot < 0 ||
        c.slot > 2 ||
        typeof c.id !== 'string' ||
        !Object.hasOwn(spells, c.id)
      )
        return '无效配方'
      const index = h.deck.indexOf(c.id)
      if (index >= 0) h.deck[index] = h.deck[c.slot]
      h.deck[c.slot] = c.id
      return
    }
    case 'buy': {
      const i = c.item
      if (!Number.isInteger(i) || i < 0 || i >= h.gear.length || h.gear[i] >= 3) return '不可强化'
      const price = cost(h.gear[i])
      if (price > h.gold) return '金币不足'
      h.gold -= price
      h.gear[i]++
      refresh(h)
      return
    }
    default:
      return '请先进入遗迹'
  }
}
export function command(w, c, seat = 1) {
  const h = w.heroes[seat - 1]
  if (!h?.online || typeof c?.action !== 'string') return '无效操作'
  if (w.phase === 'ready') return camp(w, h, c)
  if (w.phase !== 'battle') return '战斗已结束'
  if (h.hp <= 0) return '等待队友救援'
  switch (c.action) {
    case 'move':
    case 'dir': {
      if (
        !Number.isFinite(c.x) ||
        !Number.isFinite(c.y) ||
        Math.max(Math.abs(c.x), Math.abs(c.y)) > 5000
      )
        return '无效坐标'
      h.dir = null
      h.to = null
      if (c.action === 'move') {
        h.to = bound({ x: c.x, y: c.y })
        h.lock = 0
      } else if (c.x || c.y) h.dir = { x: c.x, y: c.y, ttl: 10 }
      return
    }
    case 'lock':
      if (!w.enemies.some((u) => u.id === c.id && u.hp)) return '目标已消失'
      h.lock = h.lock === c.id ? 0 : c.id
      h.to = null
      return
    case 'cast':
      return cast(w, h, c.slot)
    case 'dash': {
      if (h.dash) return '闪避冷却中'
      const x = h.dir?.x ?? (h.to ? h.to.x - h.x : Math.cos(h.angle))
      const y = h.dir?.y ?? (h.to ? h.to.y - h.y : Math.sin(h.angle))
      const angle = Math.atan2(y, x)
      w.events.push(['dash', h.x, h.y, h.seat])
      h.x += 106 * Math.cos(angle)
      h.y += 106 * Math.sin(angle)
      bound(h)
      h.dash = 64
      h.immune = 9
      h.to = null
      return
    }
    default:
      return '战斗中无法调整配置'
  }
}
function spawn(w, kind, angle, boss = false) {
  const s = w.stage
  const [, , health, speed, damage, reach] = monsters[kind]
  const hp = Math.round((boss ? 4350 + s * 2300 : health * (1 + 0.31 * s)) * (w.hard ? 1.29 : 1))
  w.enemies.push({
    id: ++w.seq,
    kind,
    boss,
    hp,
    max: hp,
    x: Math.cos(angle) * (boss ? 200 : 450),
    y: Math.sin(angle) * (boss ? 224 : 285),
    angle: angle + Math.PI,
    size: boss ? 45 : 13,
    speed: boss ? 62 : speed,
    reach: boss ? 90 : reach,
    damage: Math.round((boss ? 91 + s * 22 : damage * (1.45 + 0.45 * s)) * (w.hard ? 1.36 : 1)),
    attack: 12,
    special: boss ? 56 : 40,
    cycle: 0,
    swing: 0,
    walk: false,
    freeze: 0,
    burn: 0,
    exposed: 0,
    resolve: 0,
  })
}
function wave(w) {
  w.wave++
  const pattern = stages[w.stage].waves[w.wave - 1]
  if (pattern) {
    const count = 6 + 2 * w.stage + w.wave
    for (let i = 0; i < count; i++) {
      const side = (i % 2) * Math.PI + w.wave * 1.43 + w.stage
      spawn(w, +pattern[i % pattern.length], side + Math.floor(i / 2) * 0.17)
    }
  } else spawn(w, 2, -Math.PI / 2, true)
  w.events.push(['wave', 0, 0, w.wave])
}
function telegraph(w, e, t) {
  const s = w.stage
  const enraged = s === 4 && e.hp < e.max / 2
  e.special = enraged ? 60 : 91
  e.cycle++
  const warn = (p, r, cross = false, delay = 0) => {
    const total = (enraged ? 22 : 30) + delay
    w.zones.push({ x: p.x, y: p.y, r, cross, left: total, total, damage: Math.round(e.damage * 2.7) })
  }
  if (s === 0) warn(e, 175)
  if (s === 1 || (s === 4 && e.cycle % 2 === 0)) {
    let n = 0
    for (const h of w.heroes) if (h.hp) warn(h, 84, false, n++ * 4)
  }
  if (s === 2 || (s === 4 && enraged)) {
    if (w.enemies.length < 6) {
      spawn(w, s === 2 ? 4 : 5, e.cycle * 1.61)
      spawn(w, 2, e.cycle * 1.61 + Math.PI)
    }
    if (s === 2) warn(t, 151)
  }
  if (s === 3 || (s === 4 && e.cycle % 2 === 1)) warn(t, 54, true)
  w.events.push(['warn', t.x, t.y])
}
function move(u, x, y, speed) {
  const length = Math.hypot(x, y)
  if (length < 0.001) return
  const k = Math.min(1, speed / HZ / length)
  u.x += x * k
  u.y += y * k
  bound(u)
  u.walk = true
  u.angle = Math.atan2(y, x)
}
function tick(o, keys) {
  for (const key of keys) if (o[key] > 0) o[key]--
}
function monster(w, e) {
  e.walk = false
  tick(e, ['attack', 'swing', 'resolve', 'exposed'])
  if (e.burn && --e.burn % 10 === 0) {
    const h = w.heroes[e.source - 1]
    hit(w, e, 12 * attributes(h).power, h)
  }
  if (!e.hp) return
  if (e.freeze) {
    e.freeze--
    return
  }
  const t = nearest(w.heroes, e, (h) => h.hp && h.taunt) || nearest(w.heroes, e, (h) => h.hp)
  if (!t) return
  const d = distance(t, e)
  if (--e.special <= 0) {
    if (e.boss) telegraph(w, e, t)
    else if (e.kind === 4) {
      const u = nearest(w.enemies, e, (u) => u.hp && u.hp < u.max && u !== e && distance(e, u) < 345)
      if (u) {
        u.hp = Math.min(u.max, u.hp + Math.round(e.max * 0.54))
        w.events.push(['bless', u.x, u.y, '44'])
        e.special = 55
      }
    } else if (e.kind === 5 && d > 95 && d < 248) {
      w.events.push(['dash', e.x, e.y, 0])
      move(e, t.x - e.x, t.y - e.y, 2400)
      e.special = 80
    }
  }
  if (d > e.reach) move(e, t.x - e.x, t.y - e.y, e.speed)
  else if (!e.attack) {
    hurt(w, t, e.damage)
    e.attack = e.boss ? 22 : 26
    e.swing = 8
    e.angle = Math.atan2(t.y - e.y, t.x - e.x)
    w.events.push(['shot', e.x, e.y, t.x, t.y, -1])
  }
}
function separate(list, min) {
  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    if (!a.hp) continue
    for (let j = 0; j < i; j++) {
      const b = list[j],
        d = distance(a, b)
      const gap = a.boss || b.boss ? 64 : min
      if (!b.hp || d >= gap) continue
      const k = (gap - d) * 0.3,
        dx = d ? (k * (a.x - b.x)) / d : k,
        dy = d ? (k * (a.y - b.y)) / d : 0
      a.x += dx
      a.y += dy
      b.x -= dx
      b.y -= dy
      bound(a)
      bound(b)
    }
  }
}
// Sliding around a hero keeps melee units in reach without letting a
// charge, boss spawn or knockback leave the two models on the same spot.
function resolveContacts(w) {
  for (const e of w.enemies)
    for (const h of w.heroes) {
      if (!h.hp) continue
      const min = e.boss ? 82 : Math.min(e.reach - 3, h.role === 1 ? 41 : 35)
      const d = distance(e, h)
      if (d >= min) continue
      const angle = d ? Math.atan2(e.y - h.y, e.x - h.x) : e.id
      const amount = Math.min(12, (min - d) * 0.76)
      e.x += Math.cos(angle) * amount
      e.y += Math.sin(angle) * amount
      bound(e)
    }
}
function hero(w, h) {
  h.walk = false
  if (!h.hp) {
    const ally = nearest(w.heroes, h, (u) => u.hp && distance(u, h) < 78)
    if (!ally) {
      h.rescue = Math.max(0, h.rescue - 1)
      return
    }
    if (++h.rescue >= 36) {
      h.hp = Math.round(h.max * 0.4)
      h.immune = 21
      h.rescue = 0
      ally.saves++
      w.events.push(['revive', h.x, h.y, h.seat])
    }
    return
  }
  tick(h, ['attack', 'hurt', 'swing', 'immune', 'ward', 'taunt', 'haste', 'dash'])
  tick(h.cd, [0, 1, 2])
  if (!h.ward) h.shield = 0
  const a = attributes(h)
  h.mp = Math.min(h.capacity, h.mp + a.regen / HZ)
  const enemy = target(w, h)
  if (h.lock !== enemy?.id) h.lock = 0
  let goal = h.to,
    stop = 2
  if (h.dir) {
    move(h, h.dir.x * 100, h.dir.y * 100, a.speed)
    if (!--h.dir.ttl) h.dir = null
  } else {
    if (enemy && (!h.online || h.lock) && !goal) {
      goal = enemy
      stop = roles[h.role].reach * 0.86 + enemy.size
    }
    if (!h.online) {
      const friend = nearest(w.heroes, h, (t) => !t.hp)
      if (friend && h === nearest(w.heroes, friend, (t) => t.hp && !t.online)) {
        goal = friend
        stop = 55
      }
      const zone = w.zones.find((z) => danger(z, h) && z.left < 21)
      if (zone) {
        goal = { x: h.x + (h.x > zone.x ? 110 : -110), y: h.y + (h.y > zone.y ? 110 : -110) }
        stop = 1
      }
      if (enemy && (w.clock + h.seat * 4) % 10 === 0)
        cast(w, h, Math.floor((w.clock + h.seat * 4) / 10) % 3, true)
    }
    if (goal && distance(goal, h) > stop) move(h, goal.x - h.x, goal.y - h.y, a.speed)
    else h.to = null
  }
  if (!h.attack) heroAttack(w, h)
}
function clear(w) {
  w.zones = []
  if (w.stage === stages.length - 1) {
    w.phase = 'won'
    return
  }
  w.phase = 'ready'
  w.stage++
  w.wave = 0
  for (const h of w.heroes) {
    h.gold += 110 + 20 * w.stage
    h.level++
    if (!h.claimed && w.stage % 2 === 1) {
      const i = h.gear[0] < 3 ? 0 : 1
      if (h.gold >= cost(h.gear[i])) {
        h.gold -= cost(h.gear[i])
        h.gear[i]++
      }
    }
    refresh(h)
  }
}
export function step(w) {
  if (w.phase !== 'battle') return
  w.clock++
  if (w.next && !--w.next) wave(w)
  for (const h of w.heroes) hero(w, h)
  for (const e of w.enemies) if (e.hp) monster(w, e)
  for (const z of w.zones)
    if (!--z.left) {
      for (const h of w.heroes) if (danger(z, h)) hurt(w, h, z.damage)
      w.events.push(['impact', z.x, z.y, z.r, z.cross])
    }
  w.zones = w.zones.filter((z) => z.left)
  w.enemies = w.enemies.filter((e) => e.hp)
  separate(w.heroes, 60)
  resolveContacts(w)
  separate(w.enemies, 32)
  if (!w.heroes.some((h) => h.hp)) {
    w.phase = 'lost'
    return
  }
  if (!w.enemies.length && !w.next) {
    if (w.wave === 4) clear(w)
    else w.next = 32
  }
}
export function snapshot(w) {
  return {
    ...w,
    events: w.events.splice(0),
    enemies: w.enemies.map((e) => ({ ...e })),
    zones: w.zones.map((z) => ({ ...z })),
    heroes: w.heroes.map((h) => ({ ...h, cd: [...h.cd], dir: h.dir && { ...h.dir } })),
  }
}
export function save(w) {
  return JSON.stringify({ ...w, events: [] })
}
export function restore(raw) {
  try {
    const w = JSON.parse(raw)
    if (
      w.map.id !== version ||
      w.team !== false ||
      !stages[w.stage] ||
      !['battle', 'ready', 'won', 'lost'].includes(w.phase) ||
      w.heroes.length !== 4 ||
      !Array.isArray(w.enemies) ||
      !Array.isArray(w.zones)
    )
      return
    for (const h of w.heroes) {
      if (
        !roles[h.role] ||
        h.deck.length !== 3 ||
        !h.deck.every((id) => Object.hasOwn(spells, id)) ||
        h.gear.length !== 4 ||
        h.cd.length !== 3
      )
        return
      h.dir = null
    }
    w.events = []
    return w
  } catch {}
}
