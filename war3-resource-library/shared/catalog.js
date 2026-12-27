export const HD = '_hd.w3mod/'
export const norm = (s) => s.replaceAll('\\', '/').toLowerCase()
export const base = (file) => norm(file).replace(/^_hd\.w3mod\//, '')
export const stem = (file) =>
  file
    .split('/')
    .at(-1)
    .replace(/\.[^.]+$/, '')
export const endpoint = (type, file) => '/' + type + '/' + file.split('/').map(encodeURIComponent).join('/')
export function indexFiles(rows) {
  const index = new Map()
  index.byName = new Map()
  for (const row of rows) {
    const file = norm(row.file)
    index.set(file, row)
    if (!file.endsWith('.dds') || base(file).startsWith('_')) continue
    const key = (file.startsWith(HD) ? HD : '') + file.split('/').pop()
    index.byName.set(key, index.byName.has(key) ? null : row)
  }
  return index
}
export function resolveModel(index, name, high = false) {
  if (!name) return
  const file = base(name).replace(/\.mdl$/, '.mdx')
  const alt = file
    // The spawn table and local filenames differ for these death events.
    .replace('/nightelfbloodheromoonpriestess.mdx', '/nightelfbloodmoonpriestess.mdx')
    .replace('/orcbloodriderlesswyvernrider.mdx', '/ordbloodriderlesswyvernrider.mdx')
    .replace(/cin\/([^/]+cin\.mdx)$/, '/$1')
    .replace('/stampede/missiledeath.mdx', '/stampede/stampedemissiledeath.mdx')
    .replace('units/other/kiljaedencinema/kiljaedencinema.mdx', 'units/demon/kiljaeden/kiljaedencin.mdx')
  for (const prefix of high ? [HD, ''] : ['', HD]) {
    const row = index.get(prefix + file) || index.get(prefix + alt)
    if (row) return row
  }
}
export function resolveTexture(index, name, high = false, model = '') {
  if (!name) return
  const file = base(name).replace(/\s*\.(?:tif|tga|png|bmp|blp|dds|jpg)$/i, '.dds')
  const filename = file.split('/').pop()
  const overlay = base(model).match(/^(?:_teen\.w3mod|_tilesets\/[^/]+\.w3mod)\//)?.[0]
  const prefixes = (high ? [HD, ''] : ['', HD]).flatMap((p) => (overlay ? [p + overlay, p] : [p]))
  const near = base(model).replace(/[^/]+$/, '') + filename
  const candidates = new Set([
    file,
    file.replace(/\.dds$/, '.blp'),
    file.replace('doodads/terrain/cliffs/', 'replaceabletextures/cliff/'),
    file.replace('passivebuttons/pasbtn', 'commandbuttons/btn'),
    file.replace(/^.*?\/(?:assets\/hd\/+)(.*)/, '$1'),
    near,
    near.replace('humanmale_corpse', 'human_male_corpse'),
    near.replace('spelleffect_other_volcano_', 'spelleffect_other_volcano_main_'),
    'textures/' + filename,
  ])
  // Some exporter paths contain drive letters or network shares. Only
  // resolve strings against the local manifest, never open them directly.
  for (const candidate of candidates) {
    for (const prefix of prefixes) {
      const row = index.get(prefix + candidate)
      if (row) return row
    }
  }
  for (const prefix of prefixes) {
    const unique = index.byName.get(prefix + filename)
    if (unique) return unique
  }
}
export const armorNames = {
  small: '轻甲',
  medium: '中甲',
  large: '重甲',
  fort: '城甲',
  normal: '普通',
  hero: '英雄',
  divine: '神圣',
  none: '无甲',
}
export const attackNames = {
  normal: '普通',
  pierce: '穿刺',
  siege: '攻城',
  magic: '魔法',
  chaos: '混乱',
  spells: '法术',
  hero: '英雄',
}
export function armorFactor(armor, k) {
  return armor >= 0 ? 1 / (1 + k * armor) : 2 - (1 - k) ** -armor
}
export function blizzardPlan(level) {
  const { dataa: waves, datab: damage, datac: count, datad: building, dataf: cap = Infinity } = level.data
  const period = level.cast + 0.8
  return {
    waves,
    count,
    period,
    duration: waves * period,
    damage: (targets, structure) => Math.min(damage, cap / Math.max(1, targets)) * (structure ? building : 1),
  }
}
export function statsAt(unit, level, c) {
  const s = { ...unit.stats, bonus: 0 }
  if (unit.type === '英雄') {
    for (const key of ['str', 'agi', 'int']) s[key] += Math.trunc((level - 1) * s[key + 'plus'])
    s.hp += s.str * c.StrHitPointBonus
    s.manan += s.int * c.IntManaBonus
    s.regenhp += s.str * c.StrRegenBonus
    s.regenmana += s.int * c.IntRegenBonus
    s.def += c.AgiDefenseBase + s.agi * c.AgiDefenseBonus
    s.bonus = (s[unit.primary] || 0) * c.StrAttackBonus
  }
  return s
}
