// 扩展阵容的双版本模型共用原始 ID。资源包只在导出时使用。
import { tmpdir } from 'node:os'
import { join } from 'node:path'
export const extras =
  'hmtm hgry hspt hdhw Hpal Hamg Hmkg Hblm ogru otau orai oshm owyv ospw odoc otbk Obla Otch Ofar Oshd ugho uabo ugar uske ucry umtw unec uban ufro Udre Udea Ulic Ucrl ehpr esen nssn emtg edry edoc edot Emoo Ekee Edem Ewar'.split(
    ' '
  )
export const cacheDir = join(tmpdir(), 'torch-expedition-assets')
export const deaths = {
  hdhw: 'dragonhawk',
  orai: 'raider',
  ospw: 'tauren',
  ufro: 'dragon',
  esen: 'archer',
  Hblm: 'herobloodelf',
  nwld: 'direwolf',
}
