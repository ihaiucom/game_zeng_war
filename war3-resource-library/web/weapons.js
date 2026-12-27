import { resolveModel } from '../shared/catalog.js'
import { materialPlan } from './materials.js'

export const weaponNames = {
  normal: '近战',
  instant: '瞬发',
  missile: '远程',
  artillery: '炮击',
  msplash: '溅射',
  mline: '穿透',
  mbounce: '弹射',
}
export const targetNames = { ground: '地面', air: '空中', structure: '建筑', tree: '树木' }
// Resolve the last explicit selection against the new unit's weapons. A
// fallback must not overwrite the preferred index for the following unit.
export function preferredWeapon(unit, index) {
  if (!index) return null
  const active = unit.weaponSlots.filter((w) => w.enabled)
  return active.find((w) => w.index === index) || active[0] || null
}
export function weaponTargets(slot) {
  const flags = slot.targets.split(',')
  return Object.keys(targetNames).filter((type) => flags.includes(type))
}
export function weaponCondition(unit, slot) {
  if (slot.enabled) return ''
  if (unit.id === 'hgyr' && slot.index === 2) return '飞行器炸弹升级后启用'
  if (unit.id === 'hmtt' && slot.index === 2) return '火箭弹幕升级后启用'
  if (!slot.model && slot.kind === 'missile') return '默认未启用 · 未配置弹体，仅展示攻击动作'
  return '默认未启用 · 预览配置的武器槽'
}

// Only weapon-driven skills inherit attacks. Inferring this from a missing
// missile alone would make auras, invisibility and buffs fire projectiles.
const weaponSkills = new Set([
  'Afsh',
  'Aflk',
  'Agyb',
  'Afbk',
  'Aimp',
  'Aliq',
  'Amgl',
  'Apts',
  'Aspo',
  'Asth',
  'Aven',
  'Afra',
  'Aroc',
])
export function attackSkill(db, source, skill, level) {
  if (!weaponSkills.has(skill.code)) return
  const slot =
    source.weaponSlots?.find((a) => a.index === (['Agyb', 'Aroc'].includes(skill.code) ? 2 : 1)) ||
    source.attacks[0]
  if (!slot?.kind) return
  const kind =
    skill.code === 'Aroc' || skill.code === 'Aflk' ? 'air' : skill.code === 'Aliq' ? 'structure' : 'ground'
  return attackDemo(db, source, slot, kind, skill, level)
}

const tree = {
  id: 'tree',
  name: '树木',
  material: 'Wood',
  impactZ: 80,
  stats: { moveheight: 0 },
  model: 'doodads/terrain/lordaerontree/lordaerontree0.mdx',
}
function targetFor(db, type, code) {
  if (type === 'tree') return tree
  if (type === 'air') return db.unit.get('ugar')
  if (type === 'structure') return db.unit.get('hhou')
  if (code === 'Afbk') return db.unit.get('hsor')
  return db.unit.get('hfoo')
}

export function previewSlot(db, source, slot) {
  if (source.id === 'hmtt' && slot.index === 2) {
    const rocket = db.unit.get('hrtt')?.weaponSlots.find((s) => s.index === 2)
    if (rocket) return { ...rocket, enabled: slot.enabled }
  }
  return slot
}

