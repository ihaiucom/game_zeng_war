import path from 'node:path'
import fs from 'node:fs'
import viewer from 'mdx-m3-viewer'
import sharp from 'sharp'
import { mapsDir, save, json, decode, scan } from './assets.js'

async function raster(width, height, sample) {
  const pixels = Buffer.alloc(width * height * 3)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      pixels.set(sample(x, height - 1 - y), (y * width + x) * 3)
    }
  return sharp(pixels, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer()
}

async function convert(file) {
  const { w3x } = viewer.parsers
  const map = new w3x.Map()
  map.load(Uint8Array.from(fs.readFileSync(path.join(mapsDir, file))), true)
  const info = map.getMapInformation(),
    strings = map.readStringTable()
  const lookup = (s) => (s?.startsWith('TRIGSTR_') ? strings?.getString(s) || s : s)
  const parse = (name, parser) => {
    const blob = map.get(name)
    if (!blob) return null
    const obj = new parser.File()
    obj.load(blob.arrayBuffer(), info.getBuildVersion())
    return obj
  }
  const terrain = parse('war3map.w3e', w3x.w3e)
  const pathing = parse('war3map.wpm', w3x.wpm)
  const scenery = parse('war3map.doo', w3x.doo)
  const entities = parse('war3mapUnits.doo', w3x.unitsdoo)
  const [w, h] = terrain.mapSize
  if (!w || !h) throw Error('Invalid W3E terrain')
  const base = 'maps/' + file
  const heights = terrain.corners.map((row) => row.map((c) => c.layerHeight - 2 + c.groundHeight))
  const min = Math.min(...heights.map((row) => Math.min(...row)))
  const max = Math.max(...heights.map((row) => Math.max(...row)))
  save(
    base + '.terrain.png',
    await raster(w, h, (x, y) => {
      const level = (heights[y][x] - min) / Math.max(max - min, 1)
      const c = terrain.corners[y][x]
      const val = Math.round(45 + 200 * level)
      return c.water && c.waterHeight > heights[y][x] ? [28, 86, 142] : [val, val, val]
    })
  )
  const layers = ['terrain']
  if (pathing) {
    const [pw, ph] = pathing.size
    save(
      base + '.path.png',
      await raster(pw, ph, (x, y) => {
        const bits = pathing.pathing[y * pw + x]
        return bits & 2 ? [179, 68, 58] : bits & 8 ? [197, 151, 67] : [49, 121, 101]
      })
    )
    layers.push('path')
  }
  const preview = map.get('war3mapMap.blp')
  if (preview) {
    try {
      save(base + '.preview.png', await decode(Buffer.from(preview.arrayBuffer())).png().toBuffer())
      layers.unshift('preview')
    } catch (error) {
      console.warn(file, 'minimap', error.message)
    }
  }
  const summary = {
    file,
    name: lookup(info.name),
    author: lookup(info.author),
    description: lookup(info.description),
    tileset: terrain.tileset,
    tiles: terrain.groundTilesets,
    width: w - 1,
    height: h - 1,
    playable: info.playableSize,
    players: info.players.length,
    units: entities?.units.length || 0,
    doodads: scenery?.doodads.length || 0,
    locations: entities?.units.filter((x) => x.id === 'sloc').map((x) => x.location),
    layers,
  }
  save(base + '.json', json({ summary, info, terrain, pathing, scenery, entities }))
  return summary
}

export async function convertMaps() {
  const maps = [],
    errors = []
  for (const file of scan(mapsDir, /\.(w3x|w3m)$/i)) {
    try {
      maps.push(await convert(file))
    } catch (error) {
      errors.push({ file, error: error.message })
    }
  }
  save('maps.json', json(maps, true))
  save('map-errors.json', json(errors, true))
  console.log('maps', maps.length, errors)
}
