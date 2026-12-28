import { roster, stock, odds, need, field, copies, refund, bonds } from './data.js'

export function random(w) {
  w.seed = (Math.imul(w.seed, 1664525) + 1013904223) >>> 0
  return w.seed / 4294967296
}
export const newPool = () => roster.map((r) => stock[r.cost])
const groups = stock.map((_, cost) => roster.flatMap((r, k) => (r.cost === cost ? [k] : [])))
function offer(w, p) {
  let ticket = random(w) * 100
  let cost = odds[p.level].findIndex((n) => (ticket -= n) < 0) + 1
  for (let i = 0; i < p.level && cost > 0; i++) {
    const available = groups[cost].filter((k) => w.pool[k] > 0)
    if (available.length) {
      const k = available[Math.floor(random(w) * available.length)]
      w.pool[k]--
      return k
    }
    cost = cost === 1 ? Math.min(4, p.level - 1) : cost - 1
  }
  return null
}
function clear(w, p) {
  for (const k of p.shop) if (k != null) w.pool[k]++
  p.shop = []
}
export function refresh(w, p) {
  clear(w, p)
  p.shop = Array.from({ length: 5 }, () => offer(w, p))
  p.lock = false
}
export function retire(w, p) {
  clear(w, p)
  for (const u of p.units) w.pool[u.k] += copies(u)
  p.units = []
}
export function experience(p, n) {
  p.xp += n
  while (p.level < 8 && p.xp >= need[p.level]) {
    p.xp -= need[p.level++]
  }
  if (p.level === 8) p.xp = 0
}
function vacancy(p, start, end) {
  for (let i = start; i < end; i++) if (!p.units.some((u) => u.pos === i)) return i
  return -1
}

const rows = [
  [3, 4, 2, 5, 1, 6, 0, 7],
  [26, 29, 25, 30, 27, 28, 24, 31],
  [19, 20, 18, 21, 17, 22, 16, 23],
  [8, 15, 9, 14, 10, 13, 11, 12],
  [21, 18, 20, 19, 22, 17, 23, 16],
]
function square(p, k) {
  return rows[roster[k].job].find((pos) => !p.units.some((u) => u.pos === pos)) ?? vacancy(p, 0, 32)
}
export function purchase(w, p, index) {
  const k = p.shop[index]
  if (!Number.isInteger(index) || k == null) return '这张棋已售出'
  const cost = roster[k].cost
  if (p.gold < cost) return '金币不足'
  const pos = field(p).length < p.level ? square(p, k) : vacancy(p, 32, 40)
  if (pos < 0 && p.units.filter((u) => u.k === k && u.star === 1).length < 2) return '候补已满，请先出售棋子'
  p.gold -= cost
  p.shop[index] = null
  p.units.push({ k, pos: pos < 0 ? 40 : pos, id: ++w.uid, star: 1 })
  for (let star = 1; star < 3; star++) {
    const matches = p.units.filter((u) => u.k === k && u.star === star)
    if (matches.length < 3) break
    // Keep an existing deployed piece, including on a full bench.
    matches.sort((a, b) => Number(a.pos >= 32) - Number(b.pos >= 32))
    matches[0].star++
    for (const u of matches.slice(1)) p.units.splice(p.units.indexOf(u), 1)
  }
}
function sell(w, p, u) {
  p.gold += refund(u)
  w.pool[u.k] += copies(u)
  p.units.splice(p.units.indexOf(u), 1)
}
function score(u, chosen) {
  const piece = roster[u.k]
  const seen = chosen.some((v) => v.k === u.k)
  const counts = bonds(chosen)
  let points = u.star * 5 + piece.cost
  if (!seen) {
    for (const i of [piece.faction, 4 + piece.job]) if (counts[i] === 1 || counts[i] === 3) points += 1.6
  } else points -= 1.4
  if (piece.range === 1 && !chosen.some((v) => roster[v.k].range === 1)) points += 2
  return points
}
export function arrange(p) {
  const chosen = [],
    remaining = p.units.slice()
  while (chosen.length < p.level && remaining.length) {
    let best = -Infinity,
      idx = 0
    for (const [i, u] of remaining.entries()) {
      const value = score(u, chosen)
      if (value > best) {
        best = value
        idx = i
      }
    }
    chosen.push(...remaining.splice(idx, 1))
  }
  remaining.forEach((u, i) => (u.pos = 32 + i))
  for (const u of chosen) u.pos = -1
  for (const u of chosen) u.pos = square(p, u.k)
}

