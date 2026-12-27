import { ease, lengthOf } from './actions.js'

// Keep damage ticks separate from visible missiles. For example, a level 3
// rocket barrage has eighteen missiles, but applies damage every 250 ms.
export function barragePlan(skill, level, release, path) {
  const { code } = skill
  if (!path || !['ANcs', 'ANhs', 'ANst', 'AEfk', 'ANvc'].includes(code)) return
  const heal = code === 'ANhs',
    herd = code === 'ANst',
    fan = code === 'AEfk',
    volcano = code === 'ANvc'
  const { dataa, datab, datac, dataf } = level.data
  const waves = heal ? dataf : herd ? Math.min(6, level.dur) : volcano ? datab : 1
  const count = herd || volcano ? dataa : fan ? datac || Math.min(10, Math.floor(datab / dataa)) : datac
  const period = heal ? datab : herd ? 1 : volcano ? datac : 0
  const spread = heal ? datab * 0.65 : herd ? 1 : volcano ? 0.6 : fan ? 0 : dataf
  const crater = volcano ? [0, 65, 160] : null
  const positions = volcano
    ? [
        [283, -135],
        [22, -240],
        [313, 165],
      ]
    : null
  const shots = []
  for (let wave = 0; wave < waves; wave++) {
    for (let i = 0; i < count; i++) {
      const index = shots.length
      const start = release + (volcano ? 3 : 0) + wave * period + (i * spread) / count
      const angle = fan ? (i * 2 * Math.PI) / count : index * 2.399963
      const radius = fan ? 222 : herd ? 0 : Math.min(level.area * 0.55, 135) * Math.sqrt((i + 0.5) / count)
      const lane = herd ? Math.sin(index * 2.4) * 82 : 0
      const to = volcano
        ? [...positions[i % positions.length], 0]
        : [(fan ? 0 : 145) + Math.cos(angle) * radius, lane + Math.sin(angle) * radius, fan ? 60 : 0]
      const from = herd ? [-340, lane, 0] : fan ? [0, 0, 80] : volcano ? crater : [...path.from]
      const distance = Math.hypot(to[0] - from[0], to[1] - from[1])
      const flight = volcano ? 1.1 : distance / (skill.missileSpeed || 650)
      const arc = volcano ? 195 + 38 * Math.sin(index * 1.6) : (skill.missileArc || 0) * distance
      shots.push({ wave, start, impact: start + flight, from, to, arc, distance, ground: herd })
    }
  }
  if (!shots.length) return
  const first = Math.min(...shots.map((s) => s.impact))
  const end = Math.max(...shots.map((s) => s.impact))
  const hits = heal
    ? []
    : code === 'ANcs'
      ? Array.from({ length: Math.round(dataf / datab) }, (_, i) => first + i * datab)
      : shots.filter((s, i) => !volcano || i % count === 0).map((s) => s.impact)
  const note = heal
    ? waves + ' 波 · 每波 ' + count + ' 瓶'
    : herd
      ? '每秒 ' + count + ' 头 · 演示前 ' + waves + ' 秒'
      : volcano
        ? waves + ' 波 · 每 ' + period + ' 秒喷发 ' + count + ' 块熔岩'
        : fan
          ? '向周围投掷 ' + count + ' 枚刀刃'
          : count + ' 枚火箭 · 每 ' + datab + ' 秒造成伤害'
  return {
    shots,
    hits,
    first,
    end,
    waves,
    count,
    heal,
    fan,
    herd,
    volcano,
    crater,
    positions,
    period,
    note,
    duration: Math.max(3.5, end + (volcano ? 5 : 2)),
  }
}

