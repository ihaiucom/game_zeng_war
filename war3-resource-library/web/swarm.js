import { reactTarget } from './reactions.js'

// Precompute trips so scrubbing and restarting show the same swarm. Each
// insect stays assigned to a victim, even while returning to the caster.
export function swarmPlan(level, release, insect) {
  const { dataa: count, datab: interval, datac: limit, datad: drain, datae: capacity } = level.data
  const weapon = insect.attacks[0]
  const victimCount = Math.ceil(count / limit)
  const home = [-178, 0, 86]
  const victims = Array.from({ length: victimCount }, (_, i) => ({
    origin: [i % 2 ? 202 : 106, (i - (victimCount - 1) / 2) * 177, 0],
    hits: [],
  }))
  const end = release + level.dur
  // Feeding time is illustrative. Armor, actual damage and hit points are
  // not simulated, so use the mean base damage to estimate a full trip.
  const bites = Math.ceil(capacity / (drain * (weapon.min + weapon.max) * 0.5))
  const insects = Array.from({ length: count }, (_, i) => {
    const start = release + i * interval
    const victim = i % victimCount
    const { origin, hits } = victims[victim]
    const phase = i * 2.399963
    const travel =
      Math.hypot(origin[0] - home[0], origin[1] - home[1]) / insect.stats.spd + 0.12 + 0.09 * Math.cos(phase)
    const feed = bites * weapon.cooldown
    const period = 2 * travel + feed
    const strikes = []
    for (let at = start + travel; at < end; at += period)
      for (let j = 0; j < bites; j++) {
        const hit = at + (j + 0.28) * weapon.cooldown
        if (hit < end) strikes.push(hit)
      }
    hits.push(...strikes)
    return { start, victim, phase, travel, feed, period, strikes }
  })
  for (const v of victims) v.hits.sort((a, b) => a - b)
  return {
    home,
    victims,
    insects,
    weapon,
    limit,
    end,
    height: insect.stats.moveheight,
    duration: end + 1.4,
    note: count + ' 只 · 每 ' + interval + ' 秒释放一只 · 每个目标最多 ' + limit + ' 只',
  }
}

export function swarmPosition(plan, bug, t) {
  const { home, victims, height, weapon, end } = plan
  const { phase, travel, feed, period, start, victim } = bug
  const { origin } = victims[victim]
  const elapsed = Math.min(t, end) - start
  const clock = elapsed % period
  const returning = clock > travel + feed
  const r = returning ? (period - clock) / travel : Math.min(1, clock / travel)
  const envelope = Math.sin(Math.PI * r)
  const heading = phase + elapsed * 4.1
  const bite = (clock - travel) / weapon.cooldown - 0.28
  const spread = (1 - Math.cos(2 * Math.PI * bite)) / 2
  const radius = (18 + spread * 55) * r
  const recall = Math.max(0, 1 - Math.max(0, t - end) / travel)
  const side = (returning ? -1 : 1) * Math.sin(phase + 1.4) * 88
  const x = (origin[0] - home[0]) * r + Math.cos(heading) * radius
  const y = (origin[1] - home[1]) * r + Math.sin(heading) * radius + side * envelope
  const z = (55 + spread * 57 - home[2]) * r + (height - home[2] + 30 * Math.sin(heading)) * envelope
  return [home[0] + x * recall, home[1] + y * recall, home[2] + z * recall]
}

export async function buildSwarm(spec, { actor, pose, fetchModel, stand, cast, bursts }) {
  const { swarm, source, summon, targetUnit, release } = spec
  const [hero, model, victim, missile] = await Promise.all(
    [source.model, summon.model, targetUnit.model, swarm.weapon.model].map(fetchModel)
  )
  const caster = actor(hero, swarm.home[0], 0, source.stats.moveheight)
  const enemies = swarm.victims.map(({ origin, hits }) => ({
    unit: actor(victim, ...origin, true),
    origin,
    reaction: { kind: 'hit', hits, hit: hits[0] },
  }))
  const bugs = swarm.insects.map((bug) => ({
    bug,
    unit: actor(model, ...swarm.home),
    effect: actor(missile, ...swarm.home),
  }))
  const walk = [/^walk/i]
  const injury = await bursts(enemies.map((e) => e.unit))
  return (t) => {
    injury?.(t)
    if (t < release + 0.75) pose(caster, t, cast, false)
    else pose(caster, t - release - 0.75, stand)
    for (const { unit, origin, reaction } of enemies) reactTarget(unit, origin, reaction, t, 0, pose, stand)
    for (const { bug, unit, effect } of bugs) {
      if (t < bug.start || t >= swarm.end + bug.travel) {
        pose(unit, -1)
        pose(effect, -1)
        continue
      }
      const pos = swarmPosition(swarm, bug, t)
      const next = swarmPosition(swarm, bug, t + 0.012)
      const yaw = Math.atan2(next[1] - pos[1], next[0] - pos[0]) / 2
      unit.obj.setLocation(pos)
      unit.obj.setRotation([0, 0, Math.sin(yaw), Math.cos(yaw)])
      pose(unit, t - bug.start, walk)
      const hit = bug.strikes.findLast((v) => v <= t + 0.1)
      const age = t - hit
      if (!(age < 0.55)) pose(effect, -1)
      else {
        const [x, y] = enemies[bug.victim].origin
        effect.obj.setLocation(age < 0 ? pos : [x, y, targetUnit.impactZ])
        if (age < 0) pose(effect, age + 0.1, [/^birth/i], false)
        else pose(effect, age, [/^death/i], false)
      }
    }
  }
}
