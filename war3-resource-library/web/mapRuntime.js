import { flightSpeed } from './weapons.js'
import {
  distance,
  route,
  landing,
  mobile,
  canStand,
  formUp,
  marchTo,
  rebuildObstacles,
  advance,
  follow,
  advanceFollow,
  regroup,
} from './navigation.js'
import { spawn, stop, combatant, hurt, heal, kill, refresh, status } from './runUnits.js'
import { castStep, performSkillTask } from './runSkills.js'
import { weapon, actionRange, combatStep, disengage } from './runCombat.js'
import { autoCast } from './runAI.js'
import { rivalStep } from './rivalAI.js'
import { installTownBell, mobilizeStep, standDown } from './militia.js'
import { permanentHero } from './heroes.js'
import { readTome } from './loot.js'
import { equipment, releaseItem } from './shop.js'
import { recoveryAuras, showRecovery } from './recovery.js'
import { setupEconomy, economicOrder, economyStep, workerStep, mine, halfSize } from './economy.js'
export { findRoute } from './navigation.js'

function remesh(sim) {
  sim.rebuild = false
  rebuildObstacles(sim)
  sim.movers = sim.actors.filter(mobile)
  sim.units = sim.actors.filter(combatant)
  for (const a of sim.units) if (a.row?.building) a.edgeRadius = halfSize(sim, a.id).x
  for (const a of sim.movers) {
    if (!canStand(sim, a, a)) {
      const dest = landing(sim, a, a, [], 16)
      if (dest) Object.assign(a, dest)
    }
    if (a.target) route(sim, a, a.target, actionRange(a, a.target) * 0.8)
    else if (a.walkTo) marchTo(sim, a, a.walkTo, a.path[0]?.factor ? a.path[0] : null)
  }
}
export function prepareRun(w, previous) {
  const sim = previous || {
    time: 0,
    actors: [],
    shots: [],
    speed: w.run?.speed ?? 1,
    serial: 0,
    effects: [],
    tasks: [],
    formation: w.run?.formation || 'block',
    paths: w.run?.paths ?? true,
    nextAura: 0,
    autoSkills: w.run?.autoSkills ?? false,
    autoAttack: w.run?.autoAttack ?? true,
    autoLearn: w.run?.autoLearn ?? true,
    pursue: w.run?.pursue ?? false,
  }
  const old = new Map(sim.actors.map((o) => [o.key, o]))
  sim.m = w.doc.terrain
  sim.movement = w.movement
  sim.mechanics = w.db.mechanics
  sim.itemCatalog = w.db.item
  sim.paused = false
  sim.aim = null
  sim.actors = w.doc.objects
    .filter((o) => o.id !== 'sloc')
    .map((o) => {
      const actor = old.get(o.key)
      if (actor?.source === o) return actor
      const unit = spawn(o, w)
      if (unit.inventory.length && permanentHero(unit)) equipment(w, unit)
      return unit
    })
  for (const o of old.values())
    if (o.runtime && (!o.dead || permanentHero(o) || o.fell + 4 > sim.time)) sim.actors.push(o)
  const alive = new Set(sim.actors)
  for (const a of old.values())
    if (a.temporary && alive.has(a.parent) && !a.dead) {
      sim.actors.push(a)
      alive.add(a)
    }
  sim.shots = sim.shots.filter((s) => alive.has(s.target) && alive.has(s.from))
  sim.tasks = sim.tasks.filter((s) => alive.has(s.a) && (!s.b || alive.has(s.b)))
  sim.effects = sim.effects.filter((s) => [s.anchor, s.from, s.to].every((o) => !o?.key || alive.has(o)))
  for (const a of sim.actors)
    if ((a.target && !alive.has(a.target)) || (a.cast?.b && !alive.has(a.cast.b))) stop(a)
  remesh(sim)
  setupEconomy(w, sim, !previous)
  installTownBell(w, sim)
  sim.fog ??= sim.opening !== 'placed' && !!sim.banks[0]?.start && (w.run?.fog ?? true)
  if (sim.rebuild) remesh(sim)
  for (const a of sim.units) {
    if (a.alert && !alive.has(a.alert.enemy)) a.alert = null
    if (a.following && !alive.has(a.following)) stop(a, true)
    if (a.rally?.target && !alive.has(a.rally.target)) a.rally.target = null
    if (a.job?.kind === 'mobilize' && !alive.has(a.job.target)) standDown(w, a)
    if (a.militia?.work?.target && !alive.has(a.militia.work.target)) a.militia.work = null
    if (a.orders?.length) a.orders = a.orders.filter((q) => !q.target || alive.has(q.target))
    if (a.job?.target && !alive.has(a.job.target)) stop(a, true)
    else if (a.job?.base && !alive.has(a.job.base)) a.job.base = null
  }
  return sim
}
export function order(w, point, target, command = 'smart', append = false) {
  const sim = w.run
  let units = sim.units.filter((a) => w.selected.has(a.key) && !a.dead && !a.hidden)
  if (command === 'portrait') {
    units = units.filter(
      (a) => a !== target && a.player === target.player && (mobile(a) || a.row?.train?.length)
    )
    command = 'smart'
  }
  if (!units.length) return w.notify('先选择要下达指令的单位')
  if (!point && !target) return
  const { x, y } = target || point
  const movers = units.filter((a) => mobile(a) && a !== target)
  const now = append ? units.filter((a) => !mobile(a)) : units
  let moved = now.length && issue(w, now, { x, y }, target, command)
  if (append && movers.length) {
    // Store destinations, not precomputed paths. Each leg uses the latest
    // terrain and obstacles, even after switching back to the editor.
    const slots = target ? movers.map((a) => ({ a, dest: { x, y } })) : formUp(sim, movers, { x, y }, true)
    const squad = ++sim.serial,
      pace = Math.min(...movers.map((a) => a.speed))
    for (const { a, dest, angle, lane } of slots) {
      ;(a.orders ??= []).push({ point: dest, target, command, angle, pace, squad, lane })
      if (a.autoTarget || a.guard?.returning) stop(a, true)
      moved = true
    }
  }
  if (!moved) w.notify('目标不可达，或单位无法执行该指令')
  else {
    w.marker = { x, y, t: performance.now() }
    w.speak(
      units[0],
      target && target.player !== units[0].player && target.player !== 15 && !mine(target) && !units[0].job
        ? 'yesattack'
        : 'yes'
    )
  }
  w.update?.()
}
function issue(w, units, point, target, command) {
  const sim = w.run
  const walkers = []
  let moved = false
  for (const a of units) {
    if (a.mods.stun || a.mods.hex) continue
    if (economicOrder(w, a, target, point, command)) {
      moved = true
      continue
    }
    if (command === 'gather' || command === 'rally' || a.site) continue
    if (a === target) continue
    stop(a)
    a.manualUntil = sim.time + 0.6
    if ((command === 'smart' || command === 'move') && follow(a, target)) {
      moved = true
      continue
    }
    if (
      command !== 'move' &&
      target &&
      target !== a &&
      !target.dead &&
      (target.group === 'items' ||
        (target.group === 'destructibles' && command === 'attack') ||
        (target.player !== a.player && combatant(target) && (command === 'attack' || target.player !== 15)))
    ) {
      if (target.group !== 'items' && !weapon(a, target)) continue
      a.target = target
      if (distance(a, target) > actionRange(a, target)) route(sim, a, target, actionRange(a, target) * 0.8)
      moved = true
    } else if (point && a.speed) walkers.push(a)
    a.check = sim.time + 0.35
  }
  if (walkers.length) {
    const slots = formUp(sim, walkers, point)
    const pace = Math.min(...walkers.map((a) => a.speed))
    const squad = ++sim.serial
    for (const { a, dest, lane, angle } of slots) {
      marchTo(sim, a, dest, lane)
      a.facing = angle
      a.pace = pace
      if (walkers.length > 1) a.squad = squad
      if (command === 'attack') a.march = dest
      if (command === 'patrol') a.patrol = [{ x: a.x, y: a.y }, dest]
      if (a.path.length) moved = true
    }
  }
  return moved
}
function nextOrder(w, a) {
  const remaining = a.orders
  const { point, target, command, pace, angle, squad, lane } = remaining.shift()
  if (target?.dead || target?.hidden || (command === 'build' && !target?.site)) return
  if (target || command === 'patrol' || command === 'gather') {
    issue(w, [a], point, target, command)
  } else {
    stop(a)
    marchTo(w.run, a, point, lane)
    if (command === 'attack') a.march = point
    a.squad = squad
    a.facing = angle
    a.pace = pace
    a.manualUntil = w.run.time + 0.6
  }
  a.orders = remaining
}
export function halt(w, hold = false) {
  w.run.aim = null
  for (const a of w.run.actors)
    if (w.selected.has(a.key)) {
      stop(a)
      a.hold = hold
      a.check = a.manualUntil = w.run.time + (hold ? 0 : 2)
    }
  w.update?.()
}
function pickup(a, b, w) {
  const slot = [0, 1, 2, 3, 4, 5].find((s) => !a.inventory.some((v) => v.slot === s))
  const consumed = readTome(w, a, b.row)
  if (!consumed && slot === undefined) {
    if (a.player === 0) w.notify('物品栏已满')
  } else {
    if (!consumed) {
      a.inventory.push({ slot, id: b.id, ...(b.row?.uses ? { charges: b.row.uses } : {}) })
      if (permanentHero(a)) equipment(w, a)
    }
    b.hidden = true
    b.dead = true
    if (a.player === 0) w.notify((consumed ? '使用了' : '拾取了') + (b.row?.name || b.id))
  }
  stop(a, true)
}

