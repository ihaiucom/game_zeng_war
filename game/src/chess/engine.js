import { life, limit, names, field, interest, seals, wild } from './data.js'
import { newPool, random, trade, plan, refresh, retire, experience } from './market.js'
import { duel, advance, monsters } from './battle.js'

export function create(options = {}, previous) {
  const players = names.map((_, i) => ({
    seat: i + 1,
    hp: life,
    gold: 5,
    level: 2,
    xp: 0,
    wins: 0,
    streak: 0,
    units: [],
    shop: [],
    lock: false,
    seals: [],
    options: [],
    rank: 0,
    ready: false,
    enemy: 0,
    report: null,
  }))
  return {
    map: { id: 'chess' },
    version: 1,
    phase: 'ready',
    stage: 'room',
    round: 0,
    uid: 0,
    players,
    seed: Math.floor(Math.random() * 4294967296),
    hard: previous?.hard ?? options.hard === true,
    solo: false,
    online: [],
    humans: [],
    host: 0,
    pool: newPool(),
    fights: [],
    time: 0,
    epoch: (previous?.epoch || 0) + 1,
  }
}
export function solo(hard = false, seed) {
  const w = create({ hard })
  w.solo = true
  if (seed != null) w.seed = seed
  roster(w, [{ seat: 1, online: true }])
  prepare(w)
  return w
}
export function roster(w, players) {
  w.online = players.filter((p) => p.online).map((p) => p.seat)
  w.host = w.online[0] || 0
  if (w.stage === 'room') w.humans = players.map((p) => p.seat)
  else for (const seat of w.online) if (!w.humans.includes(seat)) w.humans.push(seat)
}
export const canJoin = (w) => w.stage === 'room'
export const canRestart = (w, seat) => w.host === seat
const live = (w) => w.players.filter((p) => p.hp > 0)
function pair(w, alive) {
  if (wild.includes(w.round)) {
    for (const p of alive) p.enemy = 0
    return
  }
  const offset = w.round - wild.filter((r) => r <= w.round).length - 1
  // Circle schedule. With three survivors the odd player faces a one-way copy.
  const rotation = offset % (alive.length === 4 ? 3 : alive.length)
  const order =
    alive.length === 4
      ? [alive[0], ...alive.slice(rotation + 1), ...alive.slice(1, rotation + 1)]
      : [...alive.slice(rotation), ...alive.slice(0, rotation)]
  order.forEach((p, i) => (p.enemy = (order[i ^ 1] || order[0]).seat))
}
function prepare(w) {
  w.phase = 'battle'
  w.stage = 'prep'
  w.time = 20 * (w.round === 0 ? 45 : 32)
  w.round++
  w.fights = []
  const alive = live(w)
  pair(w, alive)
  for (const p of alive) {
    p.ready = false
    p.planned = false
    if (!p.lock) refresh(w, p)
    p.lock = false
  }
  for (const p of alive)
    if (!w.humans.includes(p.seat)) {
      plan(w, p)
      p.planned = true
    }
}
function fight(w) {
  w.stage = 'fight'
  w.time = 0
  const alive = live(w)
  for (const p of alive) {
    if (!w.online.includes(p.seat) && !p.planned && !p.ready) plan(w, p)
    if (p.options.length) trade(w, p, { action: 'seal', index: p.options[0] })
    p.ready = false
  }
  for (const p of alive) {
    const other = p.enemy ? w.players[p.enemy - 1] : monsters(w.round)
    if (other.seat && other.enemy === p.seat && other.seat < p.seat) continue
    const f = duel(p, other, Math.floor(random(w) * 16))
    f.mirror = !!other.seat && other.enemy !== p.seat
    w.fights.push(f)
  }
}
export const getFight = (w, seat) => w.fights.find((f) => f.a === seat || (!f.mirror && f.b === seat))
function resolve(w, p) {
  const f = getFight(w, p.seat)
  const side = Number(f.b === p.seat)
  const win = f.winner === side,
    draw = f.winner === -1
  const survivors = f.units.filter((u) => u.side !== side && u.hp)
  const alive = f.units.filter((u) => u.side === side && u.hp).length
  const damage = win
    ? 0
    : draw
      ? 2
      : !p.enemy
        ? 3
        : Math.min(14, 2 + Math.floor(w.round / 4) + survivors.reduce((n, u) => n + u.star, 0))
  p.hp -= damage
  if (p.enemy) {
    if (win) p.wins++
    p.streak = draw ? 0 : win ? Math.max(0, p.streak) + 1 : Math.min(0, p.streak) - 1
  } else if (win) {
    const list = seals.flatMap((_, i) => (p.seals.includes(i) ? [] : [i]))
    while (p.options.length < 3 && list.length)
      p.options.push(...list.splice(Math.floor(random(w) * list.length), 1))
  }
  const bonus = win ? 1 : 0,
    bank = interest(p.gold),
    chain = p.enemy ? Math.min(3, Math.floor(Math.abs(p.streak) / 2)) : 0
  const income = 5 + bonus + bank + chain
  p.gold += income
  experience(p, 1)
  p.report = {
    round: w.round,
    win,
    draw,
    damage,
    alive,
    bank,
    chain,
    bonus,
    income,
    enemy: p.enemy,
    mirror: f.mirror,
    stats: f.units
      .filter((u) => u.side === side)
      .map(({ k, star, damage }) => ({ k, star, damage }))
      .sort((a, b) => b.damage - a.damage),
  }
}
export function standings(w) {
  return [...w.players].sort(
    (a, b) => (a.rank || 0) - (b.rank || 0) || b.hp - a.hp || b.wins - a.wins || a.seat - b.seat
  )
}
function settle(w) {
  const alive = live(w)
  for (const p of alive) resolve(w, p)
  const sorted = standings(w)
  // Resolve simultaneous knockouts by health before clamping overkill to zero.
  const over = live(w).length <= 1 || w.round >= limit || (w.solo && w.players[0].hp <= 0)
  for (const [i, p] of sorted.entries()) {
    if (!p.rank && (p.hp <= 0 || over)) {
      p.rank = i + 1
      p.hp = Math.max(0, p.hp)
      retire(w, p)
    }
  }
  w.stage = over ? 'end' : 'report'
  if (over) w.phase = w.solo && w.players[0].rank !== 1 ? 'lost' : 'won'
  w.time = 20 * 6
}
export function step(w) {
  if (w.phase !== 'battle') return
  if (w.stage === 'fight') {
    for (const f of w.fights) advance(f, () => random(w))
    if (w.fights.every((f) => f.winner != null)) {
      w.time++
      if (w.time >= 18) settle(w)
    }
    return
  }
  if (w.solo) return
  const active = live(w).filter((p) => w.online.includes(p.seat))
  if (--w.time <= 0 || active.every((p) => p.ready)) {
    if (w.stage === 'prep') fight(w)
    else prepare(w)
  }
}
export function command(w, c, seat) {
  if (!c || typeof c !== 'object') return '无效指令'
  if (!w.online.includes(seat)) return '席位已离线'
  if (w.stage === 'room') {
    if (c.action !== 'start' || w.host !== seat) return '请由房主开始'
    if (w.online.length < 2) return '还需一位在线对手'
    w.humans = [...w.online]
    prepare(w)
    return
  }
  if (w.phase !== 'battle' || c.round !== w.round || c.epoch !== w.epoch) return '回合已变化'
  const p = w.players[seat - 1]
  if (!p.hp) return '已淘汰，可以继续观战'
  if (w.stage === 'report' && c.action === 'next') {
    if (w.solo) prepare(w)
    else p.ready = true
    return
  }
  if (w.stage !== 'prep') return '请在备战时操作'
  if (c.action === 'ready') {
    if (!p.ready && !field(p).length && c.empty !== true) return '先招募一名棋子上场'
    if (p.options.length) return '请先选择星印'
    if (w.solo) fight(w)
    else p.ready = !p.ready
    return
  }
  if (p.ready) return '请先取消准备'
  return trade(w, p, c)
}

