import { clamp } from '../shared/terrain.js'
import { distance, route, landing } from './navigation.js'
import { combatant, fx, heal, hurt, kill, refresh, status, stop, summon } from './runUnits.js'
import { isTree } from './economy.js'
import { callToArms, militiaSkill } from './militia.js'
export { isTree }

// The palette includes information-only records. Explicit targeting rules
// prevent an arbitrary metadata field from being mistaken for a damage value.
const groups = {
  point:
    'AHbz AHfs ANrf ANcs ANhs ANvc AOeq AOfs AEbl AUim AOsh AUcs ANbf ACbf Adis AEfn AUin AOwd ANsi AUdd ANsy',
  enemy:
    'AHtb ANfb ACtb AEmb AOcl ANfl AUfn AEer AOhx Aply Aens Aweb Aslo Acri Afae AEsh ANab ANso AUsl Acyc AHbn Amls Adev ANfd ACdv Acrs Aprg ANdh AHca AHfa ANia ANba',
  ally: 'Ahea Ainf Ablo Aivs Auhf AOhw Ambt Arep AHmt AUfa AUfu Arej Anhe',
  unit: 'AHhb AUdc AHdr',
  self: 'AHwe AHds AHre AHtc AOws AOww AEsf AOmi AOwk AEim AHav AEme Adef Absk Afzy Aroa Amil Amic Ashm AOsf AHpx AEst AEsv ANsg ANsq ANsw ANlm AOvd AEtq AEfk ANms ANht ACtc ANcr AUls',
  passive:
    'AHad AHab AOae AUau AEar AHbh AOcr AEev Apoi Aspo Aven AEah AUav AUts ANdb ANca Afbk Amim Avul Awar Aoar Aarm',
}
const kinds = new Map(
  Object.entries(groups).flatMap(([kind, codes]) => codes.split(' ').map((c) => [c, kind]))
)
export const kindOf = (s) =>
  kinds.get(s.code) || (!s.skill.order && !s.level.cost && !s.level.cool ? 'info' : 'external')
export const kindLabel = {
  point: '地点',
  enemy: '敌方',
  ally: '友方',
  unit: '单位',
  self: '自身',
  passive: '被动',
  info: '资料',
  external: '客户端',
}
export const toggles = new Set(['Adef', 'AEim', 'Ashm', 'ANms'])
export const arrows = new Set(['AHca', 'AHfa', 'ANia', 'ANba'])
export const summons = new Set([
  'AHwe',
  'AOsf',
  'AHpx',
  'AEst',
  'AOmi',
  'AEsv',
  'ANsg',
  'ANsq',
  'ANsw',
  'ANlm',
])
export const active = (s) => !['passive', 'info', 'external'].includes(kindOf(s))
// These use dedicated command buttons or are implicit building behaviours.
const managedSkills = new Set(
  'AInv Ahar Ahrl Aaha Awha Argl Arlm Ahlh Ahrp Arep Aren Arst Abdl Abds'.split(' ')
)
export function commandSkills(o) {
  const slots = o.skills.filter(
    (s) =>
      !managedSkills.has(s.id) && !(o.row?.building?.shop?.length && ['Aall', 'Aneu', 'Apit'].includes(s.id))
  )
  const priority = (s) => s.learn || active(s)
  return [...slots.filter(priority), ...slots.filter((s) => !priority(s))]
}
export const castRange = (s) =>
  kindOf(s) === 'self' ? 0 : s.code === 'AEbl' ? s.level.data.dataa : s.level.rng || 0
export const targetRange = (a, s, b) =>
  s.code === 'Arep' && b
    ? castRange(s) + a.radius + b.radius
    : castRange(s) + (b?.row?.building ? b.radius : 0)
export const costOf = (a, s) =>
  toggles.has(s.code) && a.effects.some((e) => e.id === s.id) ? 0 : s.level.cost || 0
