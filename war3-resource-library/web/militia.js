import { distance } from './navigation.js'
import { spawn, stop, refresh, fx } from './runUnits.js'
import { applyTech, approach, deposit } from './economy.js'

export const militiaSkill = (s) => s.code === 'Amic' || s.code === 'Amil'
const conversion = (a) => a.skills.find((s) => s.code === 'Amil' && s.rank)
const hallReady = (a) => !a.dead && !a.hidden && !a.site && a.skills.some((s) => s.code === 'Amic' && s.rank)
const assembling = (a) => a.job?.kind === 'mobilize'
const armed = (a) => !!a.militia || a.id === conversion(a)?.level.data.datab

// Only the starting Town Hall receives the bell before the Keep upgrade.
// A placed scenario can have a starting hall without a generated economy.
export function installTownBell(w, sim) {
  const skill = w.db.skill?.get('Amic')
  if (!skill) return
  const seen = new Set()
  for (const hall of sim.units) {
    if (hall.id !== 'htow' || hall.site || hall.dead) continue
    const start = sim.banks?.[hall.player]?.start
    if (start ? start !== hall.key : hall.runtime || seen.has(hall.player)) continue
    seen.add(hall.player)
    if (!hall.skills.some((s) => s.code === 'Amic'))
      hall.skills.push({
        id: skill.id,
        code: skill.code,
        skill,
        rank: 1,
        learn: false,
        level: skill.levels[0],
        ready: 0,
        auto: true,
      })
  }
}

const eligible = (a) => !a.dead && !a.hidden && !a.temporary && !a.mods.stun && !a.mods.hex && !!conversion(a)
export function mobilized(sim, hall) {
  return sim.units.filter(
    (a) =>
      !a.dead &&
      a.player === hall.player &&
      (a.militia?.hall === hall || (assembling(a) && a.job.target === hall))
  )
}
export function recruits(sim, hall, s) {
  return sim.units.filter(
    (a) =>
      a.player === hall.player &&
      eligible(a) &&
      !armed(a) &&
      !assembling(a) &&
      distance(hall, a) <= s.level.area
  )
}

function enlist(a, hall) {
  const work = a.job,
    orders = a.orders
  stop(a)
  a.job = { kind: 'mobilize', target: hall, work, orders }
}

// Keep the same actor, source, selection, inventory, current health, buffs
// and incoming projectiles. Recompute both forms with current research.
function changeForm(w, a, id) {
  const sim = w.run
  const form = spawn({ ...a.source, id }, w)
  for (const [key, rank] of Object.entries(sim.banks[a.player]?.tech || {}))
    for (let i = 0; i < rank; i++) applyTech(form, sim.mechanics.tech[key], i)
  for (const key of [
    'id',
    'row',
    'stats',
    'skills',
    'motion',
    'speed',
    'max',
    'radius',
    'mask',
    'flying',
    'woodBonus',
  ])
    a[key] = form[key]
  a.hp = Math.min(a.max, a.hp)
  a.swing++
  refresh(a)
}

export function standDown(w, a) {
  const pending = assembling(a)
  const state = pending ? a.job : a.militia
  if (!pending) {
    const normal = state?.normal || conversion(a)?.level.data.dataa
    if (!normal) return
    a.militia = null
    changeForm(w, a, normal)
    // A new harvesting, construction or repair order supersedes the old one.
    if (a.job) return
  }
  const orders = a.orders?.length ? a.orders : state?.orders
  stop(a)
  a.orders = orders || []
  const work = state?.work
  if (!work) return
  const { kind, type, target } = work
  if (kind === 'gather') {
    a.job = { kind, type, target, returning: !!a.cargo }
  } else if (target && !target.dead && (kind !== 'build' || target.site)) {
    a.job = { kind, target }
  }
}

export function mobilizeStep(w, a, dt, speed) {
  const j = a.job,
    hall = j.target,
    s = conversion(a)
  if (!s || !hallReady(hall) || hall.player !== a.player) return standDown(w, a)
  if (!approach(w.run, a, hall, dt, speed)) {
    // The standard approach routine clears a failed job.
    if (!a.job) {
      a.job = j
      standDown(w, a)
    }
    return
  }
  if (a.cargo) deposit(w, a)
  stop(a)
  a.militia = { normal: a.id, hall, until: w.run.time + s.level.dur, work: j.work, orders: j.orders }
  changeForm(w, a, s.level.data.datab)
  a.check = 0
  fx(w.run, { x: a.x, y: a.y, label: '民兵', color: '#ffe1a0', above: 105, duration: 1.1 })
}

export function callToArms(w, a, s, automatic) {
  const sim = w.run
  const fail = (text) => {
    if (!automatic) w.notify(text)
    return false
  }
  let count = 0
  if (s.code === 'Amic') {
    const team = mobilized(sim, a)
    if (team.length) {
      if (automatic) return false
      for (const worker of team) standDown(w, worker)
      a.nextAuto = sim.time + 5
      count = team.length
    } else {
      const workers = recruits(sim, a, s)
      if (!workers.length) return fail('附近没有可响应战斗号召的农夫')
      for (const worker of workers) enlist(worker, a)
      if (a.player === 0 && s.level.sounds?.length) w.effectSound?.(s.level.sounds[0].key)
      count = workers.length
    }
    if (!automatic) w.notify(count + (team.length ? ' 名农夫返回工作' : ' 名农夫正在集结'))
  } else {
    if (automatic) return false
    const recall = armed(a) || assembling(a)
    const team = w.selected.has(a.key)
      ? sim.units.filter((b) => w.selected.has(b.key) && b.player === a.player)
      : [a]
    for (const worker of team) {
      if (!eligible(worker)) continue
      if (recall) {
        if (!armed(worker) && !assembling(worker)) continue
        standDown(w, worker)
      } else {
        if (armed(worker) || assembling(worker)) continue
        const hall = sim.units
          .filter((h) => h.player === worker.player && hallReady(h))
          .sort((x, y) => distance(worker, x) - distance(worker, y))[0]
        if (!hall) continue
        enlist(worker, hall)
      }
      count++
    }
    if (!count) return fail('需要已完工的起始议政厅、要塞或城堡')
    w.speak?.(a, 'yes')
  }
  s.ready = sim.time + Math.max(0.12, s.level.cool)
  if (!automatic) {
    sim.aim = null
    sim.buildMenu = false
    w.update?.()
  }
  return true
}

export function militiaCommand(sim, a, s) {
  const bell = s.code === 'Amic'
  const team = bell ? mobilized(sim, a) : [a]
  const active = bell ? team.length > 0 : armed(a) || assembling(a)
  const waiting = team.filter(assembling).length
  return {
    name: active ? '返回工作' : s.skill.name,
    hot: s.skill.hotkey || 'C',
    on: active,
    note: active
      ? bell
        ? '集结 ' + waiting + ' · 民兵 ' + (team.length - waiting)
        : waiting
          ? '正在集结'
          : a.militia
            ? '剩余 ' + Math.ceil(a.militia.until - sim.time) + ' 秒'
            : '民兵'
      : bell
        ? recruits(sim, a, s).length + ' 名农夫可响应'
        : '前往最近的主基地',
    info: bell ? '号召范围 ' + s.level.area : '农夫与民兵',
    description: active ? '取消集结或解除武装，恢复之前的工作。' : s.skill.description,
  }
}
