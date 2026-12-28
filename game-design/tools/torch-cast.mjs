// 扩展阵容的双版本模型共用原始 ID。资源包只在导出时使用。
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const hostiles = 'ngnb ngna nfrg nban nowb ncfs nnsw nmsc nsgb ntrg nfel ndqn nba2 ninf nsth'.split(' ')
const allies =
  'hmtm hgry hspt hdhw Hpal Hamg Hmkg Hblm ogru otau orai oshm owyv ospw odoc otbk Obla Otch Ofar Oshd ugho uabo ugar uske ucry umtw unec uban ufro Udre Udea Ulic Ucrl ehpr esen nssn emtg edry edoc edot Emoo Ekee Edem Ewar'.split(
    ' '
  )
const onlyEnemies = process.argv.includes('--hostiles')
export const extras = onlyEnemies ? hostiles : [...allies, ...hostiles]
export const cacheDir = join(tmpdir(), onlyEnemies ? 'torch-expedition-hostiles' : 'torch-expedition-assets')
export const deaths = {
  hdhw: 'dragonhawk',
  orai: 'raider',
  ospw: 'tauren',
  ufro: 'dragon',
  esen: 'archer',
  Hblm: 'herobloodelf',
  nwld: 'direwolf',
}
