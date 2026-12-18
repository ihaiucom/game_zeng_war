import { convertData } from './data.js'
import { convertMaps } from './maps.js'
import { convertAssets } from './models.js'
import { out } from './assets.js'
import { audit } from './audit.js'

const mode = process.argv[2] || 'all'
if (!['all', 'data', 'maps', 'models', 'png', 'textures', 'audit'].includes(mode))
  throw Error('Expected all/data/maps/models/png/textures/audit')
if (mode === 'all' || mode === 'data') convertData()
if (mode === 'all' || mode === 'maps') await convertMaps()
if (!['maps', 'data', 'audit'].includes(mode)) await convertAssets(mode)
if (mode === 'all' || mode === 'audit') await audit()
console.log('Output', out)
