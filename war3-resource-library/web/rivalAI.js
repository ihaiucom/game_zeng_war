import {
  factions,
  town,
  supply,
  offer,
  options,
  queueOrder,
  gather,
  assist,
  nearResource,
  siteAt,
  placeBuilding,
} from './economy.js'
import { permanentHero } from './heroes.js'
import { distance, reachableRoute } from './navigation.js'
import { weapon } from './runCombat.js'

const strategies = {
  human: { altar: 'halt', forge: 'hbla', support: 'hrif' },
  orc: { altar: 'oalt', forge: 'ofor', support: 'ohun' },
  nightelf: { altar: 'eate', forge: 'edob', support: 'esen' },
  undead: { altar: 'uaod', forge: 'ugrv', support: 'ucry' },
}
const idle = (a) =>
  !a.job &&
  !a.path.length &&
  !a.target &&
  !a.cast &&
  !a.following &&
  !a.orders?.length &&
  !a.hold &&
  !a.mods.hex &&
  !a.mods.stun &&
  !a.inside &&
  !a.hidden
const free = (a) => a && !a.site && !a.queue?.length

// Use the same footprints, costs and construction orders as the player.
function build(w, hall, worker, id) {
  const sim = w.run
  const q = offer(w, worker, 'build', id)
  if (!q || q.reason) return
  const ore = nearResource(sim, worker, 'gold', hall)
  const dir = ore ? Math.atan2(hall.y - ore.y, hall.x - ore.x) : -Math.PI / 2
  for (const r of [576, 800, 1024, 1280])
    for (let i = 0; i < 16; i++) {
      const angle = dir + (i * Math.PI) / 8
      const xy = { x: hall.x + r * Math.cos(angle), y: hall.y + r * Math.sin(angle) }
      if ((ore && distance(xy, ore) < 520) || siteAt(sim, id, xy, worker).reason) continue
      if (placeBuilding(w, worker, id, xy)) return
    }
}

function develop(w, p, base, own, hall) {
  const sim = w.run,
    f = factions[base.race],
    strategy = strategies[base.race]
  const find = (id) => own.find((o) => o.id === id)
  const workers = own.filter((a) => a.id === f.worker)
  const barracks = find(f.barracks),
    altar = find(strategy.altar),
    forge = find(strategy.forge)
  const troops = own.filter((a) => a.id === f.soldier || a.id === strategy.support)
  // Keep a small number of ghouls on lumber. The rest can join the army.
  const cutters = troops.filter((a) => a.id === 'ugho' && a.job?.type === 'wood')
  for (const ghoul of cutters.slice(2)) ghoul.job.finishTrip = true
  const { used, reserved, limit } = supply(sim, p)
  const wantFarm = limit < 100 && limit - used - reserved <= 5 && !own.some((o) => o.site && o.id === f.farm)
  const builder =
    workers.find(idle) ||
    workers.find((a) => a.job?.kind === 'gather' && !a.inside && !a.cargo && !a.mods.stun && !a.mods.hex)
  const unfinished = own.find(
    (o) => o.site && !o.site.independent && !workers.some((a) => a.job?.target === o)
  )
  if (builder && unfinished) assist(builder, unfinished)
  else if (builder) {
    if (!barracks) build(w, hall, builder, f.barracks)
    else if (wantFarm) build(w, hall, builder, f.farm)
    else if (!altar) build(w, hall, builder, strategy.altar)
    else if (!forge && troops.length >= 2) build(w, hall, builder, strategy.forge)
  }
  let miners = workers.filter((a) => a.job?.type === 'gold').length
  for (const a of workers.filter(idle)) {
    const ore = miners < (base.race === 'undead' ? 5 : 4) && nearResource(sim, a, 'gold', hall)
    if (ore && gather(a, ore)) miners++
    else gather(a, nearResource(sim, a, 'wood', hall))
  }
  let cutting = cutters.length
  for (const a of troops) {
    if (cutting >= 2 || a.id !== 'ugho' || !idle(a)) continue
    if (gather(a, nearResource(sim, a, 'wood', hall))) cutting++
  }

  if (free(altar)) {
    const choices = options(w, altar)
    const q = choices.find((q) => q.type === 'revive') || choices.find((q) => q.type === 'train' && !q.reason)
    if (q && !q.reason && (q.type === 'revive' || q.hero || troops.length >= 4))
      queueOrder(w, altar, q.type, q.id, q.heroKey)
  }
  const upgrade = hall.row.building?.upgrades[0]
  if (free(hall)) {
    if (
      workers.length + own.filter((a) => a.militia?.normal === f.worker).length <
      (base.race === 'undead' ? 5 : 9)
    )
      queueOrder(w, hall, 'train', f.worker)
    else if (upgrade && troops.length >= 2 && altar) queueOrder(w, hall, 'upgrade', upgrade)
  }
  // Reserve the next tier's cost once there is a field army.
  const saving = upgrade && free(hall) && altar && troops.length >= 5 && offer(w, hall, 'upgrade', upgrade)
  if (saving && (base.gold < saving.gold || base.wood < saving.wood)) return
  if (free(barracks) && troops.length < 12) {
    const ranged = troops.filter((a) => a.id === strategy.support).length
    if (!forge || ranged * 3 >= troops.length || !queueOrder(w, barracks, 'train', strategy.support))
      queueOrder(w, barracks, 'train', f.soldier)
  }
  if (free(forge) && troops.length >= 4) {
    const q = options(w, forge)
      .filter((q) => q.type === 'research' && !q.reason)
      .sort((a, b) => a.rank - b.rank)[0]
    if (q) queueOrder(w, forge, q.type, q.id)
  }
}