function damage(sim, a, b) {
  if (b.dead) return
  const atk = weapon(a, b)
  if (!atk) return
  let power =
    ((atk.min + atk.max) / 2 + (a.stats.bonus || 0) + (a.mods.bonus || 0)) *
    (1 + (a.mods.power || 0)) *
    (a.power ?? 1)
  if (a.mods.miss && Math.random() < a.mods.miss) return
  if (b.stats.evasion && Math.random() < b.stats.evasion) return
  for (const s of b.skills)
    if (
      s.rank &&
      (s.code === 'AEev' || s.code === 'ANdb') &&
      Math.random() < (s.code === 'AEev' ? s.level.data.dataa : s.level.data.datad)
    )
      return
  for (const s of a.skills) {
    if (!s.rank) continue
    const d = s.level.data
    if ((s.code === 'AOcr' || s.code === 'ANdb') && Math.random() * 100 < d.dataa) power *= d.datab
    if (s.code === 'Afbk') {
      const n = Math.min(b.mana, b.row?.type === '英雄' ? d.datac : d.dataa)
      b.mana -= n
      power += n
    }
    if (s.code === 'ANca' || (s.code === 'Awar' && Math.random() * 100 < d.dataa)) {
      const cleave = s.code === 'ANca'
      for (const o of sim.units)
        if (
          !o.dead &&
          o !== b &&
          o.player !== a.player &&
          o.player !== 15 &&
          distance(o, b) <= (cleave ? s.level.area : d.datac)
        )
          hurt(sim, o, cleave ? d.dataa * power : d.datab, atk.type, a)
    }
    if (s.code === 'AHbh' && Math.random() * 100 < d.dataa) {
      status(sim, b, s, s.level.dur, { stun: true })
      power += d.datac
    }
    if (['Aspo', 'Apoi', 'Aven'].includes(s.code) && !b.row?.building && combatant(b))
      status(
        sim,
        b,
        s,
        s.level.dur,
        { slow: s.code === 'Aspo' ? d.datab : d.datac, poison: true },
        { tick: d.dataa, source: a }
      )
  }
  if (b.mods.sleep) {
    b.effects = b.effects.filter((e) => !e.mods.sleep)
    refresh(b)
  }
  const dealt = hurt(sim, b, power, atk.type || 'normal', a)
  if (!dealt) return
  if (a.leech && a.parent) heal(sim, a.parent, a.leech * dealt)
  if (atk.kind === 'normal') {
    if (a.mods.leech) heal(sim, a, a.mods.leech * dealt)
    if (b.mods.thorns) hurt(sim, a, b.mods.thorns * dealt, 'spells', b)
    const frost = b.effects.find((e) => e.mods.frost)
    if (frost)
      status(sim, a, { id: 'chill', skill: { name: frost.name } }, frost.mods.frost, {
        slow: 0.25,
        attackSlow: 0.25,
      })
  }
}
function upkeep(sim, a, dt) {
  if (a.expires <= sim.time) {
    kill(sim, a)
    return
  }
  for (const e of a.effects) {
    if (e.recovery) {
      if (e.seen !== sim.time) e.until = 0
      else showRecovery(sim, a, e, dt)
    }
    if (e.owner && e.owner.task !== e.task) e.until = 0
    if (sim.time + 1e-6 >= e.next && e.next <= e.until + 0.0001) {
      e.next += e.period || 1
      if (e.tick) hurt(sim, a, e.tick, 'spells', e.source)
      if (e.tickArea) {
        if (a.mana < e.drain) {
          e.until = 0
          continue
        }
        a.mana -= e.drain
        for (const b of sim.units)
          if (b.player !== a.player && b.player !== 15 && distance(a, b) <= e.radius)
            hurt(sim, b, e.tickArea, 'spells', a)
      }
    }
  }
  if (a.effects.some((e) => e.until <= sim.time || (e.untilHealed && a.hp >= a.max))) {
    a.effects = a.effects.filter((e) => e.until > sim.time && !(e.untilHealed && a.hp >= a.max))
    refresh(a)
  }
  if (a.dead) return
  a.hp = Math.min(a.max, a.hp + dt * ((a.stats.regenhp || 0) + (a.mods.regen || 0)))
  a.mana = Math.min(a.maximumMana, a.mana + dt * ((a.stats.regenmana || 0) + (a.mods.mana || 0)))
}
function auras(sim) {
  for (const a of sim.units) {
    if (a.dead) continue
    for (const s of a.skills) {
      if (!s.rank || !['AHab', 'AHad', 'AOae', 'AUau', 'AEar', 'AUav', 'AEah'].includes(s.code)) continue
      const { dataa, datab } = s.level.data
      const mods = {
        AHab: { mana: dataa },
        AHad: { armor: dataa },
        AOae: { move: dataa, haste: datab },
        AUau: { move: dataa, regen: datab },
        AEar: { power: dataa },
        AUav: { leech: dataa },
        AEah: { thorns: dataa },
      }[s.code]
      for (const b of sim.units)
        if (!b.dead && b.player === a.player && distance(a, b) <= s.level.area)
          status(sim, b, s, 0.7, mods, { aura: true })
    }
  }
}
function frame(w, dt) {
  const sim = w.run
  if (sim.rebuild) remesh(sim)
  sim.time += dt
  const t = sim.time
  rivalStep(w, issue)
  economyStep(w, dt)
  if (!(sim.nextGroup > t)) {
    sim.nextGroup = t + 0.2
    regroup(sim)
  }
  if (!(sim.nextCleanup > t)) {
    sim.nextCleanup = t + 2
    const expired = new Set(sim.units.filter((a) => a.temporary && a.dead && a.fell + 4 < t))
    if (expired.size) {
      sim.actors = sim.actors.filter((a) => !expired.has(a))
      sim.units = sim.units.filter((a) => !expired.has(a))
      sim.movers = sim.movers.filter((a) => !expired.has(a))
      for (const a of expired) w.selected.delete(a.key)
    }
  }
  if (t >= sim.nextAura) {
    sim.nextAura = t + 0.45
    auras(sim)
  }
  recoveryAuras(sim)
  const tasks = sim.tasks
  sim.tasks = []
  for (const task of tasks) {
    if (task.b?.dead || (task.task !== null && (task.a.dead || task.a.task !== task.task))) continue
    if (task.time <= t) performSkillTask(w, task)
    else sim.tasks.push(task)
  }
  sim.effects = sim.effects.filter((e) => t < e.start + e.duration)
  if (sim.aim?.a?.dead) sim.aim = null
  for (const shot of sim.shots)
    if (!shot.done && t >= shot.end) {
      shot.done = true
      shot.dest = { x: shot.target.x, y: shot.target.y }
      damage(sim, shot.from, shot.target)
    }
  sim.shots = sim.shots.filter((s) => t < s.end + (s.instant ? 1.6 : 0.65))
  for (const a of sim.units) {
    if (a.dead) continue
    if (a.militia && (a.militia.until <= t || a.job)) standDown(w, a)
    upkeep(sim, a, dt)
    if (a.dead || a.mods.stun || a.mods.hex) continue
    if (a.site || a.queue?.[0]?.type === 'upgrade') continue
    if (a.orders?.length && !a.job && !a.cast && !a.target && !a.following && !a.path.length) nextOrder(w, a)
    const speed =
      Math.min(a.speed, a.pace ?? Infinity) * Math.max(0.1, 1 + (a.mods.move || 0) - (a.mods.slow || 0))
    if (a.job) {
      if (a.job.kind === 'mobilize') mobilizeStep(w, a, dt, speed)
      else workerStep(w, a, dt, speed)
      continue
    }
    if (a.following) {
      advanceFollow(sim, a, dt, speed)
      continue
    }
    if (!a.cast && !a.guard?.returning) autoCast(w, a)
    if (a.cast) {
      if (!castStep(w, a, releaseItem) && !a.mods.root) advance(sim, a, dt, speed)
      continue
    }
    if (a.mods.spin) {
      if (a.path.length) advance(sim, a, dt, speed)
      a.mode = 'spell'
      continue
    }
    if (combatStep(sim, a, dt, speed)) continue
    const b = a.target
    if (b) {
      const reach = actionRange(a, b),
        gap = distance(a, b)
      // A moving target can cross the range boundary between consecutive
      // simulation ticks. Commit a started swing within a small leash, then
      // pursue through the edge of the range band while the weapon cools.
      const leash = Math.min(160, Math.max(70, reach * 0.24))
      const cooling = a.cooldown > t
      const keepClosing = a.closing && cooling && gap > reach - Math.min(120, reach * 0.24)
      const finishing = (a.fire || a.recoverUntil > t) && gap <= reach + leash
      if (b.group === 'items' ? gap <= reach : finishing || (gap <= reach && !keepClosing)) {
        a.closing = false
        a.path = []
        a.walkTo = null
        if (b.group === 'items') {
          pickup(a, b, w)
          continue
        }
        a.angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
        const atk = weapon(a, b)
        if (!atk) {
          stop(a)
          continue
        }
        if (a.cooldown <= t && !a.fire) {
          if (a.mods.invisible) {
            a.effects = a.effects.filter((e) => !e.mods.invisible)
            refresh(a)
          }
          a.cooldown =
            t +
            Math.max(
              0.2,
              (atk.cooldown || 1.5) /
                Math.max(0.25, 1 + (a.stats.haste || 0) + (a.mods.haste || 0) - (a.mods.attackSlow || 0))
            )
          a.fire = t + Math.min(atk.point || 0.25, atk.cooldown || 1)
          a.swing++
        }
        if (a.fire && t >= a.fire) {
          a.fire = null
          a.recoverUntil = t + Math.min(0.14, (atk.cooldown || 1.5) * 0.12)
          if (atk.model && atk.kind === 'instant') {
            damage(sim, a, b)
            sim.shots.push({
              key: 'impact-' + a.key + '-' + a.swing,
              model: atk.model,
              from: a,
              target: b,
              x: b.x,
              y: b.y,
              dest: { x: b.x, y: b.y },
              start: t,
              end: t,
              arc: 0,
              instant: true,
              done: true,
            })
          } else if (atk.model && atk.kind !== 'normal') {
            const [side, forward] = a.row.launch || [0, 0],
              rad = (a.angle * Math.PI) / 180
            const x = a.x + forward * Math.cos(rad) + side * Math.sin(rad),
              y = a.y + forward * Math.sin(rad) - side * Math.cos(rad)
            sim.shots.push({
              key: 'shot-' + a.key + '-' + a.swing,
              model: atk.model,
              from: a,
              target: b,
              x,
              y,
              start: t,
              end: t + Math.max(0.08, distance({ x, y }, b) / flightSpeed(atk)),
              arc: atk.arc || 0,
              ground: atk.kind === 'artillery',
            })
          } else damage(sim, a, b)
        }
        a.mode = a.fire || a.recoverUntil > t ? 'attack' : 'stand'
        continue
      }
      if (a.fire) a.cooldown = t + 0.15
      a.fire = null
      a.closing = true
      if (a.speed && (!a.path.length || (a.repath < t && distance(a.walkTo || a, b) > 64)))
        route(sim, a, b, reach * 0.68)
      if (!a.path.length) {
        if (a.autoTarget) disengage(sim, a, true)
        else stop(a, true)
        a.check = t + 0.8
      }
    }

    if (!a.path.length && a.patrol) {
      a.patrol.reverse()
      route(sim, a, a.patrol[1])
      if (!a.path.length) a.patrol = null
    }
    if (a.path.length && !a.mods.root) advance(sim, a, dt, speed)
    else {
      a.mode = 'stand'
      if (!a.path.length) a.march = null
    }
  }
}
export function tickRun(w, dt) {
  if (!w.run || w.run.paused || !(dt > 0)) return
  const count = Math.ceil(dt * 30)
  for (let i = 0; i < count; i++) frame(w, dt / count)
}
