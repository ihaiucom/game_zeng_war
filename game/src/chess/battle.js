import { roster, field, bonds, tier, scale } from './data.js'

export const duration = 20 * 24
export const distance = (a, b) => Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 3) - (b >> 3)))
const neighbors = Array.from({ length: 64 }, (_, i) =>
  [-8, 8, -1, 1, -9, -7, 7, 9].map((d) => i + d).filter((n) => n >= 0 && n < 64 && distance(n, i) === 1)
)

export function monsters(round) {
  const rows = {
    1: [
      [20, 3],
      [20, 5],
    ],
    5: [
      [21, 2],
      [21, 5],
      [20, 11],
      [20, 12],
    ],
    10: [
      [22, 3],
      [21, 2],
      [21, 5],
      [20, 9],
      [20, 14],
    ],
    15: [
      [22, 2],
      [22, 5],
      [21, 3],
      [21, 4],
      [20, 9],
      [20, 14],
    ],
  }
  return {
    seat: 0,
    seals: [],
    units: rows[round].map(([k, pos], i) => ({
      k,
      pos,
      id: -i - 1,
      star: round === 15 ? 2 : round === 10 && k !== 22 ? 2 : 1,
    })),
  }
}

function squad(p, side) {
  const units = field(p)
  const levels = bonds(units).map(tier)
  const boost = (n, low, high) => (levels[n] === 2 ? high : levels[n] === 1 ? low : 0)
  const seal = (i) => Number(p.seals.includes(i))
  return units.map((u) => {
    const { hp, atk, range, job } = roster[u.k]
    const max = Math.round(hp * scale(u.star) * (1 + seal(0) * 0.18))
    const pos = side ? 31 - u.pos : 32 + u.pos
    return {
      id: u.id,
      k: u.k,
      star: u.star,
      side,
      pos,
      from: pos,
      moved: -10,
      hit: -30,
      dead: null,
      hp: max,
      max,
      shield: Math.round(max * boost(0, 0.12, 0.28)),
      mana: boost(8, 25, 55) + seal(3) * 28,
      atk: Math.round(
        atk *
          scale(u.star) *
          (1 + boost(1, 0.12, 0.28) + 0.15 * seal(1) + (job === 1 ? boost(5, 0.25, 0.65) : 0))
      ),
      speed: 1 + boost(3, 0.14, 0.32) + 0.18 * seal(2),
      drain: boost(2, 0.12, 0.26) + 0.12 * seal(5),
      crit: job === 3 ? boost(7, 0.35, 0.75) : 0,
      armor: job === 0 ? boost(4, 0.22, 0.42) : 0,
      power: 1 + boost(6, 0.24, 0.55) + 0.3 * seal(4),
      range,
      stun: 0,
      haste: 0,
      exposed: false,
      next: 1,
      damage: 0,
      face: side ? Math.PI / 2 : -Math.PI / 2,
    }
  })
}
function walk(u, pos, tick) {
  u.from = u.pos
  u.pos = pos
  u.moved = tick
  u.next = tick + 6
  u.face = Math.atan2((pos >> 3) - (u.from >> 3), (pos & 7) - (u.from & 7))
}
export function duel(a, b, first = 0) {
  const units = [...squad(a, 0), ...squad(b, 1)]
  // Jump toward the enemy back row once. Reserve the landing cell immediately.
  for (const u of units)
    if (roster[u.k].job === 3) {
      const back = (u.side ? 56 : 0) + (u.pos & 7)
      const landing = [back, ...neighbors[back]].find((n) => !units.some((v) => v.pos === n))
      if (landing != null) walk(u, landing, 0)
    }
  return { a: a.seat, b: b.seat, units, tick: 0, events: [], serial: 0, first, winner: null }
}

// Flood the board once to find a reachable firing position. Every step, including
// the first step of a detour, reserves a different cell from the other fighters.
const queue = new Uint8Array(64),
  firstStep = new Int8Array(64)
function approach(f, u, targets) {
  firstStep.fill(-1)
  for (const v of f.units) if (v.hp > 0) firstStep[v.pos] = -2
  queue[0] = u.pos
  let end = 1
  for (let i = 0; i < end; i++) {
    const cell = queue[i]
    for (const n of neighbors[cell]) {
      if (firstStep[n] !== -1) continue
      firstStep[n] = i === 0 ? n : firstStep[cell]
      for (const v of targets)
        if (distance(n, v.pos) <= u.range) {
          walk(u, firstStep[n], f.tick)
          return
        }
      queue[end++] = n
    }
  }
  u.next = f.tick + 3
}

