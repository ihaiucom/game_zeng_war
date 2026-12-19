// Each flank has eight plots. A chapter's landforms, sites and reinforcements
// are data, so changing one expedition doesn't change the combat rules.
export const biomes = [
  { name: '溪谷林地', sites: { ridge: [0, 3], spring: [2, 5] }, raids: '----46-57465' },
  { name: '熔岩断崖', sites: { forge: [0, 3, 6], ridge: [1, 4] }, raids: '-66-75676456' },
  { name: '冰川镜湖', sites: { spring: [0, 3], ridge: [2, 5, 6] }, raids: '674576457467' },
  { name: '浅滩群岛', sites: { spring: [1, 4, 6], ridge: [0, 3] }, raids: '4-6454745645' },
  { name: '沙丘峡道', sites: { forge: [1, 4], ridge: [0, 3, 6] }, raids: '466475647564' },
  { name: '晶簇裂隙', sites: { spring: [2, 5], forge: [0, 3] }, raids: '675674657576' },
  { name: '浮空台地', sites: { ridge: [1, 4], spring: [0, 3] }, raids: '447545746574' },
  { name: '环形雷池', sites: { spring: [1, 4], forge: [2, 5, 6] }, raids: '657546575674' },
  { name: '赤月深渊', sites: { forge: [1, 4], ridge: [0, 3], spring: [6] }, raids: '756747657657' },
]

export function sitesFor(index, pads) {
  const sites = Object.entries(biomes[index].sites)
  return pads.map((_, i) => sites.find(([, slots]) => slots.includes(i % 8))?.[0] ?? '')
}

export function reinforcement(index, wave, row, column, kind) {
  const invasion = biomes[index].raids[wave - 1]
  if (invasion === '-' || kind >= 2 || row < 1) return kind
  const unit = Number(invasion)
  // Healers trail the front line. Fliers sweep across two lanes at once.
  if (unit === 5 && row % 8 === 4 && column < 2) return unit
  if (unit === 4 && (row + (column >> 1)) % 4 === 1) return unit
  if (unit === 6 && (row + column) % 5 === 2) return unit
  if (unit === 7 && (row + column * 2) % 5 === 1) return unit
  if (wave >= 8 && row % 9 === 6 && column < 2) return unit === 5 ? 6 : 5
  return kind
}
