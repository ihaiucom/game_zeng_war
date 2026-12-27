import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import viewer from 'mdx-m3-viewer'
import { root, out, mapsDir } from '../tools/assets.js'
import { example, terrainCatalog } from '../tools/terrain.js'
import { indexFiles } from '../shared/catalog.js'
import { openMap, exportMap } from '../shared/mapFile.js'
import {
  at,
  footprint,
  readTerrain,
  writeTerrain,
  newTerrain,
  makePathing,
  beginStroke,
  strokeTo,
  finishStroke,
  replay,
  rampLayer,
} from '../shared/terrain.js'

const p = viewer.parsers.w3x
const fixture = {
  cliffs: { CLdi: {}, CLgr: {} },
  sets: { L: { tiles: ['Ldrt', 'Lgrs'], cliffs: ['CLdi', 'CLgr'], water: { height: -0.7 } } },
  tiles: { Ldrt: { walk: true, build: true, fly: true }, Lgrs: { walk: true, build: false, fly: true } },
}
function blank() {
  const m = newTerrain(fixture, 'L', 32, 32)
  m.pathing = makePathing(m, fixture)
  return m
}
function stroke(m, b, x = 16, y = 16, x2 = x, y2 = y) {
  const s = beginStroke(m, { size: 1, strength: 80, cliffType: 0, ...b }, x, y)
  strokeTo(m, s, x, y)
  if (x2 !== x || y2 !== y) strokeTo(m, s, x2, y2)
  return finishStroke(m, s, fixture)
}
function parse(bytes) {
  const map = new p.Map()
  map.load(bytes, true)
  return map
}
const member = (map, key) => new Uint8Array(map.get(key).arrayBuffer())

test('W3E preserves packed water, boundary, variation, cliff and ramp bits', () => {
  const m = blank()
  Object.assign(m.points.at(-1), {
    w: -0.25,
    z: 1.25,
    edge: 16384,
    water: true,
    ramp: true,
    boundary: true,
    blight: true,
    tile: 1,
    variation: 11,
    cv: 6,
    cliff: 1,
    layer: 4,
  })
  const bytes = writeTerrain(m)
  assert.deepEqual(Array.from(bytes.slice(-7)), [128, 34, 128, 95, 241, 203, 20])
  assert.deepEqual(readTerrain(bytes).points, m.points)
  assert.throws(() => readTerrain(bytes.slice(1)))
  assert.throws(() => readTerrain(bytes.slice(0, -1)))
})

test('blight and its removal preserve texture, variant and manual path flags', () => {
  const m = blank(),
    i = 16 * 4 * (m.width * 4 + 1)
  stroke(m, { paint: 1, variation: 7 })
  assert.equal(m.pathing[i], 72)
  stroke(m, { path: 'ground', block: true })
  stroke(m, { path: 'air', block: true })
  assert.equal(m.pathing[i], 78)
  stroke(m, { paint: 'blight' })
  assert.equal(m.pathing[i], 110)
  stroke(m, { paint: 'clean' })
  assert.equal(m.pathing[i], 78)
  assert.equal(at(m, 16, 16).tile, 1)
  assert.equal(at(m, 16, 16).variation, 7)
  stroke(m, { paint: 'boundary' })
  assert.equal(m.pathing[i], 206)
  stroke(m, { paint: 'open' })
  assert.equal(at(m, 16, 16).boundary, false)
})

test('one drag interpolates stamps, raises once, then undoes and redoes W3E and WPM together', () => {
  const m = blank(),
    before = writeTerrain(m),
    paths = m.pathing.slice()
  const edit = stroke(m, { cliff: 'up2', size: 3, cliffType: 1 }, 8, 16, 23, 16)
  for (let x = 8; x <= 23; x++) assert.equal(at(m, x, 16).layer, 4)
  const done = writeTerrain(m),
    next = m.pathing.slice()
  assert.notDeepEqual(next, paths)
  replay(m, edit, false)
  assert.deepEqual(writeTerrain(m), before)
  assert.deepEqual(m.pathing, paths)
  replay(m, edit, true)
  assert.deepEqual(writeTerrain(m), done)
  assert.deepEqual(m.pathing, next)
  stroke(m, { cliff: 'ramp', size: 3 }, 16, 14)
  assert.equal(rampLayer(m, 16, 14), 3)
  stroke(m, { cliff: 'unramp', size: 3 }, 16, 14)
  assert.equal(rampLayer(m, 16, 14), 2)
})

