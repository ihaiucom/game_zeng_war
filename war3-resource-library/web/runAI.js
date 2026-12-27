import { distance } from './navigation.js'
import { combatant } from './runUnits.js'
import { dropTarget } from './runCombat.js'
import {
  blockedReason,
  castRange,
  kindOf,
  learnSkill,
  requestCast,
  targetReason,
  targetRange,
  toggles,
  canAuto,
  arrows,
  isTree,
  summons,
} from './runSkills.js'
import { mobilized, recruits } from './militia.js'

export function setAutomation(w, key, value) {
  const sim = w.run
  sim[key] = value
  for (const a of sim.units) {
    if (
      key === 'autoSkills' &&
      !value &&
      a.cast?.automatic &&
      ['windup', 'approach'].includes(a.cast.phase)
    ) {
      a.cast = null
      a.mode = 'stand'
    }
    if ((key === 'autoAttack' || key === 'pursue') && !value) {
      a.alert = null
      if (a.autoTarget || a.guard?.returning) {
        dropTarget(a)
        a.guard = null
        if (!a.cast && !a.dead) a.mode = 'stand'
      }
    }
    if (key === 'autoAttack' || key === 'pursue') a.check = 0
    a.nextAuto = 0
  }
  w.update?.()
}

// Spend only unassigned points in the simulation. Prefer unlocking each
// available ability before investing additional ranks.
function train(a) {
  if (!a.points || a.trainingChecked) return
  a.trainingChecked = true
  const candidates = a.skills.filter(
    (s) => s.learn && ['passive', 'point', 'unit', 'self', 'enemy', 'ally'].includes(kindOf(s))
  )
  while (a.points > 0) {
    const next = candidates
      .filter((s) => s.skill.levels[s.rank]?.required <= a.level)
      .sort((x, y) => x.rank - y.rank)[0]
    if (!next || !learnSkill({}, a, next)) break
  }
}