// The black dragon has RedDragonMissile in both slots but omits the
// speed field. Use the other dragons' speed for that same art.
export function flightSpeed(slot) {
  return slot.speed || (slot.model?.endsWith('/reddragonmissile.mdx') ? 900 : 800)
}
export function attackDemo(db, source, slot, type, skill, level) {
  slot = previewSlot(db, source, slot)
  const basic = !skill
  const code = skill?.code
  const rocket = code === 'Aroc'
  type = type || weaponTargets(slot)[0] || 'ground'
  const targetUnit = targetFor(db, type, code)
  const melee = slot.kind === 'normal',
    instant = slot.kind === 'instant'
  const distance = melee
    ? Math.max(100, Math.min(slot.range + 27, 164))
    : instant
      ? Math.min(360, Math.max(256, slot.range))
      : 360
  const x0 = -distance / 2
  const [side, forward, height] = source.launch
  const from = [x0 + forward, -side, Math.max(0, source.stats.moveheight + height)]
  const targetZ = targetUnit.stats.moveheight + (slot.kind === 'artillery' ? 0 : targetUnit.impactZ)
  const override = level?.effects.find((e) => e.role === '投射物')
  const file = override?.file || slot.model
  const model = (!melee || override) && resolveModel(db.modelIndex, file)?.file
  const projectile = model && !instant
  const speed = (override && skill.missileSpeed) || flightSpeed(slot)
  const arc = override ? skill.missileArc : slot.arc
  const effect = model && {
    file: model,
    role: instant ? '命中' : '投射物',
    source: skill?.id || source.id,
    attach: instant ? 'chest' : undefined,
  }
  const extras = (level?.effects || []).filter(
    (e, i, all) =>
      e !== override &&
      all.findIndex((x) => x.file === e.file && x.attach === e.attach && x.role === e.role) === i
  )
  const art = [...(effect ? [effect] : []), ...extras]
  const windup = Math.max(0.08, 0.35 - slot.point)
  const release = windup + slot.point
  const positions = [[-x0, 0]]
  if (slot.kind === 'mbounce') {
    const n = Math.max(2, slot.count)
    for (let i = 1; i < n; i++) {
      const theta = (2 * Math.PI * i) / n
      positions.push([48 + 132 * Math.cos(theta), 180 * Math.sin(theta)])
    }
  } else if (slot.kind === 'mline') positions.unshift([10, 0])
  else if (rocket) {
    positions.length = 0
    for (let i = 0; i < level.data.datac; i++)
      positions.push([15 + Math.floor(i / 3) * 122, ((i % 3) - 1) * 155])
  } else if (code === 'Afsh' || code === 'Aflk' || (slot.kind === 'msplash' && type === 'ground')) {
    positions.push([82, 119], [222, -124])
  }
  const shots = [],
    hits = []
  const bounce = slot.kind === 'mbounce'
  const step = (origin, to, start, last = true) => {
    const length = Math.hypot(to[0] - origin[0], to[1] - origin[1])
    const time = projectile ? Math.max(0.08, length / speed) : 0
    const shot = {
      from: origin,
      to,
      distance: length,
      arc: (arc || 0) * length,
      start,
      impact: start + time,
      last,
    }
    shots.push(shot)
    return shot.impact
  }
  if (rocket || bounce) {
    let origin = from,
      start = release
    for (const [i, point] of positions.entries()) {
      const to = [...point, targetZ]
      const hit = step(origin, to, start, !bounce || i === positions.length - 1)
      hits.push(hit)
      if (bounce) {
        origin = to
        start = hit
      } else start = release + (i + 1) * 0.085
    }
  } else {
    const hit = step(from, [...positions.at(slot.kind === 'mline' ? 1 : 0), targetZ], release)
    for (const pos of positions)
      hits.push(
        slot.kind === 'mline' ? release + ((hit - release) * (pos[0] - from[0])) / (180 - from[0]) : hit
      )
  }
  const flight = shots[0].impact - release
  const material = skill && materialPlan(skill, level)
  const end = Math.max(...hits)
  const duration = Math.max(
    slot.cooldown || 0,
    end + (material ? material.hold + 1.25 : /steamtankimpact/i.test(file) ? 1.6 : basic ? 0.95 : 1.8)
  )
  const reaction = { kind: 'hit', hits, hit: hits[0], perTarget: true }
  const weapon = {
    slot,
    type,
    windup,
    shots,
    positions,
    x0,
    instant,
    melee,
    rocket,
    missing: !melee && !model,
  }
  const note = basic
    ? weaponCondition(source, slot)
    : rocket
      ? positions.length + ' 枚火箭 · 分别攻击空中目标'
      : source.name +
        ' · ' +
        weaponNames[slot.kind] +
        (instant ? '命中' : '攻击') +
        (material ? ' · ' + material.note : '')
  if (basic) {
    level = { effects: art, status: [], targets: slot.targets, summons: [], data: {}, dur: 0 }
    skill = {
      id: source.id + '-attack-' + slot.index + '-' + type,
      code: 'attack',
      owners: [source.id],
      levels: [level],
    }
  }
  return {
    source,
    anchor: source.model,
    skill,
    level,
    basic,
    weapon,
    release,
    flight,
    path: projectile ? shots[0] : null,
    duration,
    reaction,
    targetUnit,
    material,
    art,
    note,
  }
}

// Model authors use both "Attack Two" and "Attack - 2". Prefer a unit's
// alternate or upgraded form before falling back to the base attack.
export function weaponAnimation(model, source, weapon, attack) {
  const tags = source.animProps || []
  const slot = weapon.slot.index
  const match = attack ? /attack/i : /stand/i
  const candidates = model.sequences.filter((s) => match.test(s.name))
  function score(s) {
    const name = s.name.toLowerCase()
    let score = 0
    if (tags.length && tags.every((t) => name.includes(t))) score += 20
    else if (/alternate|upgrade/.test(name)) score -= 10
    if (/lumber/.test(name)) score += weapon.type === 'tree' ? 10 : -8
    if (/gold|death|slam|spin|victory|defend|channel/.test(name)) score -= 5
    if (name.trim() === (attack ? 'attack' : 'stand')) score += 2
    if ((slot === 1 ? /attack\s*(one|[- ]*1)\b/ : /attack\s*(two|[- ]*2)\b/).test(name)) score += 3
    return score
  }
  const best = candidates.sort((a, b) => score(b) - score(a))[0]
  return best
}
