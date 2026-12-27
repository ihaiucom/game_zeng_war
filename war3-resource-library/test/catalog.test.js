import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import viewer from 'mdx-m3-viewer'
import sharp from 'sharp'
import { indexFiles, resolveTexture, armorFactor, statsAt, blizzardPlan } from '../shared/catalog.js'
import { read, normalize, parseModel, decode, root, out } from '../tools/assets.js'
import { splitLevels } from '../tools/data.js'
import { demoTarget } from '../web/demo.js'
import { viewerResource } from '../web/viewerResource.js'

test('SPN death events resolve their model, never a placeholder texture', () => {
  const moon = 'objects/spawnmodels/nightelf/nightelfblood/nightelfbloodmoonpriestess.mdx'
  const wyvern = 'objects/spawnmodels/orc/orcblood/ordbloodriderlesswyvernrider.mdx'
  const db = {
    modelIndex: indexFiles([moon, wyvern, '_hd.w3mod/' + wyvern].map((file) => ({ file }))),
    textureIndex: indexFiles([{ file: 'textures/missing.dds', format: 'DXT1', width: 4, height: 4 }]),
  }
  const nbmp = 'Objects\\Spawnmodels\\NightElf\\NightElfBlood\\NightElfBloodHeroMoonPriestess.mdl'
  const obwv = 'Objects\\Spawnmodels\\Orc\\Orcblood\\OrcBloodRiderlessWyvernRider.mdx'
  assert.equal(viewerResource(db, nbmp), '/model/' + moon)
  assert.equal(viewerResource(db, obwv), '/model/' + wyvern)
  assert.equal(viewerResource(db, obwv, '', true), '/model/_hd.w3mod/' + wyvern)
  assert.equal(viewerResource(db, 'missing.mdx'), undefined)
  assert.equal(viewerResource(db, 'missing.mdl '), undefined)
  assert.equal(viewerResource(db, ''), undefined)
  assert.equal(viewerResource(db, 'INIT'), undefined)
  assert.equal(viewerResource(db, 'Textures\\Missing.blp'), '/raw/textures/missing.dds')
  assert.equal(viewerResource(db, 'Splats\\SpawnData.slk'), '/support/splats/spawndata.slk')
})

test('quoted level text retains commas in rawcode references', () => {
  assert.deepEqual(splitLevels('"伤害<AHtb,DataA1>","伤害<AHtb,DataA2>"'), [
    '伤害<AHtb,DataA1>',
    '伤害<AHtb,DataA2>',
  ])
  assert.deepEqual(splitLevels('提高<AHab,DataA1,%>%'), ['提高<AHab,DataA1,%>%'])
})

test('armor follows both branches of the Warsmash defense formula', () => {
  assert.equal(armorFactor(0, 0.06), 1)
  assert.equal(armorFactor(10, 0.06), 0.625)
  assert.ok(Math.abs(armorFactor(-2, 0.06) - 1.1164) < 1e-9)
})

test('case-insensitive texture resolution respects variants and ambiguity', () => {
  const files = [
    'textures/glow.dds',
    '_hd.w3mod/textures/glow.dds',
    '_hd.w3mod/_teen.w3mod/textures/glow.dds',
    'a/b/c.dds',
    'a/y/c.dds',
    '_hd.w3mod/replaceabletextures/cliff/cliff1_normal.dds',
  ]
  const index = indexFiles(files.map((file) => ({ file })))
  assert.equal(resolveTexture(index, 'Textures\\Glow.blp').file, files[0])
  assert.equal(resolveTexture(index, 'TEXTURES/GLOW.TIF', true).file, files[1])
  assert.equal(resolveTexture(index, 'textures/glow.tif', true, '_hd.w3mod/_teen.w3mod/a.mdx').file, files[2])
  assert.equal(resolveTexture(index, 'Doodads/Terrain/Cliffs/Cliff1_Normal.tif', true).file, files[5])
  assert.equal(resolveTexture(index, 'missing/c.tif'), undefined)
  assert.equal(resolveTexture(index, 'missing/c.tif', false, 'a/y/m.mdx').file, files[4])
})

test('an MDX 900 short layer is expanded once, without changing its track', () => {
  const bytes = Buffer.alloc(24 + 100 + 52)
  bytes.write('MDLXVERS')
  bytes.writeUInt32LE(4, 8)
  bytes.writeUInt32LE(900, 12)
  bytes.write('MTLS', 16)
  bytes.writeUInt32LE(152, 20)
  bytes.writeUInt32LE(152, 24)
  bytes.write('LAYS', 116)
  bytes.writeUInt32LE(1, 120)
  bytes.writeUInt32LE(52, 124)
  bytes.write('KMTA', 156)
  const expanded = normalize(bytes)
  assert.equal(expanded.length, bytes.length + 20)
  assert.equal(expanded.readUInt32LE(12), 1000)
  assert.equal(expanded.readUInt32LE(20), 172)
  assert.equal(expanded.readUInt32LE(24), 172)
  assert.equal(expanded.readUInt32LE(124), 72)
  assert.equal(expanded.readFloatLE(156), 1)
  assert.deepEqual(expanded.subarray(176), bytes.subarray(156))
  assert.deepEqual(normalize(expanded), expanded)
  assert.throws(() => normalize(bytes.subarray(0, -1)), /Truncated/)
})