function decide(sim, a, s, friends, foes) {
  const code = s.code,
    kind = kindOf(s),
    range = castRange(s),
    area = s.level.area || 250
  const inRange = (b) => distance(a, b) <= targetRange(a, s, b)
  const can = (b) =>
    inRange(b) && !targetReason(a, s, b) && (arrows.has(code) || !b.effects.some((e) => e.id === s.id))
  const danger = foes[0] && distance(a, foes[0]) <= 900
  const injured = (b) => b.hp < b.max - 0.5
  const inBattle = (b) => b.target || foes.some((e) => distance(b, e) < 750)
  if (kind === 'self') {
    if (code === 'Amic') {
      if (!danger || mobilized(sim, a).length || !recruits(sim, a, s).length) return
      return foes.some((b) => b.target?.player === a.player && distance(a, b) <= 900) ? a : null
    }
    if (toggles.has(code) && a.effects.some((e) => e.id === s.id)) {
      if (code === 'AEim' && !foes.some((b) => distance(a, b) <= area + 100)) return a
      return
    }
    if (a.effects.some((e) => e.id === s.id)) return
    if (['AHtc', 'ACtc', 'AOws', 'AOww', 'AEim', 'AEsf', 'AEfk', 'ANht', 'AUls'].includes(code))
      return foes.some((b) => distance(a, b) <= area) ? a : null
    if (code === 'AEtq') return friends.some((b) => distance(a, b) <= area && b.hp < b.max * 0.85) ? a : null
    if (code === 'AOvd' && !friends.some((b) => b !== a && distance(a, b) <= area)) return
    if (code === 'AHre')
      return sim.units.some(
        (b) => b.dead && b.player === a.player && !b.row?.building && !b.temporary && distance(a, b) < area
      )
        ? a
        : null
    if (!danger) return
    if (['AOwk', 'AHds', 'Ashm'].includes(code) && a.hp / a.max > 0.6) return
    if (summons.has(code) && friends.some((b) => b.parent === a && b.summonedBy === s.id)) return
    return a
  }
  if (code === 'AHmt') {
    if (a.hold || !danger || a.hp / a.max > 0.3) return
    return friends.find((b) => b !== a && b.row?.building && distance(a, b) > 1200 && can(b))
  }
  if (code === 'AEbl') {
    if (!danger || a.hold || a.hp / a.max > 0.35) return
    const b = foes[0],
      scale = range / Math.max(1, distance(a, b))
    const p = { x: a.x + (a.x - b.x) * scale, y: a.y + (a.y - b.y) * scale }
    return p
  }
  if (code === 'Adis')
    return friends.find((b) => inRange(b) && (b.mods.stun || b.mods.slow || b.mods.hex || b.mods.poison))
  if (code === 'AEfn') return danger && sim.actors.find((b) => isTree(b) && inRange(b))
  if (code === 'Ambt' && a.mana < 1) return
  if (code === 'ANhs') return friends.find((b) => inRange(b) && injured(b))
  if (kind === 'ally' || code === 'AHhb' || code === 'AUdc') {
    const heal = ['AHhb', 'AUdc', 'Arep', 'Ahea', 'AOhw', 'Ambt', 'Arej', 'Anhe'].includes(code)
    const ally = friends.find(
      (b) => can(b) && (heal ? injured(b) || (code === 'Ambt' && b.mana + 1 < b.maximumMana) : inBattle(b))
    )
    if (ally || kind === 'ally') return ally
  }
  if (code === 'AOfs' && !danger) return
  if (kind === 'point') {
    const groundOnly = s.level.targets.includes('ground') && !s.level.targets.includes('air')
    const candidates = foes.filter((b) => inRange(b) && (!groundOnly || !b.flying || b.mods.grounded))
    if (!candidates.length) return
    if (['AOsh', 'ANbf', 'AUim', 'AUcs', 'ACbf', 'AOfs'].includes(code)) return candidates[0]
    // Prefer the largest nearby cluster. Sample a limited set in crowded fights.
    const score = (p) => candidates.reduce((n, b) => n + (distance(p, b) <= area ? 1 : 0), 0)
    return candidates.slice(0, 10).reduce((x, y) => (score(x) >= score(y) ? x : y))
  }
  return foes.find(
    (b) =>
      can(b) &&
      !b.mods.magicImmune &&
      (!(code === 'AEmb' || (code === 'AHdr' && !s.level.data.dataa)) || b.mana > 0) &&
      (!['AOhx', 'Aply', 'Acyc', 'AUsl', 'Amls'].includes(code) || (!b.mods.stun && !b.mods.hex))
  )
}

export function autoCast(w, a) {
  const sim = w.run
  if (
    !sim.autoSkills ||
    sim.aim?.a === a ||
    a.nextAuto > sim.time ||
    a.player === 15 ||
    a.manualUntil > sim.time ||
    a.fire ||
    a.mods.silence
  )
    return
  a.nextAuto = sim.time + 0.35
  if (sim.autoLearn) train(a)
  if (
    (a.path.length && !a.autoTarget) ||
    (a.target && !a.autoTarget && !combatant(a.target)) ||
    ((a.patrol || a.march) && !a.target) ||
    a.mods.spin
  )
    return
  const slots = a.skills.filter((s) => s.auto && canAuto(s) && !blockedReason(sim, a, s))
  if (!slots.length) return
  const friends = [],
    foes = []
  for (const b of sim.units) {
    if (b.dead || b.inside || b.hidden || !combatant(b)) continue
    if (b.player === a.player) friends.push(b)
    else if (b.player !== 15 && !b.mods.invisible && !b.mods.immune) foes.push(b)
  }
  foes.sort((x, y) => (x === a.target ? -1 : y === a.target ? 1 : distance(a, x) - distance(a, y)))
  friends.sort((x, y) => x.hp / x.max - y.hp / y.max)
  for (const s of slots) {
    const b = decide(sim, a, s, friends, foes)
    if (b && requestCast(w, a, s, b, b, true)) return
  }
}
