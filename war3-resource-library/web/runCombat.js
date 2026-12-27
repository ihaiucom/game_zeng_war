import { advance, distance, landing, route } from './navigation.js'

export function weapon(a, b) {
  if (b.site && !b.site.started) return
  const air = b.flying && !b.mods.grounded
  return a.row?.attacks?.find(
    (v) =>
      v.enabled !== false &&
      (!v.targets || v.targets.split(',').includes(air ? 'air' : b.row?.building ? 'structure' : 'ground'))
  )
}
export function actionRange(a, b) {
  if (b.group === 'items') return 96
  return (
    Math.max(82, weapon(a, b)?.range || 80) +
    (b.row?.building ? Math.max(b.radius, b.edgeRadius || 0) : b.group === 'destructibles' ? 64 : 0)
  )
}

function available(b) {
  return !b.dead && !b.inside && !b.hidden && !b.mods.invisible && !b.mods.immune
}

function canEngage(sim, a, b) {
  return (
    a.player !== b.player &&
    b.player !== 15 &&
    available(b) &&
    !(a.blockedEnemy === b && sim.time < a.tryAgain) &&
    weapon(a, b) &&
    ((a.speed && !a.hold && !a.mods.root) || distance(a, b) <= actionRange(a, b))
  )
}

function freeToFight(a) {
  return (
    !a.dead &&
    !a.inside &&
    !a.hidden &&
    !a.site &&
    !a.job &&
    !a.following &&
    !a.guard?.returning &&
    (!a.path.length || a.march || a.patrol) &&
    a.player !== 15 &&
    a.row?.attacks?.length &&
    !a.mods.ethereal
  )
}

// Damage has one origin. Responders never forward the call to the next camp.
// Defer taking the order to the unit's turn, so stuns and casts still apply.
export function callForHelp(sim, victim, attacker) {
  if (
    !sim.autoAttack ||
    victim.player === 15 ||
    victim.player === attacker.player ||
    attacker.player === 15 ||
    !available(attacker)
  )
    return
  if (victim.guard) victim.guard.chasingSince = null
  const radius = sim.mechanics?.[victim.player === 12 ? 'CreepCallForHelp' : 'CallForHelp'] ?? 600
  for (const a of sim.units) {
    if (
      a.player !== victim.player ||
      a.target ||
      !freeToFight(a) ||
      a.manualUntil > sim.time ||
      (a.cast && !a.cast.automatic)
    )
      continue
    const direct = a === victim
    if (!direct && (distance(a, victim) > radius || (a.alert?.direct && a.alert.until > sim.time))) continue
    if (canEngage(sim, a, attacker)) a.alert = { enemy: attacker, direct, until: sim.time + 5 }
  }
}

function globalSearch(sim, a) {
  return sim.pursue && !a.hold && !a.march && !a.patrol && a.player < 12
}

function acquire(sim, a) {
  const alert = a.alert
  a.alert = null
  if (!(sim.autoAttack || a.march || a.patrol) || !freeToFight(a)) return
  if (alert && sim.autoAttack && alert.until > sim.time && canEngage(sim, a, alert.enemy))
    a.target = alert.enemy
  else {
    if (sim.time <= a.check) return
    a.check = sim.time + 0.45
    let nearest = globalSearch(sim, a)
      ? Infinity
      : a.acquire === -2
        ? 200
        : a.acquire > 0
          ? a.acquire
          : Math.max(500, a.row.attacks[0].range)
    for (const b of sim.units) {
      const d = distance(a, b)
      if (d < nearest && canEngage(sim, a, b)) {
        nearest = d
        a.target = b
      }
    }
  }
  if (!a.target) return
  a.autoTarget = true
  a.path = []
  a.walkTo = null
  a.repath = 0
  a.squad = null
}

export function dropTarget(a) {
  a.target = null
  a.autoTarget = false
  a.fire = null
  a.closing = false
  a.recoverUntil = 0
  a.path = []
  a.walkTo = null
}

export function disengage(sim, a, blocked = false) {
  if (blocked) {
    a.blockedEnemy = a.target
    a.tryAgain = sim.time + 4
  }
  dropTarget(a)
  a.alert = null
  const home = a.guard
  a.guard = null
  if (a.march || a.patrol) {
    route(sim, a, a.march || a.patrol[1])
  } else if (home && distance(a, home) > 1) {
    const dest = landing(
      sim,
      a,
      home,
      sim.movers.filter((b) => !b.dead && !b.inside)
    )
    if (dest) route(sim, a, dest)
    if (a.path.length) {
      a.guard = home
      home.returning = true
    }
  }
}

function beyondGuard(sim, a, step) {
  if (!a.autoTarget || !a.speed || a.hold || globalSearch(sim, a)) return false
  // Keep one anchor for the whole engagement, including across snapshots.
  const home = (a.guard ??= { x: a.x, y: a.y })
  const d = distance(a, home)
  const chasing = distance(a, a.target) > actionRange(a, a.target)
  if (d + (chasing || a.closing ? step : 0) >= (sim.mechanics?.MaxGuardDistance ?? 1000)) return true
  if (d <= (sim.mechanics?.GuardDistance ?? 600) || !chasing) {
    home.chasingSince = null
    return false
  }
  home.chasingSince ??= sim.time
  return sim.time - home.chasingSince >= (sim.mechanics?.GuardReturnTime ?? 5)
}

export function combatStep(sim, a, dt, speed) {
  if (
    a.target &&
    (!available(a.target) ||
      a.mods.ethereal ||
      (!a.fire && (a.hold || a.mods.root) && distance(a, a.target) > actionRange(a, a.target)))
  ) {
    disengage(sim, a)
  }
  if (!a.target && !a.guard?.returning) acquire(sim, a)
  if (a.target && beyondGuard(sim, a, dt * speed)) disengage(sim, a, true)
  if (!a.guard?.returning) return false
  if (!a.mods.root) advance(sim, a, dt, speed)
  else a.mode = 'stand'
  if (!a.path.length) {
    a.guard = null
    a.check = sim.time + 0.45
  }
  return true
}