const hasSource = fs.existsSync(path.join(root, 'units/human/footman/footman.mdx'))
const hasLibrary = fs.existsSync(path.join(out, 'coverage.json'))
const load = (name) => JSON.parse(fs.readFileSync(path.join(out, name + '.json')))
test(
  'real footman, HD hero and spell models retain animation and particles in MDL',
  { skip: !hasSource },
  () => {
    for (const file of [
      'units/human/footman/footman.mdx',
      '_hd.w3mod/units/human/heroarchmage/heroarchmage.mdx',
      'abilities/spells/human/blizzard/blizzardtarget.mdx',
    ]) {
      const m = parseModel(read(file))
      const restored = new viewer.parsers.mdlx.Model()
      restored.load(m.saveMdl())
      assert.deepEqual(
        restored.sequences.map((s) => [s.name, ...s.interval]),
        m.sequences.map((s) => [s.name, ...s.interval])
      )
      assert.ok(m.sequences.length > 0)
      assert.equal(restored.particleEmitters2.length, m.particleEmitters2.length)
      assert.equal(restored.geosets.length, m.geosets.length)
    }
  }
)

test(
  'DDS, BC5, BC1 sRGB, odd shadow masks and BLP produce PNG at source size',
  { skip: !hasSource || !hasLibrary },
  async () => {
    const rows = load('textures')
    const sample = ['DXT1', 'DXT5', 'ATI2', 'DX10-72', 'BLP'].map((format) =>
      rows.find((t) => t.format === format)
    )
    sample.push(rows.find((t) => t.width % 4))
    for (const row of sample.filter(Boolean)) {
      const img = decode(read(row.file))
      const meta = await sharp(await img.png().toBuffer()).metadata()
      assert.deepEqual([meta.width, meta.height], [row.width, row.height])
    }
  }
)

test('local rawcodes, hero progression and bidirectional skill links', { skip: !hasLibrary }, () => {
  const units = load('units'),
    skills = load('skills'),
    c = load('mechanics')
  const unit = new Map(units.map((u) => [u.id, u])),
    skill = new Map(skills.map((s) => [s.id, s]))
  assert.equal(unit.size, units.length)
  assert.equal(skill.size, skills.length)
  assert.equal(unit.get('hfoo').name, '步兵')
  assert.ok(unit.get('hfoo').abilities.includes('Adef'))
  assert.equal(statsAt(unit.get('Hamg'), 1, c).hp, 450)
  assert.equal(statsAt(unit.get('Hamg'), 2, c).manan, 330)
  assert.equal(statsAt(unit.get('Hamg'), 10, c).str, 30)
  assert.equal(skill.get('AHtb').fields.dataa, '伤害')
  assert.equal(skill.get('AHtb').levels[0].data.dataa, 100)
  assert.match(skill.get('AHtb').levels[0].description, /100点伤害/)
  for (const s of skills)
    for (const id of s.owners) {
      const u = unit.get(id)
      assert.ok([...u.learn, ...u.abilities, ...u.auto].includes(s.id))
    }
  const report = load('coverage')
  assert.deepEqual(report.issues.effects, [])
  assert.deepEqual(report.issues.icons, [])
  assert.equal(report.summary.failedModels, 0)
  assert.equal(report.summary.failedMaps, 0)
})

test('Blizzard wave timing and damage cap', { skip: !hasLibrary }, () => {
  const blizzard = load('skills').find((s) => s.id === 'AHbz')
  const plan = blizzardPlan(blizzard.levels[2])
  assert.equal(plan.waves, 10)
  assert.equal(plan.count, 10)
  assert.equal(plan.period, 1.8)
  assert.equal(plan.damage(10, false), 25)
  assert.equal(plan.damage(10, true), 12.5)
  const rain = load('skills').find((s) => s.id === 'ACrf')
  assert.equal(blizzardPlan(rain.levels[0]).damage(10, false), 25)
})

test('numbered attachment points, self buffs and friendly spell targets', { skip: !hasLibrary }, () => {
  const skills = new Map(load('skills').map((s) => [s.id, s]))
  const sockets = (id) =>
    skills
      .get(id)
      .levels[0].effects.filter((e) => e.role === '目标')
      .map((e) => e.attach)
  const mode = (id) => demoTarget(skills.get(id), skills.get(id).levels[0])
  assert.deepEqual(sockets('AUts'), ['chest,left', 'chest,right', 'chest,mount,left', 'chest,mount,right'])
  assert.deepEqual(sockets('Ablo'), ['hand,left', 'hand,right'])
  assert.deepEqual(sockets('Asph'), ['sprite,first', 'sprite,second', 'sprite,third'])
  assert.ok(mode('AUts').self && mode('AUts').passive)
  assert.ok(mode('ANms').self)
  assert.ok(mode('Ablo').friendly)
  assert.equal(mode('AEer').self, false)
})

test('W3E and WPM dimensions and all exported preview layers agree', { skip: !hasLibrary }, () => {
  const maps = load('maps')
  assert.ok(maps.length)
  for (const map of maps) {
    const { terrain, pathing, entities } = load('maps/' + map.file)
    assert.deepEqual(terrain.mapSize, [map.width + 1, map.height + 1])
    assert.equal(terrain.corners[0].length, map.width + 1)
    if (pathing) assert.equal(pathing.pathing.length, pathing.size[0] * pathing.size[1])
    assert.equal(entities?.units.length || 0, map.units)
    for (const layer of map.layers) {
      const file = fs.readFileSync(path.join(out, 'maps/' + map.file + '.' + layer + '.png'))
      assert.equal(file.toString('ascii', 1, 4), 'PNG')
    }
  }
})