function record(f, u, v, type, amount) {
  f.events.push({ n: ++f.serial, t: f.tick, id: u.id, k: u.k, from: u.pos, to: v.pos, type, amount })
}
function hurt(f, u, v, value, type = 'skill', stun = 0) {
  if (v.hp <= 0) return 0
  let amount = Math.max(1, Math.round(value * (1 - v.armor) * (v.exposed ? 1.35 : 1)))
  const absorb = Math.min(v.shield, amount)
  v.shield -= absorb
  amount = Math.min(v.hp, amount - absorb)
  v.hp -= amount
  u.damage += amount
  v.mana = Math.min(100, v.mana + Math.min(20, Math.ceil((70 * amount) / v.max)))
  if (stun) v.stun = Math.max(v.stun, f.tick + stun)
  if (!v.hp) v.dead = f.tick
  u.hp = Math.min(u.max, u.hp + Math.round(amount * u.drain))
  record(f, u, v, type, -amount)
  return amount
}
function cast(f, u, v, enemies) {
  const power = u.atk * u.power
  const hit = (target, factor, stun = 0) => hurt(f, u, target, factor * power, 'skill', stun)
  function area(center, radius, factor, stun = 0) {
    for (const target of enemies) if (distance(center.pos, target.pos) <= radius) hit(target, factor, stun)
  }
  const allies = f.units.filter((a) => a.side === u.side && a.hp).sort((a, b) => a.hp / a.max - b.hp / b.max)
  function heal(target, n) {
    const amount = Math.min(target.max - target.hp, Math.round(n))
    target.hp += amount
    record(f, u, target, 'heal', amount)
  }
  switch (u.k) {
    case 0: {
      const n = Math.round(u.max * 0.32 * u.power)
      u.shield += n
      record(f, u, u, 'shield', n)
      break
    }
    case 1:
      area(v, 1, 2.4)
      break
    case 2:
      area(v, 1, 2.8, 20)
      break
    case 3:
      hit(v, 4, 40)
      break
    case 4:
      heal(allies[0], power * 5)
      break
    case 5:
      area(u, 2, 2.5, 30)
      break
    case 6:
      hit(v, 3)
      v.mana = Math.max(0, v.mana - 40)
      break
    case 7:
    case 16:
      for (const t of enemies.slice(0, u.k === 7 ? 3 : 4)) hit(t, 2)
      break
    case 8:
      hit(v, 2.6, 36)
      break
    case 9:
    case 19:
      for (const t of allies.slice(0, u.k === 9 ? 3 : 2)) heal(t, power * (u.k === 9 ? 3 : 3.5))
      break
    case 10:
    case 21:
      area(u, 1, 2, 20)
      break
    case 11:
      for (const t of enemies) if ((t.pos & 7) === (v.pos & 7)) hit(t, 3, 20)
      break
    case 12:
      area(v, 1, 1.7)
      for (const t of enemies) if (distance(v.pos, t.pos) <= 1) t.mana = Math.max(0, t.mana - 50)
      break
    case 13:
      heal(u, hit(v, 3))
      break
    case 14:
      for (const t of allies) {
        t.haste = f.tick + 80
        record(f, u, t, 'haste', 0)
      }
      break
    case 15:
      area(v, 1, 3)
      break
    case 17:
      hit(v, 3)
      v.exposed = true
      break
    case 18:
      hit(v, v.hp < v.max / 2 ? 8 : 4)
      break
    case 20:
      hit(v, 2)
      break
    case 22:
      area(u, 2, 2.4, 22)
      break
  }
}

function act(f, u, random) {
  const enemies = f.units.filter((v) => v.side !== u.side && v.hp > 0)
  if (!enemies.length) return
  enemies.sort((a, b) => distance(u.pos, a.pos) - distance(u.pos, b.pos) || a.hp - b.hp)
  const v = enemies[0]
  if (distance(u.pos, v.pos) > u.range) return approach(f, u, enemies)
  u.face = Math.atan2((v.pos >> 3) - (u.pos >> 3), (v.pos & 7) - (u.pos & 7))
  u.hit = f.tick
  u.next = f.tick + Math.round(19 / (u.speed + (u.haste > f.tick ? 0.55 : 0)))
  if (u.mana >= 100) {
    u.mana = 0
    cast(f, u, v, enemies)
  } else {
    const critical = u.crit > 0 && random() < u.crit
    hurt(f, u, v, u.atk * (critical ? 2 : 1), critical ? 'crit' : 'hit')
    u.mana = Math.min(100, u.mana + 26)
  }
}

export function advance(f, random) {
  if (f.winner !== null) return
  f.tick++
  while (f.events.length && f.events[0].t < f.tick - 4) f.events.shift()
  // Rotate initiative so neither seat always lands the first attack.
  for (let i = 0; i < f.units.length; i++) {
    const u = f.units[(f.tick + f.first + i) % f.units.length]
    if (u.hp && f.tick >= u.next && f.tick >= u.stun) act(f, u, random)
  }
  const hp = [0, 0],
    max = [0, 0]
  for (const u of f.units) {
    hp[u.side] += u.hp
    max[u.side] += u.max
  }
  if (!hp[0] || !hp[1] || f.tick >= duration) {
    const diff = hp[0] / (max[0] || 1) - hp[1] / (max[1] || 1)
    f.winner = diff > 0 ? 0 : diff < 0 ? 1 : -1
  }
}