export const canAuto = (s) => active(s) && s.code !== 'Amil'
export function learnSkill(w, a, s) {
  const l = s.skill.levels[s.rank]
  if (a.dead || !s.learn || !l || a.points <= 0 || a.level < l.required) return false
  s.level = l
  s.rank++
  a.points--
  refresh(a)
  w.update?.()
  return true
}
export function blockedReason(sim, a, s) {
  if (!s.rank) return '请先学习技能'
  if (!active(s)) return '此技能没有手动施放指令'
  if (a.dead) return '单位已死亡'
  const base = sim.banks?.[a.player]
  if (base?.start) {
    for (const { id, level } of sim.movement?.skillTech?.[s.id] || []) {
      const need = sim.mechanics.tech?.[id]?.levels[level - 1]
      if (need && (base.tech[id] || 0) < level) return '需要研究' + need.name
    }
  }
  if (a.cast?.phase === 'windup' && a.cast.s === s) return '正在施法'
  if (a.mods.stun || a.mods.hex || a.mods.silence) return '当前状态无法施法'
  if (s.ready > sim.time) return '技能冷却中'
  if (costOf(a, s) > a.mana) return '魔法不足'
  return ''
}
const hostile = (a, b) => a.player !== b.player && b.player !== 15
const undead = (b) => b.motion.tags?.includes('undead') || b.row?.race === 'undead'
export function targetReason(a, s, b) {
  const kind = kindOf(s),
    code = s.code
  if (kind === 'point' || kind === 'self') return ''
  if (!combatant(b) || b.dead) return '请选择存活的单位'
  if (s.level.targets?.includes('notself') && b === a) return '不能选择自己'
  if (kind === 'enemy' && (!hostile(a, b) || b.mods.invisible)) return '请选择可见的敌方单位'
  if (kind === 'ally' && a.player !== b.player) return '请选择己方单位'
  if (code === 'Arep' && !b.row?.building && !b.motion.tags?.includes('mechanical'))
    return '只能修理建筑或机械'
  if (code === 'AHhb' && hostile(a, b) !== !!undead(b)) return '选择己方生物或敌方亡灵'
  if (code === 'AUdc' && hostile(a, b) === !!undead(b)) return '选择己方亡灵或敌方生物'
  const flags = s.level.targets?.split(',') || []
  if (flags.includes('nonhero') && b.row?.type === '英雄') return '目标不能是英雄'
  if (b.row?.building && !flags.includes('structure') && code !== 'Arep') return '无法对建筑施放'
  if (flags.includes('organic') && (b.row?.building || b.motion.tags?.includes('mechanical')))
    return '目标必须是生物'
  if (flags.includes('ground') && !flags.includes('air') && b.flying && !b.mods.grounded)
    return '请选择地面单位'
  if (flags.includes('air') && !flags.includes('ground') && !b.flying) return '请选择空中单位'
  if (code === 'AHdr' && a.player === b.player && !s.level.data.datae) return '请选择敌方单位'
  if (['Adev', 'ACdv'].includes(code) && (b.row?.type === '英雄' || b.row?.building)) return '无法吞噬该目标'
  return ''
}
export function armSkill(w, a, s) {
  const sim = w.run
  if (!sim || !sim.actors.includes(a)) return
  sim.detail = s.id
  sim.aim = null
  const reason = blockedReason(sim, a, s)
  if (reason) {
    if (active(s)) w.notify(reason)
    w.update?.()
    return
  }
  if (kindOf(s) === 'self') requestCast(w, a, s, a, a)
  else sim.aim = { a, s }
  w.update?.()
}
export function requestCast(w, a, s, point, target, automatic = false) {
  const sim = w.run,
    kind = kindOf(s)
  const fail = (text) => {
    if (!automatic) w.notify(text)
    return false
  }
  const reason = blockedReason(sim, a, s) || targetReason(a, s, target)
  if (reason) return fail(reason)
  // Mobilization is an immediate order. Remember interrupted work before
  // the standard casting path can clear it, including workers inside mines.
  if (militiaSkill(s)) return callToArms(w, a, s, automatic)
  const b = kind === 'self' ? a : kind === 'point' ? null : target
  if (!b && !point) return fail('请选择地图位置')
  const aim = b || { x: point.x, y: point.y }
  if (s.code === 'AEfn' && !sim.actors.some((o) => isTree(o) && distance(o, aim) <= s.level.area))
    return fail('请选择有树木的区域')
  const range = targetRange(a, s, b)
  if (distance(a, aim) > range + 1 && (automatic || !a.speed || a.mods.root)) return fail('超出施法距离')
  // Automatic casts borrow the unit for the cast, leaving its combat order
  // and patrol endpoints intact. A manual cast replaces the current order.
  if (automatic) {
    a.task++
    a.path = []
    a.walkTo = null
    a.repath = 0
  } else stop(a)
  a.cast = { s, b, aim, range, phase: 'approach', automatic }
  if (!automatic) {
    sim.aim = null
    w.speak?.(a, 'yes')
  }
  a.check = sim.time + 0.5
  return true
}
function schedule(sim, delay, a, b, event, channel = false) {
  // Keep the spell level from release even if the hero learns a rank in flight.
  sim.tasks.push({ time: sim.time + delay, a, b, task: channel ? a.task : null, ...event, s: { ...event.s } })
}
function around(sim, p, r, check) {
  return sim.units
    .filter((b) => !b.dead && !b.hidden && !b.inside && distance(p, b) <= r && check(b))
    .sort((a, b) => distance(a, p) - distance(b, p))
}
function art(sim, s, role, point, duration = 0.85, follow = false) {
  const model = s.level.effects?.find((e) => e.role === role)?.file
  if (model) fx(sim, { model, x: point.x, y: point.y, duration, anchor: follow ? point : null })
}
function beam(sim, a, b, healing = false, duration = 0.35) {
  fx(sim, { line: true, from: a, to: b, duration, color: healing ? '#7affab' : '#80cdff' })
}
function projectile(w, a, to, s, hit) {
  const sim = w.run
  const model = s.level.effects?.find((e) => e.role === '投射物')?.file
  if (!model) {
    if (hit) performSkillTask(w, { a, b: to, s, kind: hit, aim: to })
    return
  }
  const duration = Math.max(0.1, distance(a, to) / (s.skill.missileSpeed || 750))
  fx(sim, { model, flight: true, x: a.x, y: a.y, from: a, to, duration, arc: s.skill.missileArc || 0 })
  schedule(sim, duration, a, to.key ? to : null, { kind: 'impact', aim: to, s, model, hit })
}
const duration = (s, b) => (b.row?.type === '英雄' ? s.level.herodur : 0) || s.level.dur || 1
function channel(sim, a, seconds) {
  a.cast = { phase: 'channel', s: a.cast.s, end: sim.time + seconds + 0.08 }
}
function areaSpell(sim, a, s, aim) {
  const { code, level: l } = s,
    d = l.data
  let count = 1,
    period = 1,
    damage = d.dataa || 0,
    delay = 0
  const friendly = code === 'ANhs'
  const r = l.area || 240
  const isRain = ['AHbz', 'ANrf'].includes(code),
    spray = code === 'ANcs' || friendly
  if (isRain) {
    count = d.dataa
    damage = d.datab
    period = l.cast || 1
    delay = 0.55
  }
  if (code === 'AHfs') {
    count = Math.ceil(3 / d.datab)
    period = d.datab
  }
  if (code === 'ANcs') {
    count = Math.round(d.dataf / d.datab)
    period = d.datab
    delay = 0.5
  }
  if (friendly) {
    count = d.dataf
    period = d.datab
    delay = 0.5
  }
  if (code === 'ANvc') {
    count = d.datab
    period = d.datac
    damage = d.datae
    art(sim, s, '火山', aim, count * period)
  }
  if (code === 'AEsf' || code === 'AOww' || code === 'AOeq') {
    period = code === 'AEsf' ? d.datab : code === 'AOeq' ? d.dataa : 1
    if (code === 'AOeq') damage = d.datab * period
    count = Math.ceil(l.dur / period)
  }
  if (!Number.isFinite(count) || !Number.isFinite(period)) return
  count = clamp(count, 1, 96)
  const channeled = isRain || ['AEsf', 'AOeq', 'ANvc', 'ANhs'].includes(code)
  if (channeled) channel(sim, a, delay + (count - 1) * period + 0.25)
  if (code === 'AOww') status(sim, a, s, l.dur, { magicImmune: true, spin: true })
  if (!isRain && !spray) art(sim, s, '效果', aim, code === 'AHfs' ? 3 : 1)
  if (spray) {
    for (let wave = 0; wave < (friendly ? count : 1); wave++)
      for (let i = 0; i < d.datac; i++) {
        const angle = i * 2.39996,
          offset = r * 0.7 * Math.sqrt((i + 1) / d.datac)
        const to = { x: aim.x + Math.cos(angle) * offset, y: aim.y + Math.sin(angle) * offset }
        schedule(
          sim,
          wave * period + (i * (friendly ? 0.5 : d.dataf)) / d.datac,
          a,
          null,
          { kind: 'spray', s, aim: to },
          friendly
        )
      }
  }

  for (let i = 0; i < count; i++)
    schedule(sim, delay + i * period, a, null, { kind: 'pulse', s, aim, power: damage }, channeled)
  if (code === 'AHfs')
    for (let i = 3; i < l.dur; i += d.datad || 1)
      schedule(sim, i, a, null, { kind: 'pulse', s, aim, power: d.datac, residual: true })
}
function release(w, a, cast) {
  const sim = w.run,
    { s, b, aim } = cast,
    { code, level: l } = s,
    d = l.data,
    sec = duration(s, b || a)
  const c = costOf(a, s)
  a.mana -= c
  s.ready = sim.time + l.cool
  if (arrows.has(code)) s.ready = sim.time + Math.max(0.5, a.row.attacks?.[0]?.cooldown || 1)
  const enabled = a.effects.some((e) => e.id === s.id)
  if (enabled && toggles.has(code)) {
    a.effects = a.effects.filter((e) => e.id !== s.id)
    refresh(a)
    return
  }
  if (l.sounds?.length) w.effectSound?.(l.sounds[0].key)
  if (code !== 'Ambt') art(sim, s, '施法者', a, 1, true)
  const nearby = (point, r, ally = false) =>
    around(sim, point, r, (u) => (ally ? u.player === a.player : hostile(a, u)))
  if (code === 'AOcl' || code === 'AOhw' || code === 'ANfl') {
    const friendly = code === 'AOhw',
      fork = code === 'ANfl',
      used = new Set()
    let from = a,
      to = b
    for (let i = 0; i < d.datab && to; i++) {
      const x = from,
        y = to,
        power = d.dataa * (fork ? 1 : (1 - d.datac) ** i)
      used.add(y)
      schedule(sim, fork ? 0 : i * 0.22, a, y, { kind: 'chain', s, from: x, power })
      from = fork ? a : to
      to = nearby(fork ? b : from, fork ? d.datad : l.area || 500, friendly).find((u) => !used.has(u))
    }
  } else if (summons.has(code)) {
    const copy = code === 'AOmi',
      id = copy ? a.id : l.summons[0]
    const n = clamp(code === 'AOsf' ? d.datab : d.dataa || 1, 1, 12)
    if (copy) for (const o of sim.actors) if (o.illusion && o.parent === a) kill(sim, o)
    for (let i = 0; i < n; i++) {
      const loc = {
        x: aim.x + Math.cos((a.angle * Math.PI) / 180 + (i * 6.28) / n) * 110,
        y: aim.y + Math.sin((a.angle * Math.PI) / 180 + (i * 6.28) / n) * 110,
      }
      const o = summon(w, a, id, loc, l.dur, copy)
      if (!o) continue
      o.summonedBy = s.id
      if (copy) {
        o.power = d.datab
        o.vulnerability = d.datac
      }
      art(sim, s, '特殊', o)
      fx(sim, { ring: true, x: o.x, y: o.y, radius: 70, color: '#83dcff' })
    }
  } else if (code === 'AEfn') {
    const trees = sim.actors.filter((o) => isTree(o) && distance(o, aim) <= l.area).slice(0, d.dataa)
    for (const tree of trees) kill(sim, tree)
    schedule(sim, 0.1, a, null, { kind: 'trees', s, trees })
  } else if (code === 'AUin' || code === 'AOwd' || code === 'ANsy') {
    if (code === 'ANsy') projectile(w, a, aim, s, 'drop')
    else performSkillTask(w, { kind: 'drop', a, s, aim })
  } else if (code === 'AUls') {
    for (let i = 0; i < Math.min(d.dataa, 36); i++) {
      schedule(sim, i * d.datab, a, null, { kind: 'locust', s, life: l.dur - i * d.datab })
    }
  } else if (code === 'AEfk') {
    art(sim, s, '效果', a)
    for (const o of nearby(a, l.area)
      .filter((o) => !o.row?.building)
      .slice(0, Math.max(1, Math.floor(d.datab / d.dataa))))
      projectile(w, a, o, s, 'damage')
  } else if (code === 'ANsi' || code === 'ANht') {
    art(sim, s, '效果', aim)
    for (const o of nearby(aim, l.area)) {
      art(sim, s, '目标', o, 0.8, true)
      status(sim, o, s, duration(s, o), code === 'ANsi' ? { silence: true } : { power: -d.dataa })
    }
  } else if (['AEtq', 'AOvd', 'AUdd'].includes(code)) {
    const period = Math.max(0.25, d.datab || 1)
    channel(sim, a, l.dur)
    art(sim, s, '效果', aim, l.dur)
    for (let t = 0; t < l.dur; t += period) schedule(sim, t, a, null, { kind: 'aura', s, aim, period }, true)
  } else if (code === 'AEbl' || code === 'AHmt') {
    const group =
      code === 'AEbl'
        ? [a]
        : [
            a,
            ...nearby(a, l.area, true)
              .filter((o) => o.speed && o !== a && o !== b)
              .slice(0, d.dataa - 1),
          ]
    const delay = code === 'AEbl' ? 0 : d.datab
    if (delay) channel(sim, a, delay)
    schedule(sim, delay, a, b, { kind: 'teleport', s, aim, group }, true)
  } else if (code === 'AHre') {
    for (const o of sim.actors
      .filter(
        (o) =>
          o.dead &&
          o.player === a.player &&
          combatant(o) &&
          o.row?.type !== '英雄' &&
          !o.row?.building &&
          !o.temporary &&
          distance(a, o) < l.area
      )
      .slice(0, d.dataa)) {
      o.dead = false
      o.hp = o.max
      o.mode = 'stand'
      o.fell = undefined
      art(sim, s, '目标', o)
      sim.rebuild = true
    }
  } else if (['AOsh', 'AUcs', 'AUim', 'ANbf', 'ACbf'].includes(code)) {
    const theta = Math.atan2(aim.y - a.y, aim.x - a.x),
      range = (code === 'AUim' ? d.dataa : d.datac) || l.rng
    const x = Math.cos(theta),
      y = Math.sin(theta),
      end = { x: a.x + x * range, y: a.y + y * range }
    projectile(w, a, end, s)
    for (const o of nearby(a, range)) {
      const dx = o.x - a.x,
        dy = o.y - a.y,
        along = dx * x + dy * y
      if (along < 0 || Math.abs(dx * y - dy * x) > (l.area || 90) + (along / range) * (d.datad || 0) * 0.5)
        continue
      schedule(sim, along / (s.skill.missileSpeed || 1100), a, o, { kind: 'wave', s })
    }
  } else if (code === 'Adis') {
    for (const o of around(sim, aim, l.area, () => true)) {
      o.effects = o.effects.filter((e) => e.aura)
      refresh(o)
    }
    art(sim, s, '效果', aim)
  } else if (code === 'AOfs') {
    fx(sim, { ring: true, x: aim.x, y: aim.y, radius: l.area, duration: 3, color: '#b2e2ff' })
    art(sim, s, '效果', aim, 3)
  } else if (code === 'Aroa') {
    for (const o of nearby(a, l.area, true)) status(sim, o, s, sec, { power: d.dataa })
  } else if (
    ['AHbz', 'ANrf', 'ANcs', 'ANhs', 'AHfs', 'AOws', 'AHtc', 'ACtc', 'AOww', 'AEsf', 'ANvc', 'AOeq'].includes(
      code
    )
  )
    areaSpell(sim, a, s, aim)
  else if (code === 'AHdr' || code === 'Amls' || code === 'Arep') {
    const interval = code === 'AHdr' ? d.datac || 1 : 1,
      time = code === 'Arep' ? 10 : sec
    channel(sim, a, time)
    if (code === 'Amls') status(sim, b, s, time, { stun: true }, { owner: a, task: a.task })
    for (let t = 0; t < time; t += interval)
      schedule(sim, t, a, b, { kind: 'link', s, interval, range: cast.range }, true)
  } else {
    if (kindOf(s) === 'self') applySpell(w, a, b, s)
    else projectile(w, a, b, s, 'apply')
  }
}

