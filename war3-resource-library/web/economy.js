import { placement } from '../shared/placements.js'
import { spawn, stop, fx, kill } from './runUnits.js'
import { advance, distance, route, landing, mobile, follow, reachableRoute } from './navigation.js'
import { buildingSounds } from './production.js'
import { heroesOf, permanentHero, revivalOffer, reviveHero } from './heroes.js'

export const factions = {
  human: { name: '人族', hall: 'htow', worker: 'hpea', farm: 'hhou', barracks: 'hbar', soldier: 'hfoo' },
  orc: { name: '兽族', hall: 'ogre', worker: 'opeo', farm: 'otrb', barracks: 'obar', soldier: 'ogru' },
  nightelf: {
    name: '暗夜精灵',
    hall: 'etol',
    worker: 'ewsp',
    farm: 'emow',
    barracks: 'eaom',
    soldier: 'earc',
  },
  undead: { name: '亡灵', hall: 'unpl', worker: 'uaco', farm: 'uzig', barracks: 'usep', soldier: 'ugho' },
}
export const mine = (o) => ['ngol', 'ugol', 'egol'].includes(o?.id)
export const isTree = (o) => o.group === 'destructibles' && !o.dead && o.row?.type?.includes('树')
export const gatherer = (o) => o?.row?.abilities?.some((id) => ['Ahar', 'Ahrl', 'Aaha', 'Awha'].includes(id))
export const idleWorker = (a) =>
  !a.dead &&
  !a.hidden &&
  a.player === 0 &&
  !a.militia &&
  gatherer(a) &&
  !a.job &&
  !a.path.length &&
  !a.following &&
  !a.orders?.length &&
  !a.target &&
  !a.cast
export const builder = (o) => !!o?.row?.build?.length
export const town = (o) =>
  o?.motion?.tags?.includes('townhall') ||
  ['htow', 'hkee', 'hcas', 'ogre', 'ostr', 'ofrt', 'unpl', 'unp1', 'unp2', 'etol', 'etoa', 'etoe'].includes(
    o?.id
  )
export const openBase = (doc) =>
  doc.objects.some(mine) &&
  doc.objects.some(
    (o) =>
      o.id === 'sloc' &&
      !doc.objects.some((a) => a.player === o.player && a.group === 'units' && a.id !== 'sloc')
  )
const ready = (o) => !o.dead && !o.site
const usable = (o) => ready(o) && !o.hidden
export const hasBuilding = (w, o, id) =>
  o.id === id ||
  o.row?.building?.from.some((prev) => prev === id || w.db.unit.get(prev)?.building?.from.includes(id))