test('shallow and deep water share a level and have distinct movement rules', () => {
  const m = blank(),
    i = 16 * 4 * (m.width * 4 + 1)
  stroke(m, { cliff: 'up', size: 8 })
  stroke(m, { cliff: 'shallow', size: 5 })
  assert.equal(at(m, 16, 16).w, 1)
  assert.equal(m.pathing[i], 8)
  stroke(m, { cliff: 'deep', size: 3 })
  assert.equal(at(m, 16, 16).w, 1)
  assert.equal(at(m, 16, 16).layer, 1)
  assert.equal(m.pathing[i], 10)
  stroke(m, { cliff: 'dry', size: 5 })
  assert.equal(at(m, 16, 16).water, false)
  assert.equal(m.pathing[i], 64)
})

test('height brushes support masks, plateau, smoothing and combined paint', () => {
  const m = blank()
  assert.equal(footprint(m, 16, 16, { size: 8, square: true }).samples.length, 64)
  assert.ok(footprint(m, 16, 16, { size: 8 }).samples.length < 64)
  stroke(m, { paint: 'blight', sculpt: 'raise' })
  const peak = at(m, 16, 16).z
  assert.ok(peak > 0 && at(m, 16, 16).blight)
  stroke(m, { sculpt: 'plateau' }, 16, 16, 19, 16)
  assert.equal(at(m, 19, 16).z, peak)
  stroke(m, { sculpt: 'smooth' })
  assert.ok(at(m, 16, 16).z < peak)
  stroke(m, { sculpt: 'lower' })
  assert.ok(at(m, 16, 16).z < 0)
})

test('new W3X reopens with player, minimap, script and editable terrain', () => {
  const terrain = blank(),
    name = '海岸.w3x'
  const rgba = new Uint8Array(256 * 256 * 4).fill(255)
  const bytes = exportMap(p, { name, terrain }, rgba),
    map = parse(bytes)
  assert.equal(map.getMapInformation().name, '海岸')
  assert.equal(map.getMapInformation().players.length, 1)
  const units = new p.unitsdoo.File()
  units.load(member(map, 'war3mapUnits.doo'), 127)
  assert.equal(units.units[0].id, 'sloc')
  const blp = new viewer.parsers.blp.Image()
  blp.load(member(map, 'war3mapMap.blp'))
  assert.equal(blp.getMipmap(0).width, 256)
  assert.equal(blp.getMipmap(8).width, 1)
  const doc = openMap(p, bytes, fixture, name)
  stroke(doc.terrain, { sculpt: 'raise', paint: 'blight' })
  const saved = exportMap(p, doc, rgba)
  const again = openMap(p, saved, fixture, name)
  assert.deepEqual(again.terrain, doc.terrain)
  for (const ext of ['w3i', 'j', 'wtg', 'wct', 'doo', 'Units.doo']) {
    const key = 'war3map' + (ext === 'Units.doo' ? '' : '.') + ext
    assert.deepEqual(member(parse(saved), key), member(map, key))
  }
})

const local =
  fs.existsSync(path.join(root, 'terrainart/terrain.slk')) &&
  ['models', 'textures', 'maps'].every((key) => fs.existsSync(path.join(out, key + '.json')))
test('local classic tilesets and available original maps round-trip', { skip: !local }, () => {
  const load = (key) => JSON.parse(fs.readFileSync(path.join(out, key + '.json')))
  const catalog = terrainCatalog(indexFiles(load('models')), indexFiles(load('textures')))
  assert.equal(Object.keys(catalog.sets).length, 18)
  for (const [id, set] of Object.entries(catalog.sets)) {
    assert.ok(set.water.frames.length && set.blight && set.cliffs.length)
    const terrain = newTerrain(catalog, id, 32, 32, 2, 2)
    terrain.pathing = makePathing(terrain, catalog)
    const saved = exportMap(p, { name: 'Test.w3x', terrain })
    assert.deepEqual(openMap(p, saved, catalog, 'Test.w3x').terrain, terrain)
  }
  const files = [example, ...load('maps').map((r) => path.join(mapsDir, r.file))]
  for (const file of files.filter((f) => fs.existsSync(f))) {
    const original = new Uint8Array(fs.readFileSync(file)),
      map = parse(original)
    const doc = openMap(p, original, catalog, path.basename(file))
    assert.deepEqual(writeTerrain(doc.terrain), member(map, 'war3map.w3e'))
    if (
      file === example &&
      path.basename(file) === 'TestMapCliffs.w3x' &&
      doc.terrain.width === 32 &&
      doc.terrain.tileset === 'V'
    ) {
      assert.deepEqual(makePathing(doc.terrain, catalog), doc.terrain.pathing)
    }
    const saved = parse(exportMap(p, doc))
    for (const key of ['war3map.w3e', 'war3map.wpm', 'war3mapUnits.doo', 'war3map.doo', 'war3map.j']) {
      if (map.get(key)) assert.deepEqual(member(saved, key), member(map, key))
    }
  }
})