// Public formations are visible to scouts. Only transmit the requesting seat's
// private economy, bench, offers, and the relevant battle (one per client).
export function snapshot(w, seat = 1) {
  const own = w.players[seat - 1]
  const watching = own.hp || getFight(w, seat) ? seat : (w.fights[0]?.a ?? live(w)[0]?.seat)
  const f = getFight(w, watching)
  const battle = f && {
    a: f.a,
    b: f.b,
    tick: f.tick,
    winner: f.winner,
    events: f.events,
    mirror: f.mirror,
    units: f.units.map(
      ({ id, k, star, side, pos, from, moved, hit, dead, hp, max, shield, mana, stun, face, damage }) => ({
        id,
        k,
        star,
        side,
        pos,
        from,
        moved,
        hit,
        dead,
        hp,
        max,
        shield,
        mana,
        stun,
        face,
        damage,
      })
    ),
  }
  return {
    phase: w.phase,
    stage: w.stage,
    round: w.round,
    epoch: w.epoch,
    hard: w.hard,
    time: w.time,
    solo: w.solo,
    online: w.online,
    humans: w.humans,
    host: w.host,
    watching,
    battle,
    players: w.players.map((p) =>
      p.seat === seat
        ? { ...p, units: p.units.map((u) => ({ ...u })) }
        : {
            seat: p.seat,
            hp: p.hp,
            level: p.level,
            rank: p.rank,
            wins: p.wins,
            streak: p.streak,
            enemy: p.enemy,
            ready: p.ready,
            seals: p.seals,
            units: field(p),
          }
    ),
  }
}
