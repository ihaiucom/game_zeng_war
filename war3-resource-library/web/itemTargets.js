import { fx, heal, kill, refresh, status } from './runUnits.js'
import { distance } from './navigation.js'
import { town } from './economy.js'

export const itemTargets = {
  AIbl: '选择建造地点',
  AItp: '选择己方主基地',
  ANsa: '选择友方单位',
  ANpr: '选择友方单位',
  AHmt: '选择友方地面单位或建筑',
  AHhb: '选择其他友方生物',
  AIdg: '选择要献祭的己方亡灵单位',
  AUdp: '选择要献祭的己方非英雄单位',
  AIdc: '选择要驱散的单位',
  Aste: '选择有魔法值的其他单位',
}
export function itemHint(skill) {
  if (!skill) return
  const level = skill.levels[0]
  // Healing Salve, self-only potions and area scrolls share the AIrg base ability.
  if (skill.code === 'AIrg' && !level.data.datad && level.rng > 0 && level.targets?.includes('friend'))
    return '选择自己或友方生物'
  return itemTargets[skill.code]
}
const mechanical = (o) => o.motion.tags?.includes('mechanical')
const aliveUnit = (o) => o?.group === 'units' && !o.dead && !o.site && !o.hidden && !o.inside

export function itemTargetReason(order, b) {
  const { a, skill, hint } = order,
    code = skill.code,
    l = skill.levels[0]
  if (!aliveUnit(b)) return hint
  const flags = l.targets?.split(',') || []
  if (b.player !== a.player && !['AIdc', 'Aste'].includes(code)) return '请选择友方目标'
  if (b === a && (flags.includes('notself') || code === 'AHmt')) return '不能对自己使用'
  if (code === 'AItp') return town(b) ? '' : hint
  if (b.row?.building && code !== 'AHmt') return '不能对建筑使用'
  if (code === 'AHmt' && b.flying) return hint
  if (flags.includes('organic') && mechanical(b)) return '不能对机械单位使用'
  if (flags.includes('nonhero') && b.row?.type === '英雄') return '不能选择英雄'
  if (flags.includes('nonancient') && b.motion.tags?.includes('ancient')) return '不能选择古树'
  if (code === 'AIdg' && !b.motion.tags?.includes('undead') && b.row?.race !== 'undead') return hint
  if (code === 'Aste' && !b.mana) return '目标没有魔法值'
  if ((code === 'AIrg' || code === 'AHhb') && l.data.dataa && b.hp >= b.max) return '目标生命值已满'
  return ''
}

export function applyTargetItem(sim, a, b, skill, item) {
  const l = skill.levels[0],
    d = l.data,
    code = skill.code
  const source = { id: skill.id, skill: item }
  const effect = l.effects?.find((e) => e.role === '目标')?.file
  if (effect) fx(sim, { model: effect, anchor: b, x: b.x, y: b.y, duration: 1.3 })
  if (code === 'AIrg') {
    const duration = (b.row?.type === '英雄' && l.herodur) || l.dur || 1
    status(
      sim,
      b,
      source,
      duration,
      { regen: d.dataa / duration, mana: d.datab / duration },
      { interruptOnDamage: !!d.datae }
    )
  } else if (code === 'AHhb') {
    heal(sim, b, d.dataa)
  } else if (code === 'AIdg') {
    kill(sim, b)
    for (const unit of sim.units) {
      if (
        aliveUnit(unit) &&
        !unit.row?.building &&
        !mechanical(unit) &&
        unit.player === a.player &&
        distance(b, unit) <= l.area
      )
        status(sim, unit, source, l.dur, { regen: d.dataa / l.dur }, { interruptOnDamage: !!d.datab })
    }
  } else if (code === 'AUdp') {
    heal(sim, a, b.hp * d.datab)
    kill(sim, b)
  } else if (code === 'Aste') {
    const amount = Math.min(b.mana, d.dataa)
    b.mana -= amount
    a.mana = Math.min(a.maximumMana, a.mana + amount)
  } else if (code === 'AIdc') {
    const seen = new Set()
    let unit = b
    while (unit && seen.size < d.datac) {
      seen.add(unit)
      unit.effects = unit.effects.filter((e) => e.aura)
      refresh(unit)
      const next = sim.units
        .filter((o) => aliveUnit(o) && !o.row?.building && !seen.has(o) && distance(o, unit) <= l.area)
        .sort((x, y) => distance(x, unit) - distance(y, unit))[0]
      if (next && seen.size < d.datac)
        fx(sim, { line: true, from: unit, to: next, color: '#9ee6ff', duration: 0.42 })
      unit = next
    }
  }
}
