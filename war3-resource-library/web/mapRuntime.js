import { flightSpeed } from './weapons.js'
import {
  distance,
  route,
  landing,
  mobile,
  canStand,
  formUp,
  rebuildObstacles,
  advance,
  regroup,
} from './navigation.js'
import { spawn, stop, combatant, hurt, heal, kill, refresh, status } from './runUnits.js'
import { castStep } from './runSkills.js'
import { autoCast } from './runAI.js'
export { findRoute } from './navigation.js'

function weapon(a, b) {
  const air = b.flying && !b.mods.grounded
  return a.row?.attacks?.find(
    (v) =>
      v.enabled !== false &&
      (!v.targets || v.targets.split(',').includes(air ? 'air' : b.row?.building ? 'structure' : 'ground'))
  )
}
function actionRange(a, b) {
  if (b.group === 'items') return 96
  return (
    Math.max(82, weapon(a, b)?.range || 80) +
    (b.row?.building ? b.radius : b.group === 'destructibles' ? 64 : 0)
  )
}
function remesh(sim) {
  sim.rebuild = false
  rebuildObstacles(sim)
  sim.movers = sim.actors.filter(mobile)
  sim.units = sim.actors.filter(combatant)
  for (const a of sim.movers) {
    if (!canStand(sim, a, a)) {
      const dest = landing(sim, a, a, [], 16)
      if (dest) Object.assign(a, dest)
    }
    if (a.target) route(sim, a, a.target, actionRange(a, a.target) * 0.8)
    else if (a.walkTo) route(sim, a, a.walkTo)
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
  sim.paused = false
  sim.aim = null
  sim.actors = w.doc.objects
    .filter((o) => o.id !== 'sloc')
    .map((o) => {
      const actor = old.get(o.key)
      return actor?.source === o ? actor : spawn(o, w)
    })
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
  return sim
}
export function order(w, point, target, command = 'smart') {
  const sim = w.run
  const units = sim.actors.filter((a) => w.selected.has(a.key) && combatant(a) && !a.dead)
  if (!units.length) return w.notify('先选择要下达指令的单位')
  const walkers = []
  let moved = false
  for (const a of units) {
    if (a.mods.stun || a.mods.hex) continue
    stop(a)
    a.manualUntil = sim.time + 0.6
    if (
      command !== 'move' &&
      target &&
      target !== a &&
      !target.dead &&
      (target.group === 'items' ||
        target.group === 'destructibles' ||
        (target.player !== a.player && combatant(target)))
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
      route(sim, a, dest)
      a.facing = angle
      a.pace = pace
      if (walkers.length > 1) a.squad = squad
      if (lane) a.path.unshift(lane)
      if (command === 'attack') a.march = dest
      if (command === 'patrol') a.patrol = [{ x: a.x, y: a.y }, dest]
      if (a.path.length) moved = true
    }
  }
  if (!moved) w.notify('目标不可达，或单位无法执行该指令')
  else {
    w.marker = { ...point, t: performance.now() }
    w.speak(units[0], target ? 'yesattack' : 'yes')
  }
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
  if (slot === undefined) w.notify('物品栏已满')
  else {
    a.inventory.push({ slot, id: b.id })
    b.hidden = true
    b.dead = true
    w.notify('拾取了' + (b.row?.name || b.id))
  }
  stop(a)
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
          hurt(sim, o, cleave ? d.dataa * power : d.datab, atk.type)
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
        { tick: d.dataa }
      )
  }
  if (b.mods.sleep) {
    b.effects = b.effects.filter((e) => !e.mods.sleep)
    refresh(b)
  }
  const dealt = hurt(sim, b, power, atk.type || 'normal')
  if (!dealt) return
  if (a.leech && a.parent) heal(sim, a.parent, a.leech * dealt)
  if (atk.kind === 'normal') {
    if (a.mods.leech) heal(sim, a, a.mods.leech * dealt)
    if (b.mods.thorns) hurt(sim, a, b.mods.thorns * dealt)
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
    if (e.owner && e.owner.task !== e.task) e.until = 0
    if (sim.time + 1e-6 >= e.next && e.next <= e.until + 0.0001) {
      e.next += e.period || 1
      if (e.tick) hurt(sim, a, e.tick)
      if (e.tickArea) {
        if (a.mana < e.drain) {
          e.until = 0
          continue
        }
        a.mana -= e.drain
        for (const b of sim.units)
          if (b.player !== a.player && b.player !== 15 && distance(a, b) <= e.radius) hurt(sim, b, e.tickArea)
      }
    }
  }
  if (a.effects.some((e) => e.until <= sim.time)) {
    a.effects = a.effects.filter((e) => e.until > sim.time)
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
  const tasks = sim.tasks
  sim.tasks = []
  for (const task of tasks) {
    if (task.b?.dead || (task.task !== null && (task.a.dead || task.a.task !== task.task))) continue
    if (task.time <= t) task.perform()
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
    upkeep(sim, a, dt)
    if (a.dead || a.mods.stun || a.mods.hex) continue
    const speed =
      Math.min(a.speed, a.pace ?? Infinity) * Math.max(0.1, 1 + (a.mods.move || 0) - (a.mods.slow || 0))
    if (!a.cast) autoCast(w, a)
    if (a.cast) {
      if (!castStep(w, a) && !a.mods.root) advance(sim, a, dt, speed)
      continue
    }
    if (a.target?.dead || a.target?.mods.invisible || a.target?.mods.immune) {
      a.target = null
      a.autoTarget = false
      a.fire = null
      a.path = []
      a.walkTo = null
      if (a.march) route(sim, a, a.march)
    }
    if (a.mods.spin) {
      if (a.path.length) advance(sim, a, dt, speed)
      a.mode = 'spell'
      continue
    }
    if (
      (sim.autoAttack || a.march || a.patrol) &&
      !a.target &&
      (!a.path.length || a.march || a.patrol) &&
      t > a.check &&
      a.row?.attacks?.length &&
      a.player !== 15 &&
      !a.mods.ethereal
    ) {
      a.check = t + 0.45
      let nearest =
        sim.pursue && !a.hold && !a.march && !a.patrol
          ? Infinity
          : a.acquire === -2
            ? 200
            : a.acquire > 0
              ? a.acquire
              : Math.max(500, a.row.attacks[0].range)
      for (const b of sim.units) {
        if (
          b.dead ||
          (a.blockedEnemy === b && t < a.tryAgain) ||
          a.player === b.player ||
          b.player === 15 ||
          b.mods.invisible ||
          b.mods.immune ||
          !weapon(a, b)
        )
          continue
        const d = distance(a, b)
        if (d < nearest && ((a.speed && !a.hold && !a.mods.root) || d <= actionRange(a, b))) {
          nearest = d
          a.target = b
        }
      }
      if (a.target) {
        a.autoTarget = true
        a.path = []
        a.walkTo = null
        a.repath = 0
        a.squad = null
      }
    }
    if (a.mods.ethereal) {
      a.target = null
      a.autoTarget = false
    }
    if (a.target && (a.hold || a.mods.root) && distance(a, a.target) > actionRange(a, a.target))
      a.target = null
    const b = a.target
    if (b) {
      const reach = actionRange(a, b)
      if (distance(a, b) <= reach) {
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
              (atk.cooldown || 1.5) / Math.max(0.25, 1 + (a.mods.haste || 0) - (a.mods.attackSlow || 0))
            )
          a.fire = t + Math.min(atk.point || 0.25, atk.cooldown || 1)
          a.swing++
        }
        if (a.fire && t >= a.fire) {
          a.fire = null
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
        a.mode = a.fire || a.cooldown - t > (atk.cooldown || 1.5) * 0.38 ? 'attack' : 'stand'
        continue
      }
      a.fire = null
      if (a.speed && (!a.path.length || (a.repath < t && distance(a.walkTo || a, b) > 64)))
        route(sim, a, b, reach * 0.78)
      if (!a.path.length) {
        if (a.autoTarget) {
          a.blockedEnemy = b
          a.tryAgain = t + 4
        }
        stop(a)
        a.check = t + 0.8
      }
    }

    if (!a.path.length && a.patrol) {
      a.patrol.reverse()
      route(sim, a, a.patrol[0])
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