function campaign(w, p, base, own, hall, issue) {
  const sim = w.run
  const army = own.filter(
    (a) =>
      a.speed &&
      !a.job &&
      !a.temporary &&
      !a.militia &&
      a.id !== factions[base.race].worker &&
      a.row?.attacks?.length
  )
  if (!army.length) {
    base.plan = null
    return
  }
  const ready = army.filter(idle)
  if (!ready.length) return
  const enemies = sim.units.filter(
    (a) =>
      !a.dead &&
      !a.hidden &&
      !a.inside &&
      !a.mods.immune &&
      !a.mods.invisible &&
      a.player !== p &&
      a.player <= 12 &&
      army.some((u) => weapon(u, a))
  )
  const nearest = (list, pos) => list.sort((a, b) => distance(a, pos) - distance(b, pos))[0]
  const nearby = enemies.filter((a) => a.player < 12 && distance(hall, a) < 1400 && !a.row?.building)
  const threat = nearest(nearby, hall)
  if (threat) {
    issue(w, ready, threat, null, 'attack')
    return
  }
  const creeps = enemies.filter((a) => a.player === 12 && !a.row?.building)
  let plan = base.plan
  if (plan?.kind === 'hunt' && (!creeps.some((a) => distance(a, plan) < 800) || sim.time - plan.since > 90)) {
    base.hunted = true
    plan = base.plan = null
  }
  if (plan?.kind === 'assault' && !enemies.some((a) => a.key === plan.key)) plan = base.plan = null
  if (!plan) {
    const hero = army.some(permanentHero)
    if (army.length < (hero ? 3 : 6)) return
    if (sim.time < base.nextScout) return
    const scout = ready.reduce((a, b) => (a.radius >= b.radius ? a : b))
    const camp = !base.hunted && reachableRoute(sim, scout, creeps, 144)
    if (!camp && army.length < 5) return
    const opponents = enemies.filter((a) => a.player < 12 && a.row?.building)
    const trip =
      camp ||
      reachableRoute(sim, scout, opponents.filter(town), 304) ||
      reachableRoute(sim, scout, opponents, 256)
    if (!trip) {
      base.nextScout = sim.time + 30
      return
    }
    const { target, path } = trip
    plan = base.plan = {
      kind: camp ? 'hunt' : 'assault',
      key: target.key,
      x: target.x,
      y: target.y,
      since: sim.time,
      path,
    }
  }
  // Use shared intermediate waypoints for long marches around water.
  // Reinforcements can join at their nearest leg without reissuing orders
  // to units that are already walking, fighting, or casting.
  const target =
    plan.kind === 'hunt'
      ? nearest(
          creeps.filter((a) => distance(a, plan) < 800),
          plan
        )
      : enemies.find((a) => a.key === plan.key)
  if (!target) return
  const groups = new Map()
  for (const a of ready) {
    if (distance(a, target) <= 750) continue
    let next = target
    if (plan.path?.length && distance(a, target) > 1800) {
      const path = plan.path
      let i = 0
      for (let j = 1; j < path.length; j++) if (distance(a, path[j]) < distance(a, path[i])) i = j
      while (i + 1 < path.length && distance(a, path[i]) < 1650) i++
      next = path[i]
    }
    if (!groups.has(next)) groups.set(next, [])
    groups.get(next).push(a)
  }
  for (const [next, team] of groups) issue(w, team, { x: next.x, y: next.y }, null, 'attack')
  const close = ready.filter((a) => distance(a, target) <= 750)
  if (close.length) issue(w, close, target, target, 'attack')
}

export function rivalStep(w, issue) {
  const sim = w.run
  if (!sim.rivals || sim.time < (sim.nextDevelopment || 0)) return
  sim.nextDevelopment = sim.time + 3
  for (const [player, base] of Object.entries(sim.banks)) {
    const p = +player
    if (!(p > 0 && p < 12 && base.start && factions[base.race])) continue
    const own = sim.units.filter((o) => !o.dead && o.player === p)
    const hall = own.find(town)
    if (!hall) continue
    develop(w, p, base, own, hall)
    campaign(w, p, base, own, hall, issue)
  }
}
