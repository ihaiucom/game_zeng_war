// The editor encodes a random item as category + level, e.g. YiI2.
// A slash (one code point before '0') represents an unrestricted level.
const categories = {
  i: '永久',
  j: '可充能',
  k: '强化',
  l: '神器',
  m: '可购买',
  n: '战役',
  o: '其他',
  Y: '任意',
}
function randomSpec(id) {
  if (!/^Y[i-oY]I[0-9/]$/.test(id)) return
  return { type: categories[id[1]], level: id.charCodeAt(3) - 48 }
}
export function dropLabel(id) {
  const spec = randomSpec(id)
  return spec ? '随机' + spec.type + '物品 · ' + (spec.level < 0 ? '任意等级' : spec.level + ' 级') : id
}

// Each set is a separate roll. Unassigned percentage means no item.
export function rollDrops(sets, items, random = Math.random) {
  const result = []
  for (const group of sets) {
    let roll = random() * 100
    for (const { id, chance } of group) {
      roll -= Math.max(0, Number(chance) || 0)
      if (roll >= 0) continue
      let item = items.get(id)
      const spec = randomSpec(id)
      if (!item && spec) {
        const pool = [...items.values()].filter(
          (r) =>
            r.pickRandom &&
            (spec.level < 0 || r.level === spec.level) &&
            (spec.type === '任意' || r.type === spec.type)
        )
        item = pool[Math.floor(random() * pool.length)]
      }
      if (item) result.push(item)
      break
    }
  }
  return result
}

// AIab and tome fields are ordered agility, intelligence, strength.
export function attributeBonuses(d, primary, c) {
  const stats = { str: d.datac || 0, agi: d.dataa || 0, int: d.datab || 0 }
  return {
    ...stats,
    max: stats.str * c.StrHitPointBonus,
    maximumMana: stats.int * c.IntManaBonus,
    regenhp: stats.str * c.StrRegenBonus,
    regenmana: stats.int * c.IntRegenBonus,
    def: stats.agi * c.AgiDefenseBonus,
    bonus: (stats[primary] || 0) * c.StrAttackBonus,
  }
}
// Permanent tome bonuses are independent of inventory equipment.
export function readTome(w, a, item) {
  if (!item?.powerup || a.row?.type !== '英雄') return false
  const skill = item.abilities
    .map((id) => w.db.skill.get(id))
    .find((s) => ['AIam', 'AIim', 'AIsm', 'AIxm', 'AImi'].includes(s?.code))
  if (!skill) return false
  const d = skill.levels[0].data
  const { max, maximumMana, ...stats } =
    skill.code === 'AImi'
      ? { max: d.dataa, maximumMana: 0 }
      : attributeBonuses(d, a.row.primary, w.run.mechanics)
  a.hp += max
  a.max += max
  a.mana += maximumMana
  a.maximumMana += maximumMana
  for (const [key, value] of Object.entries(stats)) a.stats[key] += value
  return true
}