const owned = (sim, p) => sim.units.filter((o) => !o.dead && o.player === p)
const nearest = (list, p) => list.reduce((a, b) => (!a || distance(b, p) < distance(a, p) ? b : a), null)
export function bank(sim, p = 0) {
  return (sim.banks[p] ??= { gold: 500, wood: 150, tech: {}, next: 0 })
}
export function supply(sim, p) {
  let used = 0,
    limit = 0,
    reserved = 0
  for (const a of sim.units) {
    // Fallen heroes keep their food and their place in the hero roster.
    if (a.player !== p || (a.dead && !permanentHero(a))) continue
    if (!a.site && !a.temporary) {
      used += a.stats.fused || 0
      limit += a.stats.fmade || 0
    }
    if (!a.dead) for (const q of a.queue || []) reserved += q.food
  }
  return { used, reserved, limit: Math.min(limit, 100) }
}
const sound = (w, a, key) => {
  if (a.player === 0 && key) w.effectSound?.(key)
}
const cue = (w, a, name) => {
  if (w.db.mechanics?.sounds) sound(w, a, buildingSounds(w.db.mechanics.sounds, a.row)[name])
}
function produce(w, sim, id, p, point) {
  const a = spawn(placement('units', id, 'runtime-' + ++sim.serial, -1, point, { player: p }), w)
  if (!a.row) return
  a.runtime = true
  if (!a.row.building) {
    const xy = landing(
      sim,
      a,
      point,
      sim.movers.filter((o) => !o.dead && !o.inside),
      20
    )
    if (!xy) return
    Object.assign(a, xy)
  }
  sim.actors.push(a)
  sim.units.push(a)
  if (mobile(a)) sim.movers.push(a)
  for (const [tech, rank] of Object.entries(bank(sim, p).tech)) {
    for (let i = 0; i < rank; i++) applyTech(a, sim.mechanics.tech[tech], i)
  }
  return a
}
export function setupEconomy(w, sim, first) {
  sim.banks ??= {}
  sim.mechanics ??= {}
  sim.opening ??= w.opening ?? (openBase(w.doc) ? 'human' : 'placed')
  sim.rivals ??= w.run?.rivals ?? sim.opening !== 'placed'
  sim.trees = sim.actors.filter(isTree)
  for (const m of sim.units.filter(mine)) m.gold = Math.max(0, m.gold ?? 12500)
  if (!first || sim.opening === 'placed') return
  const seen = new Set()
  for (const start of w.doc.objects.filter((o) => o.id === 'sloc' && o.player < 12)) {
    const p = start.player
    if (seen.has(p) || owned(sim, p).length) continue
    seen.add(p)
    const race = p === 0 ? sim.opening : ['human', 'orc', 'nightelf', 'undead'][p % 4]
    const f = factions[race]
    if (!f || !w.db.unit?.has(f.hall)) continue
    const origin = startingPoint(sim, start, f.hall)
    if (!origin) continue
    const hall = produce(w, sim, f.hall, p, origin)
    const b = bank(sim, p)
    b.race = race
    b.start = hall.key
    const gold = nearest(
      sim.units.filter((o) => mine(o) && usable(o) && o.gold > 0),
      hall
    )
    const dir = gold ? Math.atan2(gold.y - hall.y, gold.x - hall.x) : -Math.PI / 2
    if (gold && distance(gold, hall) < 1500 && ['nightelf', 'undead'].includes(race)) {
      const id = race === 'undead' ? 'ugol' : 'egol'
      const replacement = spawn({ ...gold.source, id, player: p }, w)
      Object.assign(gold, replacement, { source: gold.source, gold: gold.gold })
    }
    const ids = race === 'undead' ? ['uaco', 'uaco', 'uaco', 'ugho'] : Array(5).fill(f.worker)
    for (let i = 0; i < ids.length; i++) {
      const angle = (Math.PI * 2 * i) / ids.length
      const r = gold && distance(gold, hall) < 1250 ? distance(gold, hall) * 0.54 : 425
      const worker = produce(w, sim, ids[i], p, {
        x: hall.x + r * Math.cos(dir) + 70 * Math.sin(angle),
        y: hall.y + r * Math.sin(dir) + 70 * Math.cos(angle),
      })
      if (worker) worker.angle = (dir * 180) / Math.PI
    }
  }
  sim.rebuild = true
}
export function halfSize(sim, id) {
  const motion = sim.movement?.units[id]
  const mask = sim.movement?.footprints?.[motion?.path]
  return {
    x: (mask?.width || Math.max(4, Math.round((motion?.radius || 100) / 16))) * 16,
    y: (mask?.height || Math.max(4, Math.round((motion?.radius || 100) / 16))) * 16,
  }
}
// A group placement assigns just one worker. Spread planned sites across the
// selection before giving a second site to anyone. A direct order to assist
// an existing foundation is different and still applies to the entire group.
export function constructionWorker(w, leader, id, point) {
  const multi = leader.row?.race === 'human' && w.selected?.has(leader.key) && w.selected.size > 1
  const candidates = multi ? w.run.units : [leader]
  let best = null
  for (const a of candidates) {
    if (
      (multi && !w.selected.has(a.key)) ||
      a.player !== leader.player ||
      a.row?.race !== leader.row?.race ||
      !a.row?.build?.includes(id) ||
      a.dead ||
      a.hidden ||
      a.mods.hex ||
      a.mods.stun
    )
      continue
    const orders = a.orders || []
    const planned =
      orders.filter((q) => q.target?.site && !q.target.dead).length + Number(a.job?.kind === 'build')
    const busy = !!(orders.length || a.job || a.cast || a.target || a.following || a.path.length)
    const last = orders.at(-1)
    const origin = last?.target || last?.point || a.job?.target || a.path.at(-1) || a
    const cost = distance(origin, point)
    if (
      !best ||
      planned < best.planned ||
      (planned === best.planned && ((!busy && best.busy) || (busy === best.busy && cost < best.cost)))
    )
      best = { worker: a, planned, busy, cost }
  }
  return best
}
export function siteAt(sim, id, pos, worker) {
  const { m } = sim,
    { x: rx, y: ry } = halfSize(sim, id)
  const x = Math.round((pos.x - rx) / 32) * 32 + rx,
    y = Math.round((pos.y - ry) / 32) * 32 + ry
  const site = { x, y, rx, ry }
  if (id === 'ugol') {
    const ore = sim.units.find((o) => o.id === 'ngol' && usable(o) && o.gold > 0 && distance(o, site) < 200)
    if (ore) return { ...site, x: ore.x, y: ore.y, ore }
    return { ...site, reason: '请选择未占用的金矿' }
  }
  const width = m.width * 4
  for (let i = (x - rx - m.center[0]) / 32; i < (x + rx - m.center[0]) / 32; i++)
    for (let j = (y - ry - m.center[1]) / 32; j < (y + ry - m.center[1]) / 32; j++) {
      if (i < 0 || j < 0 || i >= width || j >= m.height * 4 || m.pathing[j * width + i] & 10)
        return { ...site, reason: '地形禁止建造' }
      if (sim.blocks[j * width + i] & 2) return { ...site, reason: '树木或建筑占地' }
    }
  for (const a of sim.units) {
    if (a === worker || a.dead || a.hidden || a.inside || a.flying) continue
    const half = a.row?.building ? halfSize(sim, a.id) : { x: a.radius, y: a.radius }
    if (Math.abs(a.x - x) < rx + half.x && Math.abs(a.y - y) < ry + half.y)
      return { ...site, reason: '位置已被占用' }
  }
  return site
}
function startingPoint(sim, start, id) {
  for (let n = 0; n <= 8; n++)
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== n) continue
        const p = siteAt(sim, id, { x: start.x + i * 64, y: start.y + j * 64 })
        if (!p.reason) return p
      }
}