export function reactionPlan(skill, level, release, flight, barrage, plan, lightning) {
  const { code } = skill
  const { dataa, datab, datad } = level.data
  const impact = release + flight
  if (barrage?.volcano)
    return {
      kind: 'volcano',
      hit: barrage.first,
      hits: barrage.shots.map((s) => s.impact),
      waves: barrage.positions.map((_, i) =>
        barrage.shots.filter((s, j) => j % barrage.positions.length === i).map((s) => s.impact)
      ),
      stun: level.dur,
    }
  if (['AOww', 'AEim', 'AEsf'].includes(code)) {
    const duration = code === 'AEim' ? 4 : Math.min(level.dur || 4, 7)
    const period = code === 'AEsf' ? datab : code === 'AEim' ? level.dur || 1 : 1
    return {
      kind: 'hit',
      hit: impact,
      hits: Array.from({ length: Math.ceil(duration / period) }, (_, i) => impact + i * period),
      duration: impact + duration,
    }
  }
  if (code === 'AUim') {
    const hit = release + datab * Math.min(1, 360 / dataa)
    const land = hit + datad
    return {
      kind: 'impale',
      hit,
      land,
      hits: [hit, land],
      end: land + level.dur,
      duration: land + level.dur + 0.8,
      note: '挑飞 ' + datad + ' 秒 · 落地后眩晕 ' + level.dur + ' 秒',
    }
  }
  if (code === 'Acyc') {
    const end = release + Math.min(4, level.dur)
    return {
      kind: 'cyclone',
      hit: release,
      land: end + 0.65,
      end,
      hits: [],
      duration: end + 2.2,
      note: '卷起、旋转、落地 · 缩短持续时间',
    }
  }
  if (['Aweb', 'AIwb', 'Aens'].includes(code)) {
    const land = impact + dataa
    const end = land + Math.min(2.5, level.dur)
    return {
      kind: 'snare',
      hit: impact,
      land,
      end,
      hits: [land],
      duration: end + 1.6,
      note: '空中捕获、落地束缚、解脱 · 缩短持续时间',
    }
  }
  if (code === 'AUsl') return { kind: 'sleep', hit: impact, end: impact + level.dur, hits: [] }
  if (code === 'AHfs') {
    const hit = level.cast || release
    const hits = Array.from({ length: Math.round(3 / datab) }, (_, i) => hit + i * datab)
    for (let i = 3; i < level.dur; i += datad || 1) hits.push(hit + i)
    return {
      kind: 'fire',
      hit,
      hits,
      end: hit + 3,
      duration: hit + level.dur + 1,
      note: '起火后持续受击 · 火柱消退后留下余烬',
    }
  }
  if (barrage?.heal || lightning?.friendly) return
  if (lightning && !['AOcl', 'ANfl', 'Alit', 'AEmb', 'Amfl', 'ANfd'].includes(code)) return
  const stun = level.status.some((id) => ['BPSE', 'BHtb', 'BNcs', 'BNvc'].includes(id))
  const damage =
    ['AUdc', 'ANca', 'Awar', 'ANso'].includes(code) ||
    Object.entries(skill.fields || {}).some(
      ([key, label]) =>
        /^(伤害|施加伤害|初始伤害|目标伤害|范围伤害|每秒伤害|范围目标伤害|全伤害)(数值)?$/.test(label) &&
        level.data[key] > 0
    )
  if (!barrage && !lightning && !stun && !damage && !plan) return
  const hits =
    barrage?.hits ||
    lightning?.bolts.map((b) => b.impact) ||
    (plan ? Array.from({ length: plan.waves }, (_, i) => level.cast + i * plan.period + 0.8) : [impact])
  return {
    kind: stun ? 'stun' : 'hit',
    damage: !!(barrage || lightning || plan || damage),
    hit: hits[0],
    hits,
    end: hits[0] + level.dur,
    perTarget: !!lightning || barrage?.fan,
  }
}

export function reactionAt(reaction, time, index = 0) {
  const { kind, land, hit, end, hits, perTarget } = reaction
  const age = time - hit
  const recent =
    kind === 'volcano'
      ? reaction.waves[index].findLast((t) => t <= time)
      : perTarget
        ? hits[index]
        : hits.findLast((t) => t <= time)
  const dt = recent === undefined ? Infinity : time - recent
  let z = 0,
    turn = 0,
    frozen = false
  if (kind === 'impale' && age >= 0 && time < land) {
    const r = age / (land - hit)
    z = 245 * 4 * r * (1 - r)
    frozen = true
  } else if (kind === 'cyclone' && time >= hit && time < land) {
    const r = ease(age / 0.85) * ease((land - time) / 0.65)
    z = r * (213 + 16 * Math.sin(6 * age))
    turn = Math.PI * 2 * 5 * ease(age / (land - hit))
    frozen = true
  } else if (
    (kind === 'volcano' && dt < reaction.stun) ||
    (['stun', 'sleep', 'impale'].includes(kind) && age >= 0 && time < end)
  ) {
    frozen = true
  }
  return { z, turn, frozen, dt }
}

// A damage event never turns or pushes the target. Only spells that
// explicitly move it should write its transform, including on seek.
const standHit = /^stand\s+hit\b/i
export function reactTarget(target, origin, reaction, time, index, pose, stand) {
  const { z, turn, frozen, dt } = reactionAt(reaction, time, index)
  const [x, y, height] = origin
  if (reaction.kind === 'snare') {
    // A flying model's origin lies inside its body, above its feet.
    const minZ = target.model.sequences.find((s) => /^stand$/i.test(s.name))?.extent?.min?.[2] ?? -60
    const grounded = Math.max(0, Math.min(height, -minZ * 0.76))
    const drop = ease((time - reaction.hit) / (reaction.land - reaction.hit))
    const rise = ease((time - reaction.end - 0.42) / 0.8)
    target.obj.setLocation([x, y, height - (height - grounded) * drop * (1 - rise)])
  } else if (reaction.kind === 'impale' || reaction.kind === 'cyclone') {
    target.obj.setLocation([x, y, height + z])
    if (reaction.kind === 'cyclone') {
      const yaw = ((target.enemy ? Math.PI : 0) + turn) * 0.5
      target.obj.setRotation([0, 0, Math.sin(yaw), Math.cos(yaw)])
    }
  }
  if (frozen) pose(target, 0.15, [/stun/i, ...stand], false)
  else if (dt >= 0 && dt < lengthOf(target.model, standHit)) pose(target, dt, [standHit], false)
  else pose(target, time, stand)
}
