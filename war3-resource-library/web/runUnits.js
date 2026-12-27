import { statsAt } from '../shared/catalog.js'
import { placement } from '../shared/placements.js'
import { clamp } from '../shared/terrain.js'
import { landing, mobile } from './navigation.js'

export const combatant = (o) => o?.group === 'units' && o.id !== 'sloc'
export function spawn(o, w) {
  const row = w.row(o)
  const stats = row?.stats ? statsAt(row, Math.max(o.level, 1), w.db.mechanics) : {}
  const max = Math.max(1, Math.round(stats.hp || row?.hp || 100)),
    hp = Math.round(max * (o.life < 0 || o.life === 255 ? 1 : o.life / 100))
  const mana = Math.max(0, Math.round(stats.manan || 0)),
    motion = w.movement?.units[o.id] || {}
  const kind = motion.kind || (stats.moveheight > 30 ? 'fly' : 'foot')
  const skills = []
  for (const id of new Set([
    ...(row?.learn || []),
    ...(row?.abilities || []),
    ...o.skills.map((s) => s.id),
  ])) {
    const skill = w.db.skill?.get(id)
    if (!skill?.levels?.length) continue
    const saved = o.skills.find((s) => s.id === id),
      learn = !!row?.learn?.includes(id)
    const rank = clamp(saved?.level ?? (learn ? 0 : 1), 0, skill.levels.length)
    skills.push({
      id,
      skill,
      code: skill.code || id,
      learn,
      rank,
      level: skill.levels[Math.max(0, rank - 1)],
      auto: true,
      ready: 0,
    })
  }
  return {
    ...o,
    inventory: structuredClone(o.inventory),
    source: o,
    row,
    stats,
    max,
    hp,
    skills,
    motion,
    points: Math.max(0, o.level - skills.reduce((n, s) => n + (s.learn ? s.rank : 0), 0)),
    radius: Math.max(8, Math.round((motion.radius || (row?.building ? 100 : 24)) * o.scale[0])),
    mask: { fly: 4, float: 64, hover: 128, amph: 128 }[kind] || 2,
    flying: kind === 'fly',
    speed: row?.building ? 0 : Math.max(0, stats.spd || 0),
    mana: o.mana < 0 ? mana : Math.min(o.mana, mana),
    maximumMana: mana,
    mode: hp ? 'stand' : 'death',
    target: null,
    path: [],
    cooldown: 0,
    check: 0,
    fire: null,
    swing: 0,
    dead: !hp,
    effects: [],
    mods: innate(skills),
    cast: null,
    hold: false,
    task: 0,
  }
}
function innate(skills) {
  const mods = {}
  for (const s of skills)
    if (s.rank) {
      if (s.code === 'Amim') mods.magicImmune = true
      if (s.code === 'Avul') mods.immune = true
      if (s.code === 'AUts') {
        mods.thorns = s.level.data.dataa
        mods.armor = s.level.data.datac
      }
    }
  return mods
}
export function stop(a) {
  a.path = []
  a.target = null
  a.fire = null
  a.walkTo = null
  a.cast = null
  a.task++
  a.pace = null
  a.facing = null
  a.hold = false
  a.patrol = null
  a.march = null
  a.autoTarget = false
  a.squad = null
  a.mode = a.dead ? 'death' : 'stand'
}
export function status(sim, a, slot, duration, mods = {}, options = {}) {
  if (a.dead) return
  const id = options.id || slot.id
  a.effects = a.effects.filter((s) => s.id !== id)
  a.effects.push({
    id,
    name: slot.skill.name,
    until: sim.time + duration,
    mods,
    next: sim.time + (options.period || 1),
    ...options,
  })
  refresh(a)
}
export function refresh(a) {
  const mods = innate(a.skills)
  for (const e of a.effects)
    for (const [k, v] of Object.entries(e.mods)) {
      if (typeof v === 'number') mods[k] = (mods[k] || 0) + v
      else mods[k] = v
    }
  a.mods = mods
  if (mods.stun || mods.hex) {
    if (a.cast || a.target || a.path.length) stop(a)
    a.mode = 'stand'
  }
}
export function fx(sim, props) {
  if (sim.effects.length > 480) sim.effects.shift()
  sim.effects.push({ key: 'fx-' + ++sim.serial, start: sim.time, duration: 0.8, ...props })
}
export function hurt(sim, b, amount, type = 'spells') {
  if (!b || b.dead || b.mods.immune || amount <= 0 || !Number.isFinite(amount)) return
  if ((type === 'spells' && b.mods.magicImmune) || (type !== 'spells' && b.mods.ethereal)) return
  const armor = ['small', 'medium', 'large', 'fort', 'normal', 'hero', 'divine', 'none'].indexOf(b.row?.armor)
  const ratio = sim.mechanics?.damage?.[type]?.[armor] ?? 1
  const def = (b.stats.def || 0) + (b.mods.armor || 0)
  const reduction = type === 'spells' ? 1 : def >= 0 ? 1 / (1 + 0.06 * def) : 2 - 0.94 ** -def
  const taken = type === 'pierce' && b.mods.defend ? b.mods.defend : 1
  let points = Math.max(
    1,
    Math.round(
      amount *
        ratio *
        reduction *
        taken *
        (b.vulnerability || 1) *
        (1 + (b.mods.vulnerable || 0)) *
        (type === 'spells' && b.mods.ethereal ? 1.5 : 1)
    )
  )
  if (b.mods.shield) {
    const absorbed = Math.min(points, Math.floor(b.mana * b.mods.shield))
    b.mana -= absorbed / b.mods.shield
    points -= absorbed
    if (!points) return
  }
  b.hp = Math.max(0, b.hp - points)
  b.hit = sim.time + 0.14
  fx(sim, {
    label: '−' + points,
    color: type === 'spells' ? '#ffd48b' : '#ffaca3',
    x: b.x,
    y: b.y,
    above: (b.stats.moveheight || 0) + 110,
  })
  if (!b.hp) kill(sim, b)
  return points
}
export function kill(sim, b) {
  if (b.dead) return
  b.dead = true
  b.hp = 0
  stop(b)
  b.fell = sim.time
  b.effects = []
  b.mods = {}
  if (b.group === 'destructibles' || b.row?.building) sim.rebuild = true
}
export function heal(sim, b, value) {
  const delta = Math.max(0, Math.min(b.max - b.hp, value))
  if (b.dead || !(delta > 0)) return
  b.hp += delta
  fx(sim, {
    label: '+' + Math.round(delta),
    color: '#75ffac',
    x: b.x,
    y: b.y,
    above: (b.stats.moveheight || 0) + 110,
  })
}
export function summon(w, caster, id, origin, duration, copy = false) {
  const sim = w.run,
    key = 'spawn-' + ++sim.serial
  const o = placement('units', id, key, 0, origin, {
    player: caster.player,
    angle: caster.angle,
    level: copy ? caster.level : 1,
  })
  const a = spawn(o, w)
  if (!a.row) return
  const p = landing(
    sim,
    a,
    origin,
    sim.movers.filter((b) => !b.dead)
  )
  if (!p) return
  Object.assign(a, p, {
    parent: caster,
    expires: duration > 0 ? sim.time + duration : Infinity,
    temporary: true,
  })
  if (copy) {
    a.illusion = true
    a.hp = caster.hp
    a.mana = caster.mana
    a.skills = []
    a.mods = {}
  }
  sim.actors.push(a)
  sim.units.push(a)
  if (mobile(a)) sim.movers.push(a)
  return a
}
