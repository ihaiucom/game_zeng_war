import { distance } from './navigation.js'
import { status, fx } from './runUnits.js'

export const recoveryKind = (code) => (code === 'Aoar' ? 'regen' : code === 'Aarm' ? 'mana' : null)

export function recoveryInfo(slot) {
  const kind = recoveryKind(slot.code)
  if (!kind) return null
  const { data, area } = slot.level,
    stat = kind === 'mana' ? '法力' : '生命'
  const amount = data.datab ? Number((data.dataa * 100).toFixed(2)) + '%' : data.dataa
  return {
    kind,
    area,
    amount,
    stat,
    text: data.datab ? '每秒恢复最大' + stat + '值的' + amount : '每秒恢复' + amount + '点' + stat + '值',
  }
}

export function showRecovery(sim, unit, e, dt) {
  const mana = e.recovery === 'mana'
  const missing = mana ? unit.maximumMana - unit.mana : unit.max - unit.hp
  e.gained = (e.gained || 0) + Math.max(0, Math.min(missing, e.mods[e.recovery] * dt))
  if (sim.time + 1e-6 < e.next) return
  if (e.gained >= 0.01) {
    fx(sim, {
      label: '+' + Number(e.gained.toFixed(2)) + (mana ? ' 法力' : ''),
      color: mana ? '#82caff' : '#79f6ab',
      x: unit.x,
      y: unit.y,
      above: (unit.stats.moveheight || 0) + (mana ? 164 : 134),
      duration: 0.9,
    })
  }
  e.gained = 0
}

// Neutral fountains have no team filter. A healing ward uses the same base
// ability but does have a friend/neutral filter in the unit data.
export function recoveryAuras(sim) {
  for (const source of sim.units) {
    if (source.dead || source.site || source.hidden || source.inside) continue
    for (const slot of source.skills) {
      const kind = recoveryKind(slot.code)
      if (!kind || !slot.rank) continue
      const { area, targets, data } = slot.level
      const flags = targets.split(',')
      for (const unit of sim.units) {
        if (unit.dead || unit.hidden || unit.inside || unit.row?.building || unit.site) continue
        const maximum = kind === 'mana' ? unit.maximumMana : unit.max
        if (!maximum || distance(unit, source) > area) continue
        if (flags.includes('organic') && unit.motion.tags?.includes('mechanical')) continue
        if (
          flags.includes('friend') &&
          unit.player !== source.player &&
          !(flags.includes('neutral') && unit.player === 15)
        )
          continue
        if (source === unit && !flags.includes('self')) continue
        const rate = data.dataa * (data.datab ? maximum : 1)
        const old = unit.effects.find((e) => e.id === slot.id)
        if (old?.recovery && old.mods[kind] === rate && (old.seen === sim.time || old.source === source)) {
          old.seen = sim.time
          continue
        }
        status(
          sim,
          unit,
          slot,
          Infinity,
          { [kind]: rate },
          {
            aura: true,
            recovery: kind,
            seen: sim.time,
            source,
            name:
              source.row.name +
              ' · ' +
              (kind === 'mana' ? '法力' : '生命') +
              ' +' +
              Number(rate.toFixed(2)) +
              '/秒',
          }
        )
      }
    }
  }
}
