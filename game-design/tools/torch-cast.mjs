// 扩展阵容的双版本模型共用原始 ID。资源包只在导出时使用。
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const hostiles = 'ngnb ngna nfrg nban nowb ncfs nnsw nmsc nsgb ntrg nfel ndqn nba2 ninf nsth'.split(' ')
const allies =
  'hmtm hgry hspt hdhw Hpal Hamg Hmkg Hblm ogru otau orai oshm owyv ospw odoc otbk Obla Otch Ofar Oshd ugho uabo ugar uske ucry umtw unec uban ufro Udre Udea Ulic Ucrl ehpr esen nssn emtg edry edoc edot Emoo Ekee Edem Ewar'.split(
    ' '
  )
const onlyEnemies = process.argv.includes('--hostiles')
const single = process.argv.find((s) => s.startsWith('--unit='))?.slice(7)
export const extras = (onlyEnemies ? hostiles : [...allies, ...hostiles]).filter(
  (k) => !single || k === single
)
if (!extras.length) throw Error('找不到远征单位')
export const meshes = extras.includes('ugar') ? [...extras, 'ugrm'] : extras
export const cacheDir = join(
  tmpdir(),
  single ? 'torch-unit-' + single : onlyEnemies ? 'torch-expedition-hostiles' : 'torch-expedition-assets'
)
// 狂战士和猎头者共用文件，只有 Alternate 同时显示双矛与对应挂点。
export function selectForm(m, key, sd) {
  if (!['ugar', 'ugrm', 'otbk'].includes(key)) return
  if (key !== 'ugar') m.sequences = m.sequences.filter((s) => /alternate/i.test(s.name))
  // 经典双矛的武器骨骼以 Weapon Ref 为父节点，必须保留这一级变换。
  if (key === 'otbk' && sd) m.helpers.push(...m.attachments)
  if (sd) return // 经典模型由 classic() 在所选待机动作起点过滤网格。
  const start = m.sequences.find((s) => /^stand/i.test(s.name)).interval[0]
  m.geosets = m.geosets.filter((g, i) => {
    const track = m.geosetAnimations.find((a) => a.geosetId === i)?.animations.find((a) => a.name === 'KGAO')
    const frame = track?.frames.findIndex((t) => t === start)
    return !(frame >= 0 && track.values[frame][0] < 0.01)
  })
}
export const deaths = {
  hdhw: 'dragonhawk',
  orai: 'raider',
  ospw: 'tauren',
  ufro: 'dragon',
  esen: 'archer',
  Hblm: 'herobloodelf',
  nwld: 'direwolf',
}