export function applyTech(a, t, rank) {
  if (!t?.affected.includes(a.id)) return
  const r = a.row
  a.row = { ...r, attacks: r.attacks.map((v) => ({ ...v })) }
  a.stats = { ...a.stats }
  for (const e of t.effects) {
    const n = Number(rank ? e.mod : e.base)
    if (!Number.isFinite(n)) continue
    if (e.kind === 'rlum') a.woodBonus = (a.woodBonus || 0) + n
    if (e.kind === 'rarm') a.stats.def = (a.stats.def || 0) + (a.stats.defup || 1)
    if (e.kind === 'rmvx') a.speed += n
    if (e.kind === 'rmnr') a.stats.regenmana += n
    if (e.kind === 'rhpr') a.stats.regenhp += n
    if (e.kind === 'rmnx') {
      a.maximumMana += n
      a.mana += n
    }
    if (e.kind === 'rhpx' || e.kind === 'rhpo') {
      const delta = e.kind === 'rhpx' ? n : Math.round(a.row.stats.hp * n)
      a.max += delta
      a.hp += delta
    }
    if (e.kind === 'rlev') {
      const slot = a.skills.find((s) => s.id === e.code)
      if (slot) {
        slot.rank = Math.min(slot.rank + 1, slot.skill.levels.length)
        slot.level = slot.skill.levels[slot.rank - 1]
      }
    }
    for (const v of a.row.attacks) {
      if (e.kind === 'ratd') {
        v.min += v.dice || 1
        v.max += v.dice || 1
      }
      if (e.kind === 'ratx') {
        v.min += n
        v.max += n
      }
      if (e.kind === 'ratr') v.range += n
      if (e.kind === 'rats') v.cooldown /= 1 + n
      if (e.kind === 'renw' && n & (1 << (v.index - 1))) v.enabled = true
    }
  }
}
export function offer(w, a, type, id) {
  const sim = w.run,
    b = bank(sim, a.player),
    r = w.db.unit.get(id),
    tech = sim.mechanics.tech?.[id]
  const rank = b.tech[id] || 0,
    info = type === 'research' ? tech?.levels[rank] : r
  if (!info) return null
  const prev = type === 'upgrade' && !sim.mechanics.relativeUpgradeCost ? a.row.stats : null
  const cost = (k) => Math.max(0, (r?.stats[k] || 0) - (prev?.[k] || 0))
  const recipe = {
    type,
    id,
    name: info.name,
    icon: info.icon,
    description: info.description,
    rank,
    gold: info.gold ?? cost('goldcost'),
    wood: info.wood ?? cost('lumbercost'),
    seconds: Math.max(1, info.seconds ?? r?.stats.bldtm ?? 1),
    food: type === 'train' ? r.stats.fused : 0,
  }
  const own = owned(sim, a.player)
  const queued = own.flatMap((o) => o.queue || [])
  const hero = type === 'train' && r.type === '英雄'
  const roster = hero ? heroesOf(sim, a.player) : []
  const heroes = hero
    ? roster.length + queued.filter((q) => q.type === 'train' && w.db.unit.get(q.id)?.type === '英雄').length
    : 0
  if (hero && !b.heroTrained && !heroes) {
    recipe.gold = 0
    recipe.wood = 0
    recipe.hero = true
  }
  const missing = (info.requires || []).filter(
    (key) => !b.tech[key] && !own.some((o) => ready(o) && hasBuilding(w, o, key))
  )
  const { used, reserved, limit } = supply(sim, a.player)
  if (a.dead || a.site) recipe.reason = '尚未完工'
  else if (type === 'upgrade' && a.queue?.some((q) => q.type === 'upgrade'))
    recipe.reason = a.queue[0].type === 'upgrade' ? '正在升级' : '升级已排队'
  else if (a.queue?.length >= 5) recipe.reason = '队列已满'
  else if (type === 'research' && queued.some((q) => q.id === id))
    recipe.reason = own.some((o) => o.queue?.[0]?.id === id) ? '正在研究' : '研究已排队'
  else if (hero && (queued.some((q) => q.id === id) || roster.some((o) => o.id === id)))
    recipe.reason = '已有此英雄'
  else if (hero && heroes >= 3) recipe.reason = '英雄已达上限'
  else if (
    hero &&
    heroes &&
    b.start &&
    !own.some(
      (o) =>
        ready(o) &&
        (heroes === 1
          ? ['hkee', 'hcas', 'ostr', 'ofrt', 'etoa', 'etoe', 'unp1', 'unp2']
          : ['hcas', 'ofrt', 'etoe', 'unp2']
        ).includes(o.id)
    )
  )
    recipe.reason = '需要升级主基地'
  else if (missing.length)
    recipe.reason =
      '需要' +
      missing.map((k) => w.db.unit.get(k)?.name || sim.mechanics.tech?.[k]?.levels[0]?.name || k).join('、')
  else if (b.gold < recipe.gold) recipe.reason = '黄金不足'
  else if (b.wood < recipe.wood) recipe.reason = '木材不足'
  else if (recipe.food && used + reserved + recipe.food > limit) recipe.reason = '人口不足'
  return recipe
}
export function options(w, a) {
  const r = a.row
  const fallen = r?.revives ? heroesOf(w.run, a.player).filter((h) => h.dead) : []
  const revivals = fallen.map((h) => revivalOffer(w.run, a, h, bank(w.run, a.player)))
  const standard = Object.entries({
    build: r?.build,
    train: r?.train,
    upgrade: r?.building?.upgrades,
    research: r?.researches,
  }).flatMap(([type, ids]) =>
    (ids || [])
      .map((id) => {
        // Keep each altar's hero button in the same slot when its action changes.
        const index = type === 'train' ? revivals.findIndex((q) => q.id === id) : -1
        return index >= 0 ? revivals.splice(index, 1)[0] : offer(w, a, type, id)
      })
      .filter(Boolean)
  )
  return [...standard, ...revivals]
}
function charge(sim, a, q, ratio = 1) {
  const b = bank(sim, a.player)
  b.gold -= Math.trunc(q.gold * ratio)
  b.wood -= Math.trunc(q.wood * ratio)
}
export function queueOrder(w, a, type, id, heroKey) {
  const q = options(w, a).find(
    (v) => v.id === id && v.type === type && (heroKey === undefined || v.heroKey === heroKey)
  )
  if (!q || q.reason || type === 'build') return false
  charge(w.run, a, q)
  ;(a.queue ??= []).push({ ...q, token: ++w.run.serial, elapsed: 0 })
  return true
}
// Move only waiting entries. Keeping the paid order object intact preserves
// hero identity, reserved food and the price charged at the time of ordering.
export function moveOrder(w, a, from, to) {
  const queue = a.queue
  if (
    a.dead ||
    a.site ||
    !queue ||
    from === to ||
    ![from, to].every((i) => Number.isInteger(i) && i > 0 && i < queue.length)
  )
    return false
  const [item] = queue.splice(from, 1)
  queue.splice(to, 0, item)
  w.update?.()
  return true
}
export function cancelOrder(w, a, i = 0) {
  if (a.dead) return
  if (a.site) {
    const sim = w.run
    charge(sim, a, a.site, -0.75)
    if (a.site.ore) a.site.ore.hidden = false
    kill(sim, a)
    a.hidden = true
    for (const worker of sim.units) {
      if (worker.job?.target === a) stop(worker, true)
      if (worker.orders?.length) worker.orders = worker.orders.filter((q) => q.target !== a)
    }
  } else if (a.queue?.[i]) {
    const [q] = a.queue.splice(i, 1)
    charge(w.run, a, q, q.type === 'revive' ? -w.run.mechanics.revival.ReviveRefundRate : -1)
  }
  w.update?.()
}