// All delayed work is plain data so a save taken during a cast can resume
// at the next impact without re-spending mana or replaying earlier pulses.
export function performSkillTask(w, event) {
  const sim = w.run,
    { a, b, s, aim, kind, power } = event
  const { code, level: l } = s,
    d = l.data
  const nearby = (point, r, ally = false) =>
    around(sim, point, r, (u) => (ally ? u.player === a.player : hostile(a, u)))
  switch (kind) {
    case 'impact': {
      fx(sim, {
        model: event.model,
        mode: 'death',
        x: aim.x,
        y: aim.y,
        above: aim.row?.impactZ || 0,
        duration: 0.55,
      })
      if (event.hit) performSkillTask(w, { kind: event.hit, a, b, s, aim })
      break
    }
    case 'spray':
      projectile(w, a, aim, s)
      break
    case 'apply':
      applySpell(w, a, b, s)
      break
    case 'damage':
      hurt(sim, b, d.dataa, 'spells', a)
      break
    case 'pulse': {
      const friendly = code === 'ANhs',
        self = kindOf(s) === 'self',
        r = l.area || 240,
        isRain = ['AHbz', 'ANrf'].includes(code),
        residual = event.residual
      const p = self ? a : aim
      fx(sim, {
        ring: true,
        ...{ x: p.x, y: p.y },
        radius: r,
        duration: 0.42,
        color: friendly ? '#71f3c0' : '#fbb465',
      })
      if (isRain) {
        for (let j = 0; j < Math.min(12, d.datac); j++) {
          const angle = j * 2.4 + sim.time * 3,
            offset = r * 0.85 * Math.sqrt((j + 0.4) / d.datac)
          art(sim, s, '效果', { x: p.x + Math.cos(angle) * offset, y: p.y + Math.sin(angle) * offset }, 1.4)
        }
      }
      for (const b of around(sim, p, r, (b) => (friendly ? b.player === a.player : hostile(a, b)))) {
        if (!b.mods.grounded && b.flying && l.targets?.includes('ground') && !l.targets.includes('air'))
          continue
        if (friendly) {
          heal(sim, b, power)
          art(sim, s, '特殊', b)
          continue
        }
        if (code !== 'AOeq' || b.row?.building)
          hurt(
            sim,
            b,
            power * (b.row?.building ? (isRain ? d.datad || 1 : code === 'ANvc' ? d.dataa : 1) : 1),
            'spells',
            a
          )
        if (!residual) art(sim, s, '目标', b, 0.75, true)
        if (['AOws', 'ANcs', 'ANvc'].includes(code)) status(sim, b, s, duration(s, b), { stun: true })
        if (code === 'AHtc' || code === 'ACtc')
          status(sim, b, s, duration(s, b), { slow: d.datad, attackSlow: d.datac })
        if (code === 'AOeq') status(sim, b, s, 1.2, { slow: d.datac })
      }

      break
    }
    case 'chain': {
      const friendly = code === 'AOhw'
      beam(sim, event.from, b, friendly)
      art(sim, s, '目标', b, 0.7, true)
      if (friendly) heal(sim, b, power)
      else hurt(sim, b, power, 'spells', a)
      break
    }
    case 'trees':
      for (const tree of event.trees) summon(w, a, l.summons[0], tree, l.dur)
      break
    case 'spawn':
      if (!a.dead) summon(w, a, d.datab, a, d.datac)
      break
    case 'drop': {
      art(sim, s, '效果', aim, 1.6)
      const o = summon(w, a, l.summons[0], aim, code === 'AUin' ? d.datab : l.dur)
      if (code === 'AUin')
        for (const b of nearby(aim, l.area)) {
          if (b.flying && !b.mods.grounded) continue
          hurt(sim, b, d.dataa, 'spells', a)
          status(sim, b, s, duration(s, b), { stun: true })
        }
      if (code === 'ANsy' && o && d.dataa > 0)
        for (let t = d.dataa; t < l.dur; t += d.dataa) schedule(sim, t, o, null, { kind: 'spawn', s })

      break
    }
    case 'locust': {
      if (a.dead) return
      const insect = summon(w, a, l.summons[0], a, event.life)
      if (insect) {
        insect.acquire = l.area
        insect.leech = d.datad
      }
      break
    }
    case 'aura': {
      const good = code !== 'AUdd',
        period = event.period

      fx(sim, { ring: true, x: aim.x, y: aim.y, color: good ? '#71f3c0' : '#c594fb', radius: l.area })
      for (const o of nearby(aim, l.area, good)) {
        if (code === 'AOvd') {
          if (o !== a) status(sim, o, s, period + 0.1, { immune: true }, { owner: a, task: a.task })
        } else if (good) heal(sim, o, d.dataa)
        else hurt(sim, o, d.dataa * o.max, 'spells', a)
        art(sim, s, '目标', o, 0.7, true)
      }
      if (!good) for (const o of sim.actors) if (isTree(o) && distance(o, aim) <= l.area) kill(sim, o)

      break
    }
    case 'teleport': {
      const group = event.group

      for (const o of group) {
        if (o.dead) continue
        const dest = landing(
          sim,
          o,
          aim,
          sim.movers.filter((t) => !t.dead)
        )
        if (dest) {
          art(sim, s, '特殊', o)
          if (o !== a) stop(o)
          Object.assign(o, dest)
          art(sim, s, '区域', o)
        }
      }

      break
    }
    case 'wave': {
      const o = b

      art(sim, s, '特殊', o)
      hurt(sim, o, code === 'AUim' ? d.datac : d.dataa, 'spells', a)
      if (code === 'AUim')
        status(sim, o, s, d.datad + duration(s, o), { stun: true }, { lift: sim.time, airTime: d.datad })

      break
    }
    case 'link': {
      const { interval, range } = event

      if (distance(a, b) > range + 180) {
        stop(a)
        return
      }
      beam(sim, a, b, code === 'Arep', interval + 0.05)
      if (code === 'Arep') {
        heal(sim, b, b.max * 0.1)
        if (b.hp >= b.max) stop(a)
      } else if (code === 'Amls') hurt(sim, b, d.dataa, 'spells', a)
      else if (b.player === a.player) {
        const mana = Math.min(a.mana, b.maximumMana - b.mana, d.datae || 0)
        a.mana -= mana
        b.mana += mana
      } else {
        const mana = Math.min(b.mana, d.datab || 0)
        b.mana -= mana
        a.mana = Math.min(a.maximumMana, a.mana + mana)
        if (d.dataa) {
          heal(sim, a, Math.min(b.hp, d.dataa))
          hurt(sim, b, d.dataa, 'spells', a)
        }
      }

      break
    }
  }
}
function applySpell(w, a, b, s) {
  const sim = w.run,
    { code, level: l } = s,
    d = l.data,
    sec = duration(s, b)
  const nearby = (point, r, ally = false) =>
    around(sim, point, r, (u) => (ally ? u.player === a.player : hostile(a, u)))

  if (b.dead) return
  const effect = (mods, options = {}, seconds = sec) =>
    status(sim, b, s, seconds, mods, { ...options, source: a })
  if (code !== 'Ambt') art(sim, s, '目标', b, Math.min(sec, 2), true)
  switch (code) {
    case 'AHhb':
    case 'AUdc':
      if (a.player === b.player) heal(sim, b, d.dataa)
      else hurt(sim, b, d.dataa / 2, 'spells', a)
      break
    case 'Ahea':
    case 'Anhe':
      heal(sim, b, d.dataa)
      break
    case 'Arej':
      effect({ regen: d.dataa / sec, mana: d.datab / sec })
      break
    case 'ANms':
      effect({ shield: d.dataa }, {}, Infinity)
      break
    case 'ANcr':
      effect({ model: w.db.unit.get(l.summons[0])?.model, move: d.datae, haste: d.dataf })
      break
    case 'Acrs':
      effect({ miss: d.dataa })
      break
    case 'ANdh':
      for (const o of nearby(b, l.area)) status(sim, o, s, duration(s, o), { slow: d.datac, miss: d.datab })
      break
    case 'Aprg':
      b.effects = b.effects.filter((e) => e.aura)
      if (b.temporary) hurt(sim, b, d.datac, 'spells', a)
      effect({ slow: 1 - 1 / Math.max(d.dataa, 1) })
      break
    case 'AHca':
    case 'AHfa':
    case 'ANba':
    case 'ANia': {
      const attack = a.row.attacks?.find((v) => v.enabled !== false)
      const stacks = code === 'ANia' ? (b.effects.find((e) => e.id === s.id)?.stacks || 0) + 1 : 1
      const base = attack ? (attack.min + attack.max) / 2 : 0
      hurt(sim, b, base + d.dataa * stacks, attack?.type || 'pierce', a)
      if (code === 'AHca') effect({ slow: d.datab, attackSlow: d.datac })
      if (code === 'ANia') effect({}, { stacks })
      if (code === 'ANba' && b.dead) summon(w, a, l.summons[0], b, d.datac)
      break
    }
    case 'Ambt': {
      const hp = Math.min(b.max - b.hp, a.mana / (d.datab || 0.5))
      heal(sim, b, hp)
      a.mana -= hp * (d.datab || 0.5)
      const mana = Math.min(b.maximumMana - b.mana, a.mana / (d.dataa || 2))
      b.mana += mana
      a.mana -= mana * (d.dataa || 2)
      art(sim, s, '特殊', b)
      break
    }
    case 'AHtb':
    case 'ANfb':
    case 'ACtb':
      hurt(sim, b, d.dataa, 'spells', a)
      effect({ stun: true })
      break
    case 'ANfd':
      hurt(sim, b, d.datac, 'spells', a)
      break
    case 'AUfn':
      hurt(sim, b, d.dataa, 'spells', a)
      for (const o of nearby(b, l.area)) {
        hurt(sim, o, d.datab, 'spells', a)
        status(sim, o, s, sec, { slow: 0.4, attackSlow: 0.25 })
      }
      art(sim, s, '效果', b)
      break
    case 'AEmb': {
      const n = Math.min(b.mana, d.dataa)
      b.mana -= n
      hurt(sim, b, n, 'spells', a)
      break
    }
    case 'AEer':
      effect({ root: true }, { tick: d.dataa })
      break
    case 'AOhx':
    case 'Aply':
      effect({ hex: true, model: w.db.unit.get(String(d.datab).split(',')[0])?.model })
      art(sim, s, '特殊', b)
      break
    case 'Aens':
    case 'Aweb':
      effect({ root: true, grounded: true })
      break
    case 'AEsh':
      hurt(sim, b, d.datae, 'spells', a)
      effect({ slow: d.datab }, { tick: d.dataa, period: l.cast || 1 })
      break
    case 'ANab':
      hurt(sim, b, d.datad, 'spells', a)
      effect({ armor: -d.datac }, { tick: d.datae, period: d.dataf || 1 })
      break
    case 'ANso':
      effect({ silence: true }, { tick: d.dataa, period: d.datab || 1 })
      break
    case 'Adev':
    case 'ACdv':
      kill(sim, b)
      b.hidden = true
      break
    case 'AHbn':
      effect({ ethereal: true, slow: d.dataa })
      break
    case 'AUsl':
      effect({ stun: true, sleep: true })
      break
    case 'Acyc':
      effect({ stun: true, immune: true, cyclone: true })
      break
    case 'Afae':
      effect({ armor: -Math.abs(d.dataa) })
      break
    case 'Ainf':
      effect({ power: d.dataa, armor: d.datab })
      break
    case 'AUfa':
    case 'AUfu':
      effect({ armor: d.datab, frost: sec }, {}, d.dataa)
      break
    case 'Ablo':
    case 'Afzy':
      effect({ haste: d.dataa, move: d.datab, growth: d.datac })
      break
    case 'Auhf':
      effect({ haste: d.dataa }, { tick: d.datab })
      break
    case 'Absk':
      effect({ move: d.dataa, haste: d.datab, vulnerable: d.datac })
      break
    case 'Aslo':
    case 'Acri':
      effect({ slow: d.dataa, attackSlow: d.datab, power: -(d.datac || 0) })
      break
    case 'Adef':
      effect({ defend: d.dataa, slow: d.datac }, {}, Infinity)
      break
    case 'AEim':
      effect({ immolate: true }, { tickArea: d.dataa, radius: l.area, drain: d.datab }, Infinity)
      break
    case 'AHds':
      effect({ immune: true })
      break
    case 'AHav':
      effect({ magicImmune: true, armor: d.dataa, bonus: d.datac, growth: 0.25 })
      break
    case 'AEme':
      effect({ growth: 0.25, power: 0.3 })
      break
    case 'AOwk':
    case 'Aivs':
    case 'Ashm':
      effect({ invisible: true, move: code === 'AOwk' ? d.datab : 0 }, {}, code === 'Ashm' ? Infinity : sec)
      break
  }
}
export function castStep(w, a, releaseItem) {
  const sim = w.run,
    cast = a.cast,
    { s, b, aim, range } = cast
  if ((b?.dead && cast.phase !== 'recover') || a.mods.silence) {
    a.task++
    a.cast = null
    a.path = []
    a.walkTo = null
    a.mode = 'stand'
    return true
  }
  if (cast.phase === 'approach') {
    if (distance(a, aim) > range + 1) {
      if (!a.speed || a.mods.root) {
        stop(a)
        return true
      }
      if (!a.path.length || sim.time >= a.repath) route(sim, a, aim, Math.max(0, range - 24))
      if (!a.path.length) {
        stop(a)
        w.notify('无法到达施法位置')
        return true
      }
      return false
    }
    a.path = []
    a.walkTo = null
    if (a !== b && !a.row?.building) a.angle = (Math.atan2(aim.y - a.y, aim.x - a.x) * 180) / Math.PI
    a.effects = a.effects.filter((e) => !e.mods.invisible || e.id === s.id)
    refresh(a)
    cast.phase = 'windup'
    cast.end =
      sim.time +
      Math.max(
        0.12,
        a.stats.castpt || 0.24,
        cast.itemDelay || 0,
        ['AHfs'].includes(s.code) ? s.level.cast : 0
      )
    a.swing++
  }
  a.mode = 'spell'
  if (sim.time >= cast.end) {
    if (cast.phase === 'windup') {
      if (cast.itemOrder) {
        releaseItem(w, cast)
      } else if (costOf(a, s) > a.mana || targetReason(a, s, b)) {
        stop(a)
        return true
      } else release(w, a, cast)
      if (a.cast === cast) {
        cast.phase = 'recover'
        cast.end = sim.time + 0.35
      }
    } else {
      a.cast = null
      a.mode = 'stand'
      a.check = sim.time + 0.2
    }
  }
  return true
}
