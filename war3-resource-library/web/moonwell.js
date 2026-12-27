// Ambt.EffectArt lists well surfaces (regular and corrupted), not heal targets.
export function wellSurface(unit, level) {
  if (!['emow', 'ncmw'].includes(unit?.id)) return
  const name = unit.id === 'ncmw' ? 'corruptedmoonwelltarget.mdx' : 'moonwelltarget.mdx'
  return level.effects.find((e) => e.file?.endsWith('/' + name))
}
export function wellHeight(level, ratio = 1) {
  const { datac = 10, datad = 30 } = level.data
  return datac + (datad - datac) * Math.max(0, Math.min(1, ratio))
}
export function wellArt(unit, level) {
  const surface = wellSurface(unit, level)
  return level.effects
    .filter((e) => e.role !== '效果')
    .concat(surface ? [{ ...surface, well: true, role: '施法者' }] : [])
}