export function harvestKind(a, o) {
  if (!gatherer(a) || !o || o.dead || o.hidden) return
  if (mine(o) && o.gold > 0 && a.id !== 'ugho' && (o.player === 15 || o.player === a.player)) return 'gold'
  if (isTree(o) && a.id !== 'uaco') return 'wood'
}
const canReceive = (a, base, type) =>
  base?.player === a.player &&
  usable(base) &&
  (town(base) || base.row?.abilities?.includes(type === 'wood' ? 'Arlm' : 'Argl'))
const face = (a, o) => {
  a.angle = (Math.atan2(o.y - a.y, o.x - a.x) * 180) / Math.PI
}
const label = (sim, o, text, color = '#ffd675') =>
  fx(sim, { label: text, x: o.x, y: o.y, color, above: 105, duration: 1.25 })

function workOn(a, job) {
  stop(a)
  a.job = job
  a.check = 0
}
export function gather(a, target) {
  const type = harvestKind(a, target)
  if (!type || a.dead) return false
  workOn(a, { kind: 'gather', type, target, returning: !!a.cargo })
  return true
}
export function deliver(a, base) {
  if (!a.cargo || (base && !canReceive(a, base, a.cargo.type))) return false
  workOn(a, { kind: 'gather', returning: true, base })
  return true
}
export function assist(a, site) {
  if (!builder(a) || a.dead || a.player !== site.player || site.dead || !site.site) return false
  workOn(a, { kind: 'build', target: site })
  return true
}
export function deployBuilding(w, a, id, pos, plan) {
  if (pos.reason) return false
  const building = produce(w, w.run, id, a.player, pos)
  if (!building) return false
  building.site = {
    type: 'build',
    id,
    name: building.row.name,
    icon: building.row.icon,
    gold: 0,
    wood: 0,
    elapsed: 0,
    ore: pos.ore,
    ...plan,
  }
  building.hp = Math.max(1, building.max * 0.1)
  building.mode = 'birth'
  w.run.rebuild = true
  cue(w, building, 'place')
  return building
}
export function placeBuilding(w, a, id, point, append = false) {
  const sim = w.run
  const q = offer(w, a, 'build', id)
  if (!q || !a.row.build?.includes(id)) return false
  const assigned = constructionWorker(w, a, id, point)
  if (!assigned) {
    w.notify('没有可用的建造工人')
    return false
  }
  const { worker, busy } = assigned
  const pos = siteAt(sim, id, point, worker)
  if (q.reason || pos.reason) {
    if (a.player === 0) w.notify(q.reason || pos.reason)
    return false
  }
  const building = deployBuilding(w, a, id, pos, q)
  if (!building) return false
  charge(sim, a, q)
  if (pos.ore) {
    pos.ore.hidden = true
    building.gold = pos.ore.gold
  }
  if (append && busy) {
    ;(worker.orders ??= []).push({ command: 'build', target: building })
  } else assist(worker, building)
  return building
}
export function economicOrder(w, a, target, point, command) {
  if (command === 'build') return !!target?.site && !target.dead && assist(a, target)
  if (command !== 'smart' && command !== 'gather' && command !== 'rally') return false
  if (
    a.row?.train?.length &&
    point &&
    !a.site &&
    (!a.row.attacks.length ||
      command === 'rally' ||
      !target ||
      mine(target) ||
      isTree(target) ||
      target.player === a.player)
  ) {
    return setRally(a, point, target)
  }
  if (!target || target.dead) return false
  if (assist(a, target) || gather(a, target)) return true
  if (canReceive(a, target, a.cargo?.type) && deliver(a, target)) return true
  if (builder(a) && a.player === target.player && target.row?.building && target.hp < target.max) {
    workOn(a, { kind: 'repair', target })
    return true
  }
  return false
}
export function setRally(a, point, target) {
  if (!a?.row?.train?.length || (!point && !target)) return false
  const { x, y } = target || point
  a.rally = target === a ? null : { x, y, target }
  return true
}
export function nearResource(sim, a, kind, at = a, ignore) {
  const list = kind === 'wood' ? sim.trees : sim.units
  const valid = list.filter(
    (o) => harvestKind(a, o) === kind && !ignore?.has(o) && distance(o, at) < (kind === 'wood' ? 1800 : 3200)
  )
  return nearest(valid, at)
}
export function assignNearest(w, units, type) {
  let count = 0
  for (const a of units) {
    if (!gatherer(a) || a.dead) continue
    const target = nearResource(w.run, a, type)
    if (target && gather(a, target)) count++
  }
  if (!count) w.notify(type === 'gold' ? '附近没有可采的金矿' : '附近没有可采的树木')
  w.update?.()
}
function bounds(sim, o) {
  if (o.row?.building) {
    const path = sim.movement?.footprints?.[o.motion.path]
    if (!path) return halfSize(sim, o.id)
    if (o.outline?.id === o.id) return o.outline
    let x = 0,
      y = 0
    for (let i = 0; i < path.cells.length; i++)
      if (path.cells[i] & 2) {
        x = Math.max(x, 16 + 32 * Math.abs((i % path.width) + 0.5 - path.width / 2))
        y = Math.max(y, 16 + 32 * Math.abs(Math.floor(i / path.width) + 0.5 - path.height / 2))
      }
    return (o.outline = { id: o.id, x: x || 64, y: y || 64 })
  }
  return { x: 64, y: 64 }
}
function nextTree(sim, a) {
  const j = a.job
  const origin = j.grove || j.target || a
  const busy = new Set(
    sim.units.filter((b) => b !== a && !b.dead && b.job?.type === 'wood').map((b) => b.job.target)
  )
  const nearby = sim.trees.filter(
    (o) => !o.dead && !o.hidden && !j.ignore?.has(o) && (distance(o, origin) < 1800 || distance(o, a) < 1800)
  )
  nearby.sort((x, y) => distance(origin, x) - distance(origin, y))
  // Search the forest edge from the worker's side, even when the closest
  // trees by straight-line distance are inside a grove or across water.
  const free = nearby.filter((o) => !busy.has(o) && distance(origin, o) < 640)
  const trip = reachableRoute(sim, a, free, 108 + a.radius) || reachableRoute(sim, a, nearby, 108 + a.radius)
  if (!trip) return false
  j.target = j.walkingTo = trip.target
  j.retry = sim.time + 0.45
  j.failed = 0
  j.elapsed = 0
  j.progress = null
  a.path = trip.path
  a.walkTo = trip.path.at(-1) || null
  a.wait = 0
  return true
}
// Route towards the nearest point of the target footprint instead of its
// blocked center. This also distributes workers along the edge of a mine.
export function approach(sim, a, o, dt, speed) {
  const half = bounds(sim, o)
  const edge = {
    x: o.x + Math.max(-half.x, Math.min(half.x, a.x - o.x)),
    y: o.y + Math.max(-half.y, Math.min(half.y, a.y - o.y)),
  }
  const j = a.job
  if (distance(a, edge) <= a.radius + 44) {
    a.path = []
    a.walkTo = null
    face(a, o)
    j.walkingTo = null
    j.failed = 0
    j.progress = null
    if (j.type === 'wood' && !j.returning) {
      j.ignore = null
      j.grove = o
    }
    return true
  }
  // A path can stay nonempty while several workers are blocking the same
  // approach. Replan if there has been no movement for two seconds.
  if (j.type === 'wood' && !a.mods.root) {
    if (!j.progress || j.walkingTo !== o || distance(j.progress, a) > 48)
      j.progress = { x: a.x, y: a.y, since: sim.time }
    else if (sim.time - j.progress.since >= 2) {
      j.progress = null
      j.retry = 0
      a.path = []
      if (!j.returning) {
        ;(j.ignore ??= new Set()).add(o)
        if (nextTree(sim, a)) return false
        j.ignore = null
      }
    }
  }
  if (j.walkingTo !== o || !a.path.length) {
    if (j.walkingTo === o && sim.time < j.retry) return false
    j.walkingTo = o
    const dir = Math.atan2(a.y - o.y, a.x - o.x)
    const dest = landing(
      sim,
      a,
      { x: edge.x + Math.cos(dir) * (a.radius + 16), y: edge.y + Math.sin(dir) * (a.radius + 16) },
      sim.movers.filter((b) => !b.dead && !b.inside && b !== a && !b.path.length),
      5
    )
    route(sim, a, dest || edge, 0)
    j.retry = sim.time + 0.45
    if (!a.path.length || distance(a, a.path.at(-1)) < 1) j.failed = (j.failed || 0) + 1
    else j.failed = 0
    if (j.failed >= 2) {
      if (j.returning && a.cargo) {
        // A crowded drop-off can clear. Keep the cargo and retry.
        j.retry = sim.time + 1
        j.failed = 0
        return false
      }
      if (j.type === 'wood' && !j.returning) {
        ;(j.ignore ??= new Set()).add(o)
        if (nextTree(sim, a)) return false
        j.ignore = null
        if (nextTree(sim, a)) {
          j.retry = sim.time + 1
          return false
        }
      }
      stop(a, true)
      return false
    }
  }
  if (a.path.length && !a.mods.root) advance(sim, a, dt, speed)
  return false
}
export function deposit(w, a) {
  const sim = w.run,
    j = a.job,
    { type, amount } = a.cargo
  bank(sim, a.player)[type] += amount
  label(sim, a, '+' + amount, type === 'gold' ? '#ffdd63' : '#9bfa91')
  sound(w, a, type === 'gold' ? 'receivegold' : 'receivelumber')
  a.cargo = null
  j.returning = false
  j.base = null
  j.elapsed = 0
  if (!j.type || j.finishTrip || a.orders?.length) stop(a, true)
}
function resourceStep(w, a, dt, speed) {
  const sim = w.run,
    j = a.job
  if (j.returning && a.cargo) {
    if (!canReceive(a, j.base, a.cargo.type))
      j.base = nearest(
        sim.units.filter((o) => canReceive(a, o, a.cargo.type)),
        a
      )
    if (!j.base) {
      stop(a, true)
      return
    }
    if (approach(sim, a, j.base, dt, speed)) deposit(w, a)
    return
  }
  const type = j.type
  if (!harvestKind(a, j.target)) {
    if (a.cargo) {
      j.returning = true
      return
    }
    if (type === 'wood') {
      // The last blow may just have opened a new approach through the trees.
      if (sim.rebuild) return
      j.ignore = null
      if (nextTree(sim, a)) return
      stop(a, true)
      return
    }
    j.target = nearResource(sim, a, type, a, j.ignore)
    if (!j.target) {
      stop(a, true)
      return
    }
  }
  const o = j.target
  if (!approach(sim, a, o, dt, speed)) return
  const direct = a.id === 'ewsp' || a.id === 'uaco'
  a.mode = type === 'wood' && !direct ? 'attack' : 'work'
  j.elapsed = (j.elapsed || 0) + dt
  if (type === 'gold') {
    o.workingUntil = sim.time + 0.3
    if (!direct) {
      if (!o.miner || o.miner.dead || o.miner.job?.target !== o || o.miner.job.returning || !o.miner.inside)
        o.miner = a
      if (o.miner !== a) {
        a.mode = 'stand'
        j.elapsed = 0
        return
      }
      a.inside = true
    }
    if (j.elapsed < (direct ? 5 : 1)) return
    a.inside = false
    a.cargo = { type, amount: Math.min(o.gold, 10) }
    o.gold -= a.cargo.amount
    if (!o.gold) {
      kill(sim, o)
      sound(w, a, 'goldminedeath')
    }
  } else {
    if (j.elapsed < (direct ? 8 : 1)) return
    const amount = direct ? 5 : a.id === 'ugho' ? 2 : 1
    if (!direct) {
      sound(w, a, 'axemediumchopwood')
      o.hp = Math.max(0, o.hp - amount)
      o.hit = sim.time + 0.12
      if (!o.hp) kill(sim, o)
    }
    a.cargo = { type, amount: (a.cargo?.amount || 0) + amount }
    j.elapsed = 0
    if (!direct && !o.dead && a.cargo.amount < (a.id === 'ugho' ? 20 : 10) + (a.woodBonus || 0)) return
  }
  j.elapsed = 0
  if (direct) deposit(w, a)
  else j.returning = true
}
export function workerStep(w, a, dt, speed) {
  const sim = w.run,
    j = a.job
  if (j.kind === 'gather') {
    resourceStep(w, a, dt, speed)
    return
  }
  const o = j.target
  if (!o || o.dead || (j.kind === 'build' && !o.site)) {
    stop(a, true)
    return
  }
  if (!approach(sim, a, o, dt, speed)) return
  a.mode = 'work'
  if (j.kind === 'repair') {
    const amount = Math.min(o.max - o.hp, (o.max * dt) / Math.max(5, o.stats.bldtm || 30))
    const b = bank(sim, a.player),
      gold = (amount / o.max) * o.stats.goldcost * 0.35,
      wood = (amount / o.max) * o.stats.lumbercost * 0.35
    if (gold > b.gold || wood > b.wood) {
      stop(a, true)
      return
    }
    b.gold -= gold
    b.wood -= wood
    o.hp += amount
    if (o.hp >= o.max) stop(a, true)
    return
  }
  const site = o.site
  if (!site.started) {
    site.started = true
    sim.rebuild = true
    cue(w, o, 'constructing')
    if (a.id === 'uaco') {
      site.independent = true
      stop(a, true)
      return
    }
    if (a.id === 'ewsp' && o.motion.tags?.includes('ancient')) {
      site.independent = true
      kill(sim, a)
      a.hidden = true
      return
    }
  }
  if (a.id === 'opeo') a.inside = true
  site.builders = (site.builders || 0) + 1
}
function finishBuilding(w, a) {
  const sim = w.run
  a.site = null
  a.mode = 'stand'
  a.swing++
  for (const u of sim.units) if (u.job?.target === a && u.job.kind === 'build') stop(u, true)
  cue(w, a, 'done')
  label(sim, a, a.row.name + ' 完工')
}
function productionStep(w, a, dt) {
  const sim = w.run
  if (a.site) {
    const q = a.site
    const rate = q.independent ? 1 : q.builders ? 1 + (q.builders - 1) * 0.6 : 0
    q.rate = rate
    q.crew = q.builders || 0
    q.builders = 0
    q.active = rate > 0
    q.elapsed += dt * rate
    a.hp = Math.min(a.max, a.hp + (dt * rate * 0.9 * a.max) / q.seconds)
    if (q.elapsed >= q.seconds) finishBuilding(w, a)
    return
  }
  const q = a.queue?.[0]
  if (!q) return
  if (q.type === 'upgrade' && !q.elapsed) cue(w, a, 'constructing')
  q.elapsed = Math.min(q.seconds, q.elapsed + dt)
  if (q.elapsed < q.seconds) return
  const b = bank(sim, a.player)
  if (q.type === 'train' || q.type === 'revive') {
    const r = a.rally,
      theta = r ? Math.atan2(r.y - a.y, r.x - a.x) : -Math.PI / 2
    const half = halfSize(sim, a.id)
    const to = { x: a.x + (half.x + 88) * Math.cos(theta), y: a.y + (half.y + 88) * Math.sin(theta) }
    const hero =
      q.type === 'revive' &&
      heroesOf(sim, a.player).find((h) => h.key === q.heroKey && h.dead && h.id === q.id)
    if (q.type === 'revive' && !hero) {
      cancelOrder(w, a)
      return
    }
    const unit = hero ? reviveHero(sim, hero, to, a.row.race) : produce(w, sim, q.id, a.player, to)
    if (!unit) {
      q.blocked = true
      return
    }
    if (q.hero) b.heroTrained = true
    if (r && !gather(unit, r.target) && !follow(unit, r.target) && unit.speed) {
      const dest = landing(
        sim,
        unit,
        r,
        sim.movers.filter((o) => !o.dead && !o.inside && !o.path.length)
      )
      if (dest) route(sim, unit, dest)
    }
    sound(w, a, unit.row.voice + 'ready')
    label(sim, unit, hero ? unit.row.name + ' 已复活' : '+' + unit.row.name)
  } else if (q.type === 'upgrade') {
    const old = a.source,
      runtime = a.runtime,
      rally = a.rally
    const next = spawn(
      placement('units', q.id, a.key, a.number, a, { player: a.player, angle: a.angle, alt: a.alt }),
      w
    )
    const lost = a.max - a.hp
    Object.assign(a, next, { source: old, runtime, rally, queue: a.queue })
    for (const [key, rank] of Object.entries(b.tech))
      for (let i = 0; i < rank; i++) applyTech(a, sim.mechanics.tech[key], i)
    a.hp = Math.max(1, a.max - lost)
    sim.rebuild = true
    cue(w, a, 'upgrade')
    label(sim, a, q.name + ' 升级完成')
  } else {
    b.tech[q.id] = q.rank + 1
    for (const o of sim.units)
      if (o.player === a.player && (!o.dead || permanentHero(o))) {
        applyTech(o, sim.mechanics.tech[q.id], q.rank)
        if (o.dead) o.hp = 0
      }
    cue(w, a, 'research')
    label(sim, a, q.name + ' 研究完成')
  }
  a.queue.shift()
}
export function economyStep(w, dt) {
  const sim = w.run
  for (const a of sim.units) {
    if (a.dead) continue
    const r = a.rally
    if (r?.target) {
      if (r.target.dead || r.target.hidden) r.target = null
      else {
        r.x = r.target.x
        r.y = r.target.y
      }
    }
    if (a.site || a.queue?.length) productionStep(w, a, dt)
  }
}
