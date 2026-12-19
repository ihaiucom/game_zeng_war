import {
  HZ,
  stages,
  encounters,
  rageTime,
  roles,
  spells,
  attributes,
  equipment,
  monsters,
  home,
  bound,
  distance,
  ratio,
  edge,
  onPad,
} from './rules.js'
import { nearest, target, cast, hit, hurt, heroAttack, danger, ultimate } from './magic.js'

import { rank, trade, outfitBot } from './progression.js'
const version = 'elements-v4'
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
    ult: 0,
    halt: false,
    advance: false,
    immune: 0,
    attack: 0,
    haste: 0,
    ward: 0,
    shield: 0,
    taunt: 0,
    hurt: 0,
    rescue: 0,
    lastVolley: 0,
    swing: 0,
    combo: 0,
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
        gear: equipment.map(() => 0),
        slots: Array(6).fill(-1),
        order: -1,
        points: 0,
        ranks: [1, 1, 1],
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
      h.halt = false
      h.advance = false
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
    // Keep the departure state private to the authority. A failed attempt earns no loot.
    // Lock party scaling when the group departs, even if a player reconnects mid-wave.
    w.partySize = members.length
    w.checkpoint = { stage: w.stage, kills: w.kills, clock: w.clock, heroes: structuredClone(w.heroes) }
    wave(w)
  }
}
export const canRestart = (w, seat) => w.heroes.find((h) => h.online)?.seat === seat
function retry(w, seat) {
  const cp = w.checkpoint
  if (w.phase !== 'lost' || cp?.stage !== w.stage) return '当前无法重试'
  if (!canRestart(w, seat)) return '请由队长重试'
  // Membership can change while fighting or viewing the results.
  const heroes = cp.heroes.map((saved, i) => {
    const { online, claimed } = w.heroes[i]
    return refresh({ ...saved, online, claimed })
  })
  Object.assign(w, {
    heroes,
    phase: 'ready',
    partySize: 0,
    wave: 0,
    next: 0,
    kills: cp.kills,
    clock: cp.clock,
    events: [],
    enemies: [],
    zones: [],
    checkpoint: null,
  })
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
    default:
      return '请先进入遗迹'
  }
}
export function command(w, c, seat = 1) {
  const h = w.heroes[seat - 1]
  if (!h?.online || typeof c?.action !== 'string') return '无效操作'
  if (c.action === 'retry') return retry(w, seat)
  if (w.phase === 'ready' || w.phase === 'battle') {
    if (c.action === 'rank') return w.phase === 'ready' ? rank(h, c.slot) : '回战备营地后分配技能点'
    if (['buy', 'sell', 'order'].includes(c.action)) return trade(h, c, w.phase === 'ready')
  }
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
      h.halt = false
      h.advance = c.action === 'move' && c.attack === true
      if (c.action === 'move') {
        h.to = bound({ x: c.x, y: c.y }, w.stage)
        h.lock = 0
      } else if (c.x || c.y) {
        h.dir = { x: c.x, y: c.y, ttl: 10 }
        h.lock = 0
      }
      return
    }
    case 'stop':
      h.to = null
      h.dir = null
      h.lock = 0
      h.advance = false
      h.halt = true
      return
    case 'ultimate':
      return ultimate(w, h)
    case 'lock':
      if (!w.enemies.some((u) => u.id === c.id && u.hp)) return '目标已消失'
      h.halt = false
      h.advance = false
      h.lock = h.lock === c.id && !c.chase ? 0 : c.id
      h.to = null
      return
    case 'attack': {
      const victim = nearest(w.enemies, h, (e) => e.hp > 0)
      if (!victim) return
      h.to = null
      h.halt = false
      h.advance = false
      h.lock = victim.id
      if (!h.attack) heroAttack(w, h)
      return
    }
    case 'cast': {
      if (c.offset && (!Number.isFinite(c.offset.x) || !Number.isFinite(c.offset.y)))
        return '无效施法方向'
      return cast(w, h, c.slot, false, c.offset ? { x: h.x + c.offset.x, y: h.y + c.offset.y } : c.aim)
    }
    case 'dash': {
      if (h.dash) return '闪避冷却中'
      if (c.aim && (!Number.isFinite(c.aim.x) || !Number.isFinite(c.aim.y))) return '无效方向'
      const x = c.aim?.x ?? h.dir?.x ?? (h.to ? h.to.x - h.x : Math.cos(h.angle))
      const y = c.aim?.y ?? h.dir?.y ?? (h.to ? h.to.y - h.y : Math.sin(h.angle))
      const angle = Math.atan2(y, x)
      w.events.push(['dash', h.x, h.y, h.seat])
      h.x += 106 * Math.cos(angle)
      h.y += 106 * Math.sin(angle)
      bound(h, w.stage)
      h.halt = false
      h.advance = false
      h.dash = attributes(h).dash
      h.immune = 9
      h.to = null
      return
    }
    default:
      return '战斗中无法调整配置'
  }
}
function spawn(w, kind, angle, boss = false, elite = false, summon = false) {
  const s = w.stage
  const budget = encounters[s]
  const partyHP = 1 + ((w.partySize ?? 1) - 1) * budget.coop
  const [, , health, speed, damage, reach] = monsters[kind]
  const hp = Math.round(
    (boss ? budget.bossHP : health * budget.hp * (elite ? 2.6 : 1) * (summon ? 0.8 : 1)) *
      partyHP *
      (w.hard ? 1.21 : 1),
  )
  w.enemies.push({
    id: ++w.seq,
    kind,
    boss,
    hp,
    max: hp,
    ...edge(s, angle, boss ? 0.79 : 0.97),
    elite,
    summon,
    angle: angle + Math.PI,
    size: boss ? 45 : elite ? 21 : 13,
    speed: boss ? 62 : elite ? speed * 1.12 : speed,
    reach: boss ? 90 : reach,
    damage: Math.round(
      (boss ? budget.bossHit : damage * budget.damage * (elite ? 1.32 : 1)) * (w.hard ? 1.33 : 1),
    ),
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
      const stage = stages[w.stage],
        elite = i === 0 && w.wave >= 2
      const sector = [w.wave * 1.43, Math.PI / 4, 0, Math.PI / 2, -Math.PI / 2][w.stage]
      const lanes = [2, 4, 2, 4, 5][w.stage]
      const angle =
        sector +
        (Math.PI * 2 * (i % lanes)) / lanes +
        (Math.floor(i / lanes) - 1) * [0.23, 0.19, 0.135, 0.115, 0.24][w.stage]
      spawn(w, elite ? stage.champion : +pattern[i % pattern.length], angle, false, elite)
    }
  } else spawn(w, 2, [-0.5, 0.38, Math.PI - 0.19, 0, Math.PI / 8][w.stage], true)
  w.events.push(['wave', 0, 0, w.wave])
}
function telegraph(w, e, t) {
  const s = w.stage
  const enraged = e.rage || (s === 4 && e.hp < e.max / 2)
  e.special = enraged ? 61 : encounters[s].period
  e.cycle++
  const warn = (p, r, cross = false, delay = 0) => {
    const total = (enraged ? 23 : encounters[s].warning) + delay
    w.zones.push({
      x: p.x,
      y: p.y,
      r,
      cross,
      left: total,
      total,
      volley: s === 1 ? w.clock : 0,
      damage: Math.round(e.damage * (s === 1 ? 1.95 : 2.55)),
    })
  }
  if (s === 0) warn(e, 175)
  if (s === 1 || (s === 4 && e.cycle % 2 === 0)) {
    let n = 0
    for (const h of w.heroes) if (h.hp) warn(h, 84, false, n++ * 4)
  }
  if (s === 2 || (s === 4 && enraged)) {
    if (w.enemies.length < 6) {
      spawn(w, s === 2 ? 4 : 5, e.cycle * 1.61, false, false, true)
      spawn(w, 2, e.cycle * 1.61 + Math.PI, false, false, true)
    }
    if (s === 2) warn(t, 151)
  }
  if (s === 3 || (s === 4 && e.cycle % 2 === 1)) warn(t, 54, true)
  if (s === 3 && e.cycle % 2 === 0) {
    const back = nearest(w.heroes, { x: -e.x, y: -e.y }, (u) => u.hp && u !== t)
    if (back) warn(back, 87, false, 10)
  }
  if (e.rage) for (const u of w.heroes) if (u.hp) warn(u, 75, false, 6)
  w.events.push(['warn', t.x, t.y])
}
function move(w, u, x, y, speed, steer = false) {
  // Re-route across the central bridge when a direct segment cuts through the void.
  if (steer && w.stage >= 2) {
    for (let j = 1; j < 8; j++) {
      if (ratio(w.stage, u.x + (x * j) / 8, u.y + (y * j) / 8) > 1.001) {
        x = -u.x
        y = -u.y
        break
      }
    }
  }
  const length = Math.hypot(x, y)
  if (length < 0.001) return
  const k = Math.min(1, speed / HZ / length)
  u.x += x * k
  u.y += y * k
  bound(u, w.stage)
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
  if (e.boss && !e.rage) {
    e.elapsed = (e.elapsed || 0) + 1
    if (e.elapsed >= HZ * rageTime(w)) {
      e.rage = true
      e.special = 1
      e.damage = Math.round(e.damage * 1.4)
      e.speed *= 1.35
    }
  }
  if (e.freeze) {
    e.freeze--
    return
  }
  const t = nearest(w.heroes, e, (h) => h.hp && h.taunt) || nearest(w.heroes, e, (h) => h.hp)
  if (!t) return
  const d = distance(t, e)
  if (--e.special <= 0) {
    if (e.boss) telegraph(w, e, t)
    else if (e.elite && w.stage === 0) {
      for (const wolf of w.enemies) if (wolf.kind === 1) wolf.frenzy = 46
      e.special = 109
    } else if (e.elite && w.stage === 4) {
      w.zones.push({ x: t.x, y: t.y, r: 68, total: 27, left: 27, damage: e.damage * 2 })
      e.special = 94
    } else if (e.kind === 4) {
      const u = nearest(w.enemies, e, (u) => u.hp && u.hp < u.max && u !== e && distance(e, u) < 345)
      if (u) {
        u.hp = Math.min(u.max, u.hp + Math.round(e.max * (e.elite ? 0.54 : 0.31)))
        w.events.push(['bless', u.x, u.y, '44'])
        e.special = e.elite ? 34 : 55
      }
    } else if (e.kind === 5 && d > 95 && d < 248) {
      w.events.push(['dash', e.x, e.y, 0])
      move(w, e, t.x - e.x, t.y - e.y, 2400)
      e.special = e.elite ? 34 : 80
    }
  }
  if (e.frenzy) e.frenzy--
  if (d > e.reach)
    move(
      w,
      e,
      t.x - e.x,
      t.y - e.y,
      e.speed * (e.frenzy ? 1.68 : 1) * (w.stage === 2 && onPad(2, e) ? 0.48 : 1),
      true,
    )
  else if (!e.attack) {
    hurt(w, t, e.damage)
    e.attack = e.rage ? 13 : e.boss ? 22 : 26
    e.swing = 8
    e.angle = Math.atan2(t.y - e.y, t.x - e.x)
    w.events.push(['shot', e.x, e.y, t.x, t.y, -1])
  }
}
function separate(w, list, min) {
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
      bound(a, w.stage)
      bound(b, w.stage)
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
      bound(e, w.stage)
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
  tick(h, ['attack', 'hurt', 'swing', 'immune', 'ward', 'taunt', 'haste', 'dash', 'ult'])
  tick(h.cd, [0, 1, 2])
  if (!h.ward) h.shield = 0
  const a = attributes(h)
  h.mp = Math.min(h.capacity, h.mp + a.regen / HZ)
  if (h.halt) return
  const enemy = target(w, h)
  if (h.lock !== enemy?.id) h.lock = 0
  let goal = h.to,
    stop = 2
  if (h.dir) {
    move(w, h, h.dir.x * 100, h.dir.y * 100, a.speed)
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
      if (enemy && (w.clock + h.seat * 4) % 17 === 0)
        cast(w, h, Math.floor((w.clock + h.seat * 4) / 17) % 3, true)
    }
    if (h.advance && goal && enemy && distance(h, enemy) <= roles[h.role].reach + enemy.size) {
      if (!h.attack) heroAttack(w, h)
      return
    }
    if (goal && distance(goal, h) > stop) move(w, h, goal.x - h.x, goal.y - h.y, a.speed, true)
    else h.to = null
  }
  if (!h.attack) heroAttack(w, h)
}
function clear(w) {
  w.partySize = 0
  w.checkpoint = null
  w.zones = []
  for (const h of w.heroes) {
    h.level++
    h.points++
    if (w.stage === stages.length - 1) {
      const old = h.max
      h.max = attributes(h).max
      if (h.hp) h.hp += h.max - old
    }
  }
  if (w.stage === stages.length - 1) {
    w.phase = 'won'
    return
  }
  w.phase = 'ready'
  w.stage++
  w.wave = 0
  for (const h of w.heroes) {
    h.gold += 100 + 20 * w.stage
    outfitBot(h, w.stage)
    refresh(h)
  }
}
export function step(w) {
  if (w.phase !== 'battle') return
  w.clock++
  if (w.next && !--w.next) wave(w)
  for (const h of w.heroes)
    if (h.hp && onPad(w.stage, h)) {
      if (w.stage === 3) h.haste = Math.max(h.haste, 4)
      if (w.clock % HZ === 0) {
        if (w.stage === 0) h.hp = Math.min(h.max, h.hp + Math.ceil(h.max * 0.04))
        if (w.stage === 1) hurt(w, h, Math.ceil(h.max * 0.055))
      }
    }
  for (const e of w.enemies)
    if (e.hp && onPad(w.stage, e)) {
      if (w.stage === 4) e.exposed = Math.max(e.exposed, 3)
      if (w.stage === 1 && w.clock % HZ === 0 && !e.boss)
        hit(w, e, Math.floor(e.max * 0.08), nearest(w.heroes, e))
    }
  for (const h of w.heroes) hero(w, h)
  for (const e of w.enemies) if (e.hp) monster(w, e)
  for (const z of w.zones)
    if (!--z.left) {
      // Staggered circles from one volley can overlap. A hero takes only one impact.
      for (const h of w.heroes) {
        if (!danger(z, h) || (z.volley && z.volley === h.lastVolley)) continue
        if (z.volley) h.lastVolley = z.volley
        hurt(w, h, z.damage)
      }
      w.events.push(['impact', z.x, z.y, z.r, z.cross])
    }
  w.zones = w.zones.filter((z) => z.left)
  w.enemies = w.enemies.filter((e) => e.hp)
  separate(w, w.heroes, 60)
  resolveContacts(w)
  separate(w, w.enemies, 32)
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
  const { checkpoint, ...state } = w
  return {
    ...state,
    canRetry: w.phase === 'lost' && checkpoint?.stage === w.stage,
    events: w.events.splice(0),
    enemies: w.enemies.map((e) => ({ ...e })),
    zones: w.zones.map((z) => ({ ...z })),
    heroes: w.heroes.map((h) => ({
      ...h,
      cd: [...h.cd],
      deck: [...h.deck],
      gear: [...h.gear],
      slots: [...h.slots],
      ranks: [...h.ranks],
      dir: h.dir && { ...h.dir },
    })),
  }
}
export function save(w) {
  return JSON.stringify({ ...w, events: [] })
}
export function restore(raw) {
  try {
    const w = JSON.parse(raw)
    if (w.map.id === 'elements-v1') {
      for (const h of w.heroes) {
        if (h.gear.length !== 4) return
        h.slots = h.gear.flatMap((n, i) => (n ? [i] : []))
        while (h.slots.length < 6) h.slots.push(-1)
        h.gear.push(0, 0, 0, 0)
        if (w.phase === 'won') h.level = stages.length + 1
        Object.assign(h, { ranks: [1, 1, 1], order: -1, points: h.level - 1, combo: 0 })
        if (!roles[h.role]) return
        const a = attributes(h)
        h.hp = Math.round((h.hp / h.max) * a.max)
        h.max = a.max
        bound(h, w.stage)
        if (h.to) bound(h.to, w.stage)
      }
      for (const e of w.enemies) bound(e, w.stage)
      w.map.id = version
    }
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
    const cp = w.checkpoint
    if (
      cp &&
      (cp.stage !== w.stage ||
        !['battle', 'lost'].includes(w.phase) ||
        !Number.isInteger(cp.clock) ||
        cp.clock < 0 ||
        cp.clock > w.clock ||
        !Number.isInteger(cp.kills) ||
        cp.kills < 0 ||
        cp.kills > w.kills ||
        !Array.isArray(cp.heroes) ||
        cp.heroes.length !== 4)
    )
      return
    for (const h of [...w.heroes, ...(cp?.heroes || [])]) {
      if (
        !roles[h.role] ||
        h.deck.length !== 3 ||
        !h.deck.every((id) => Object.hasOwn(spells, id)) ||
        !Number.isInteger(h.level) ||
        h.level < 1 ||
        h.level !== w.stage + 1 + Number(w.phase === 'won') ||
        !Number.isInteger(h.gold) ||
        h.gold < 0 ||
        h.gear.length !== equipment.length ||
        !h.gear.every((n) => Number.isInteger(n) && n >= 0 && n <= 3) ||
        h.slots.length !== 6 ||
        !h.slots.every((i) => Number.isInteger(i) && (i === -1 || h.gear[i] > 0)) ||
        h.gear.some((n, i) => h.slots.filter((j) => j === i).length !== Number(n > 0)) ||
        !Number.isInteger(h.order) ||
        h.order < -1 ||
        h.order >= equipment.length ||
        !Number.isInteger(h.points) ||
        h.points < 0 ||
        h.ranks.length !== 3 ||
        !h.ranks.every((n) => Number.isInteger(n) && n >= 1 && n <= 5) ||
        h.ranks.reduce((v, n) => v + n - 1, h.points) !== h.level - 1 ||
        h.cd.length !== 3
      )
        return
      h.dir = null
      h.ult ??= 0
      h.halt ??= false
      h.advance ??= false
    }
    w.events = []
    return w
  } catch {}
}