// A reserve can still swap with a deployed piece when the field is full.
function moveError(p, u, pos) {
  if (!Number.isInteger(pos) || pos < 0 || pos >= 40) return '只能部署在己方半场或候补区'
  if (u.pos >= 32 && pos < 32 && !p.units.some((v) => v.pos === pos) && field(p).length >= p.level)
    return '人口已满，可交换场上棋子'
}

export function placementRange(p, u, pos) {
  return pos < 32 && !moveError(p, u, pos) ? roster[u.k].range : 0
}

export function trade(w, p, c) {
  switch (c.action) {
    case 'buy':
      if (p.shop[c.index] !== c.k) return '商店已变化'
      return purchase(w, p, c.index)
    case 'roll':
      if (p.gold < 2) return '刷新需要 2 金'
      p.gold -= 2
      refresh(w, p)
      return
    case 'lock':
      p.lock = !p.lock
      return
    case 'level':
      if (p.level === 8) return '已达最高等级'
      if (p.gold < 4) return '研习需要 4 金'
      p.gold -= 4
      experience(p, 4)
      return
    case 'auto':
      arrange(p)
      return
    case 'sell':
    case 'move': {
      const u = p.units.find((u) => u.id === c.id)
      if (!u) return '未找到棋子'
      if (c.action === 'sell') return sell(w, p, u)
      const error = moveError(p, u, c.pos)
      if (error) return error
      const other = p.units.find((v) => v.pos === c.pos)
      if (other) other.pos = u.pos
      u.pos = c.pos
      return
    }
    case 'seal':
      if (!p.options.includes(c.index)) return '请从本轮奖励中选择'
      p.seals.push(c.index)
      p.options = []
      return
    default:
      return '操作无效'
  }
}

export function plan(w, p) {
  if (p.options.length) trade(w, p, { action: 'seal', index: p.options[0] })
  const expert = w.hard
  const reserve = p.hp <= 10 || w.round >= 15 ? 0 : Math.min(20, w.round * 1.5)
  if (p.level < 8 && p.gold >= reserve + 4 && p.level < 3 + w.round * 0.53) trade(w, p, { action: 'level' })
  const picks = expert ? 6 : 3
  for (let i = 0; i < picks; i++) {
    let best = 0,
      index = -1
    const active = field(p)
    for (const [j, k] of p.shop.entries()) {
      if (k == null || roster[k].cost > p.gold) continue
      const count = p.units.reduce((n, u) => n + (u.k === k ? copies(u) : 0), 0)
      if (count >= 9) continue
      const weight = count ? 10 + (count % 3 === 2 ? 6 : 0) : score({ k, star: 1 }, active) - 4
      if (weight > best) {
        best = weight
        index = j
      }
    }
    if (index === -1 || (best < 10 && active.length >= p.level && p.gold < reserve + 4)) {
      if (p.gold > reserve + 3 && expert) {
        trade(w, p, { action: 'roll' })
        continue
      }
      break
    }
    if (p.units.length >= p.level + 6) {
      const spare = p.units
        .filter((u) => u.pos >= 32)
        .sort((a, b) => a.star - b.star || refund(a) - refund(b))
      sell(w, p, spare[0])
    }
    purchase(w, p, index)
    if (!expert && i === 1 && random(w) < 0.65) break
  }
  arrange(p)
}
