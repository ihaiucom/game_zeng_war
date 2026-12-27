import fs from 'node:fs'
import path from 'node:path'
import { read, slash, parseModel, root } from './assets.js'
import { slk, profiles } from './data.js'

export const example =
  process.env.WAR3_TEST_MAP || 'E:/game/War3_1.27/Warcraft III Frozen Throne/Maps/Test/TestMapCliffs.w3x'
export const skirmishMap =
  process.env.WAR3_SKIRMISH_MAP || 'E:/game/War3_1.27/Warcraft III Frozen Throne/Maps/ZF/(2)BootyBay.w3m'
const words = (file) => read(file).toString('utf8').split(/\r?\n/)
const dds = (file) => slash(file) + '.dds'
// Read only the collision flags used by the sandbox. Local path textures
// are uncompressed BGR(A), with the first scanline at the south edge.
export function movementData() {
  const units = {},
    footprints = {},
    visuals = profiles('unit'),
    balance = slk('unitbalance')
  for (const [id, u] of slk('unitdata')) {
    const b = balance.get(id)
    const visual = visuals.get(id)
    units[id] = {
      kind: u.movetp,
      radius: +b?.collision || 0,
      selectionScale: +visual?.legacyscale || +visual?.scale || undefined,
      bounty: Math.round((+b?.bountyplus || 0) + ((+b?.bountydice || 0) * ((+b?.bountysides || 0) + 1)) / 2),
      path: slash(u.pathtex || ''),
      tags: (b?.type || '').toLowerCase(),
    }
  }
  const folder = path.join(root, 'pathtextures')
  if (fs.existsSync(folder))
    for (const file of fs.readdirSync(folder)) {
      if (!/\.tga$/i.test(file)) continue
      const b = read('pathtextures/' + file)
      if (b.length < 18 || b[1] || b[2] !== 2 || ![24, 32].includes(b[16])) continue
      const width = b.readUInt16LE(12),
        height = b.readUInt16LE(14),
        stride = b[16] / 8,
        start = 18 + b[0]
      if (start + width * height * stride > b.length) continue
      const cells = []
      for (let i = 0; i < width * height; i++) {
        const p = start + i * stride
        cells.push((b[p + 2] >= 128 ? 2 : 0) | (b[p + 1] >= 128 ? 4 : 0))
      }
      footprints[slash('pathtextures/' + file)] = { width, height, cells }
    }
  const skillTech = {}
  for (const [id, data] of profiles('ability')) {
    if (!data.requires) continue
    const levels = (data.requiresamount || '').split(',')
    const required = data.requires
      .split(',')
      .map((key, i) => ({ id: key.trim(), level: +levels[i] || 1 }))
      .filter((r) => /^R\w{3}$/.test(r.id))
    if (required.length) skillTech[id] = required
  }
  return { units, footprints, skillTech }
}
export function terrainCatalog(models, textures) {
  const labels = Object.fromEntries(
    ['worldeditstrings', 'worldeditgamestrings'].flatMap((name) =>
      words('_locales/zhcn.w3mod/ui/' + name + '.txt').map((l) => l.split('='))
    )
  )
  const tiles = {},
    cliffs = {},
    sets = {},
    meshes = {}
  const waters = slk('water', 'terrainart')
  for (const l of words('ui/worldeditdata.txt')) {
    const m = l.match(/^([A-Z])=(WESTRING_LOCALE_\w+),([^,]+)/)
    if (!m) continue
    const [, id, label, texture] = m
    const w = waters.get(id + 'Sha')
    if (!w) continue
    const frames = Array.from({ length: +w.numtex }, (_, i) =>
      dds(w.texfile + String(i).padStart(2, '0'))
    ).filter((f) => textures.has(f))
    const colors = ['smin', 'smax', 'dmin', 'dmax'].map((k) =>
      ['r', 'g', 'b', 'a'].map((c) => +w[k + '_' + c] / 255)
    )
    sets[id] = {
      name: labels[label],
      blight: dds(texture),
      tiles: [],
      cliffs: [],
      water: {
        height: +w.height,
        rate: +w.texrate,
        frames,
        colors,
        impassable: w.impassable === '1',
        shoreline: ['shoresfile', 'shoreicfile', 'shoreocfile'].map((k) =>
          slash(w.shoredir + '/' + w[k] + '/' + w[k] + '0.mdx')
        ),
      },
    }
  }
  for (const [id, r] of slk('terrain', 'terrainart')) {
    const file = dds(r.dir + '/' + r.file)
    tiles[id] = {
      file,
      name: labels[r.name] || r.comment || id,
      wide: textures.get(file)?.width > textures.get(file)?.height,
      build: r.buildable === '1',
      walk: r.walkable === '1',
      fly: r.flyable === '1',
    }
    if (sets[id[0]]) sets[id[0]].tiles.push(id)
  }
  for (const [id, r] of slk('clifftypes', 'terrainart')) {
    const file = dds(r.texdir + '/' + r.texfile)
    const override = '_tilesets/' + id[1].toLowerCase() + '.w3mod/' + file
    cliffs[id] = {
      file: textures.has(override) ? override : file,
      name: labels[r.name] || tiles[r.groundtile]?.name || id,
      ground: r.groundtile,
      dir: slash(r.cliffmodeldir),
      ramp: slash(r.rampmodeldir),
    }
    sets[id[1]]?.cliffs.push(id)
  }
  for (const [file, row] of models) {
    const match = file.match(
      /^doodads\/terrain\/((?:city)?cliffs?|(?:city)?clifftrans)\/\1([a-z]{4})(\d+)\.mdx$/
    )
    if (!match || row.error) continue
    const g = parseModel(read(row.file)).geosets[0]
    if (!g) continue
    const key = match[1] + match[2].toUpperCase()
    ;(meshes[key] ??= [])[+match[3]] = {
      vertices: Array.from(g.vertices, (v) => Math.round(v * 128) / 16384),
      normals: Array.from(g.normals, (v) => +v.toFixed(4)),
      uv: Array.from(g.uvSets[0], (v) => +v.toFixed(6)),
      faces: [...g.faces],
    }
  }
  return {
    sets,
    tiles,
    cliffs,
    meshes,
    movement: movementData(),
    skirmish: fs.existsSync(skirmishMap) ? path.basename(skirmishMap) : null,
    example: fs.existsSync(example) ? path.basename(example) : null,
  }
}
