import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import {
  parseModel,
  read,
  decode,
  slash,
  root,
  out,
  hd,
  scan,
} from '../../war3-resource-library/tools/assets.js'
import { bake } from './poses.mjs'
import { classic } from './classic.mjs'
import { makeBundle } from './bundle.mjs'
import { resizeUnitOrm } from './unit-orm.mjs'
import { roster } from '../src/chess/data.js'
const expedition = process.argv.includes('--torch') ? await import('../../game-design/tools/torch-cast.mjs') : null
const chess = !!expedition || process.argv.includes('--chess')
const mobile = process.argv.includes('--mobile')
const elements = process.argv.includes('--elements')
const files = {}
const dir = expedition?.cacheDir ?? path.resolve(import.meta.dirname, '../assets')
fs.mkdirSync(dir, { recursive: true })
const list = (type) => JSON.parse(fs.readFileSync(path.join(out, type + '.json'))).map((m) => m.file)
const models = list('models'),
  textures = new Set(list('textures'))
function write(name, b) {
  if (mobile || elements || chess) files[name] = Buffer.from(b)
  else fs.writeFileSync(path.join(dir, name), b)
}
const manifest = { models: {}, materials: [], sounds: {}, icons: [] }
// Reforged renamed several props. Use their classic counterparts in the mobile bundle.
const classicPaths = {
  grass: 'doodads/lordaeronsummer/plants/grasstuft/grasstuft0.mdx',
  brazier: 'doodads/ruins/props/brazier/brazier0.mdx',
  banner: 'doodads/lordaeronsummer/props/bannerhuman/bannerhuman0.mdx',
  bridge: 'doodads/terrain/citybridgesmall0/citybridgesmall0.mdx',
  lion: 'doodads/cityscape/props/knightstatuea/knightstatuea.mdx',
}
// Relative sizes keep footprints, projectile origins and attached light sources aligned
// with the level designer's HD coordinates. Static meshes have different origins in SD.
const classicScale = {
  bow: 1.23,
  gun: 1.13,
  mage: 0.89,
  ranger: 0.98,
  skeleton: 0.94,
  wolf: 0.87,
  heavy: 0.94,
  lord: 1.13,
  keep: 1.06,
  gate: 1.05,
  rock: 0.64,
  crystal: 0.7,
  tree: 1.11,
  pine: 1.27,
  oak: 0.96,
  grass: 1.18,
  brazier: 0.61,
  banner: 0.72,
  bridge: 1.08,
  bush: 0.73,
  lily: 1,
  lion: 0.61,
  lamp: 1.23,
  doctor: 0.96,
  priest: 0.94,
  brute: 1.2,
  breaker: 0.81,
  harpy: 1.35,
  healer: 1.06,
  shield: 1,
  shade: 0.88,
}
const selection = {
  bow: ['highelfarcher', 'tower', 0],
  gun: ['rifleman', 'tower', 0],
  mage: ['sorceress', 'tower', 0],
  ranger: ['assassin', 'tower', 0],
  skeleton: ['skeleton', 'mob', 3],
  wolf: ['direwolf', 'mob', 3],
  heavy: ['ghoul', 'mob', 3],
  lord: ['rockgolem', 'mob', 1],
  keep: ['elvenguardmagictower'],
  gate: ['waygate'],
  rock: ['lords_rock0', null, 2],
  crystal: ['icecrown_crystal0'],
  tree: ['lordaerontree0'],
  pine: ['northrendtree0'],
  oak: ['ashentree1'],
  grass: ['grass0', null, 2],
  ice: ['frostbolt', 'fx'],
  nova: ['frostnova', 'fx'],
  bomb: ['cannontowermissile', 'fx'],
  brazier: ['brazier0'],
  banner: ['highelfcreststandingbanners'],
  bridge: ['elvenbridgesmall0'],
  bush: ['ruins_shrub0'],
  lily: ['lilypad1'],
  lion: ['lionstatue'],
  lamp: ['lanternpost0'],
  doctor: ['witchdoctor', 'tower', 2],
  priest: ['priest', 'tower', 2],
  brute: ['tauren', 'tower', 2],
  breaker: ['bloodelfspellthief', 'tower', 2],
  harpy: ['harpy', 'mob', 3],
  healer: ['necromancer', 'mob', 3],
  shield: ['footman', 'mob', 3],
  shade: ['banshee', 'mob', 3],
}
if (expedition) {
  const units = JSON.parse(fs.readFileSync(path.join(out, 'units.json')))
  for (const key of Object.keys(selection)) delete selection[key]
  for (const key of expedition.meshes) {
    const unit = units.find(u => u.id === key)
    selection[key] = [path.basename(unit.model, '.mdx'), 'actor', 2]
    classicPaths[key] = unit.model
  }
} else if (chess) {
  const units = JSON.parse(fs.readFileSync(path.join(out, 'units.json')))
  const skills = JSON.parse(fs.readFileSync(path.join(out, 'skills.json')))
  selection.column = ['city_columnsingle']
  selection.arch = ['ruinsarchway0_0']
  selection.flowers = ['ruins_flower0']
  for (const key of Object.keys(selection))
    if (
      ![
        'tree',
        'pine',
        'rock',
        'crystal',
        'brazier',
        'banner',
        'nova',
        'ice',
        'column',
        'arch',
        'flowers',
        'bush',
        'lion',
        'grass',
        'gate',
      ].includes(key)
    )
      delete selection[key]
  const sheet = []
  const size = 192
  for (const [i, piece] of roster.entries()) {
    const unit = units.find((u) => u.id === piece.id)
    const skill = skills.find((s) => s.id === piece.skill)
    selection[piece.id] = [path.basename(unit.model, '.mdx'), 'actor', 2]
    classicPaths[piece.id] = unit.model
    for (const [j, icon] of [unit.icon, skill.icon].entries()) {
      const file = textures.has(hd + icon) ? hd + icon : icon
      manifest.icons.push(file)
      if (!mobile) {
        const index = i + j * 24
        sheet.push({
          input: await decode(read(file)).resize(size, size).png().toBuffer(),
          left: (index % 8) * size,
          top: Math.floor(index / 8) * size,
        })
      }
    }
  }
  if (!mobile)
    await sharp({ create: { width: size * 8, height: size * 6, channels: 3, background: '#091729' } })
      .composite(sheet)
      .webp({ quality: 91 })
      .toFile(path.join(dir, 'chess.webp'))
  if (process.argv.includes('--icons-only')) process.exit(0)
} else if (elements) {
  for (const k of ['gun', 'ranger', 'doctor', 'breaker', 'keep', 'lily', 'bridge', 'bush', 'lamp', 'harpy'])
    delete selection[k]
  for (const def of Object.values(selection)) if (['tower', 'mob'].includes(def[1])) def[1] = 'actor'
}
function material(paths) {
  const file = paths[0]
  if (!textures.has(file)) throw Error('Missing diffuse ' + file)
  let id = manifest.materials.findIndex((m) => m[0] === file && !!m[3] === !!paths[3])
  if (id < 0) {
    id = manifest.materials.length
    manifest.materials.push(paths)
  }
  return id
}
function family(prefix) {
  return ['diffuse', 'normal', 'orm'].map((k) => hd + prefix + '_' + k + '.dds')
}
const replacements = {
  tree: 'lordaerontree/lordaeronsummertree',
  pine: 'northrendtree/northtree',
  oak: 'ashenvaletree/ashentree',
}
for (const name of [
  'lordaeronsummer/lords_grass',
  'village/village_cobblepath',
  'lordaeronsummer/lords_dirt',
  'ashenvale/ashen_rock',
])
  material(family('terrainart/' + name))
const vertices = [],
  indices = [],
  poses = []
let offset = 0,
  base = 0
for (const [key, [name, motion, lod = 0]] of Object.entries(selection)) {
  let file = models.find(
    (f) =>
      f.startsWith(hd) && !f.includes('teen') && !f.includes('/voljin/') && f.endsWith('/' + name + '.mdx')
  )
  if(expedition)file = models.includes(hd + classicPaths[key]) ? hd + classicPaths[key] : undefined
  const sd = (mobile || (expedition && !file)) && motion !== 'fx'
  if (sd) file = classicPaths[key] ?? file.slice(hd.length)
  const m = parseModel(read(file))
  expedition?.selectForm(m, key, sd)
  const { clips, count, data } = sd ? classic(m, motion) : bake(m, motion)
  // Static arch spans more than 512 units. Fit it in packed model space.
  if (key === 'arch') {
    for (const g of m.geosets) for (let i = 0; i < g.vertices.length; i++) g.vertices[i] *= 0.5
    for (let i = 12; i < data.length; i += 16) for (let k = 0; k < 3; k++) data[i + k] *= 0.5
  }
  const index = indices.length
  const min = [Infinity, Infinity, Infinity],
    max = min.map((x) => -x)
  const level = Math.min(lod, Math.max(...m.geosets.map((g) => g.lod)))
  for (const g of m.geosets) {
    if (
      g.lod !== level ||
      /death|stump|organs|corpse|skeleton_geo|wood_geo|arrow_geo|decay|guts/i.test(g.lodName)
    )
      continue
    const layers = m.materials[g.materialId].layers
    const teamLayer = sd && m.textures[layers[0].textureId].replaceableId === 1
    const paths = sd
      ? [slash(m.textures[layers.at(-1).textureId].path).replace(/\.[^.]*$/, '.dds'), null, null, teamLayer]
      : layers.slice(0, 3).map((l) => hd + slash(m.textures[l.textureId].path).replace(/\.[^.]*$/, '.dds'))
    if (sd && key === 'bridge') paths[0] = 'textures/city_cliffsquaretiles.dds'
    if (sd && replacements[key]) paths[0] = 'replaceabletextures/' + replacements[key] + '.dds'
    const id = material(!sd && replacements[key] ? family('replaceabletextures/' + replacements[key]) : paths)
    const n = g.vertices.length / 3
    // The shaman uses repeating UVs up to 4.56. Translate the whole island by
    // a full tile to preserve interpolation inside the signed packed range.
    if (chess && key === 'oshm' && !sd) for (let i = 0; i < g.uvSets[0].length; i++) g.uvSets[0][i] -= 1
    if (expedition) {
      for (const axis of [0, 1]) {
        const uv = g.uvSets[0]
        let low = Infinity, high = -Infinity
        for (let i = axis; i < uv.length; i += 2) {
          low = Math.min(low, uv[i])
          high = Math.max(high, uv[i])
        }
        if (low >= -4 && high < 3.9999) continue
        const shift = Math.round((low + high) / 2)
        console.log('UV tile', key, low, high, shift)
        for (let i = axis; i < uv.length; i += 2) uv[i] -= shift
      }
    }
    if (!g.skin.length) throw Error('Missing skin ' + key)
    for (let i = 0; i < n; i++) {
      const p = g.vertices.subarray(i * 3, i * 3 + 3)
      const joint = g.skin.subarray(i * 8, i * 8 + 4)
      const weight = g.skin.subarray(i * 8 + 4, i * 8 + 8)
      const v = [0, 0, 0]
      for (let j = 0; j < 4; j++)
        if (weight[j]) {
          const o = 16 * joint[j]
          for (let k = 0; k < 3; k++)
            v[k] +=
              ((data[o + k] * p[0] + data[o + 4 + k] * p[1] + data[o + 8 + k] * p[2] + data[o + 12 + k]) *
                weight[j]) /
              255
        }
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], v[k])
        max[k] = Math.max(max[k], v[k])
      }
      vertices.push(
        ...p,
        ...g.normals.subarray(i * 3, i * 3 + 3),
        ...g.uvSets[0].subarray(i * 2, i * 2 + 2),
        ...(g.tangents.length ? g.tangents.subarray(i * 4, i * 4 + 4) : [1, 0, 0, 1]),
        ...joint,
        ...Array.from(weight, (w) => w / 255),
        id
      )
    }
    for (const f of g.faces) indices.push(f + base)
    base += n
  }
  if (indices.length === index || !Number.isFinite(max[0])) throw Error('Empty ' + key)
  const size = min.map((x, i) => max[i] - x)
  manifest.models[key] = {
    file,
    ...(expedition && sd ? {classic:true}:{}),
    ...(sd
      ? { scale: classicScale[key], lift: { lily: -7, heavy: 5, tree: -3, pine: -3, oak: -3 }[key] ?? 0 }
      : {}),
    index,
    length: indices.length - index,
    offset,
    count,
    clips,
    min,
    max,
    size,
  }
  poses.push(Buffer.from(data.buffer))
  offset += data.length / 16
  console.log(
    key,
    Math.round((indices.length - index) / 3),
    min.map(Math.round).join(','),
    max.map(Math.round).join(',')
  )
}
// Beveled stone plinths share the material array, depth pass and batching of MDX instances.
const plinthStart = indices.length
const profile = [
  [33, -4],
  [33, 1],
  [32, 3],
  [30, 3.8],
  [30, 6.4],
  [32, 7.6],
  [32, 9],
  [30, 10],
  [0.01, 10],
]
for (let band = 0; band < profile.length - 1; band++) {
  const [r, z] = profile[band],
    [R, Z] = profile[band + 1]
  const len = Math.hypot(Z - z, r - R)
  for (let i = 0; i < 32; i++) {
    for (const [radius, h, n] of [
      [r, z, i],
      [r, z, i + 1],
      [R, Z, i],
      [R, Z, i + 1],
    ]) {
      const a = (n * Math.PI) / 16,
        c = Math.cos(a),
        s = Math.sin(a)
      vertices.push(
        c * radius,
        s * radius,
        h,
        (c * (Z - z)) / len,
        (s * (Z - z)) / len,
        (r - R) / len,
        0.12 + (c * radius) / 310,
        0.12 + (s * radius) / 310,
        -s,
        c,
        0,
        1,
        0,
        0,
        0,
        0,
        1,
        0,
        0,
        0,
        1
      )
    }
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
    base += 4
  }
}
manifest.models.plinth = {
  index: plinthStart,
  length: indices.length - plinthStart,
  count: 1,
  offset,
  clips: { stand: { offset: 0, duration: 1000, samples: 1 } },
}
poses.push(Buffer.from(new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).buffer))
write('vertices.bin', Buffer.from(new Float32Array(vertices).buffer))
write('indices.bin', Buffer.from(new Uint32Array(indices).buffer))
write('poses.bin', Buffer.concat(poses))

// Bake AO into the diffuse color, pack tangent normal XY, roughness and team mask together.
const side = mobile ? 256 : 512
function channel(file, unitOrm = false) {
  if (!textures.has(file)) return null
  const image = decode(read(file))
  if (unitOrm) return resizeUnitOrm(image, side)
  return image.resize(side, side, { fit: 'fill' }).ensureAlpha().raw().toBuffer()
}
async function packTexture([color, normal, orm, teamLayer], id) {
  const unit = color.startsWith(hd + 'units/')
  const [rgb, n, r] = await Promise.all([channel(color), channel(normal), channel(orm, unit)])
  const detail = Buffer.alloc(rgb.length)
  const team = !!r && r.some((v, i) => i % 4 === 3 && v < 248)
  for (let i = 0; i < rgb.length; i += 4) {
    if (teamLayer) {
      const a = rgb[i + 3] / 255
      for (let k = 0; k < 3; k++) rgb[i + k] = Math.round(rgb[i + k] * a + 188 * (1 - a))
      rgb[i + 3] = 255
      detail[i] = detail[i + 1] = 128
      detail[i + 2] = Math.round(255 * (1 - a))
      detail[i + 3] = 160
      continue
    }
    const shade = r?.[i] == null ? 1 : 0.48 + (0.52 * r[i]) / 255
    for (let c = 0; c < 3; c++) rgb[i + c] = Math.round(rgb[i + c] * shade)
    detail[i] = n?.[i] ?? 128
    detail[i + 1] = n?.[i + 1] ?? 128
    detail[i + 2] = team ? r[i + 3] : 0
    detail[i + 3] = Math.max(8, r?.[i + 1] ?? 180)
  }
  const raw = { width: side, height: side, channels: 4 }
  write('c' + id + '.webp', await sharp(rgb, { raw }).webp({ quality: 91 }).toBuffer())
  // Roughness now varies over the whole model. Keep the extra data compact.
  const alphaQuality = unit ? 72 : 100
  write('n' + id + '.webp', await sharp(detail, { raw }).webp({ quality: 87, alphaQuality }).toBuffer())
}
for (let i = 0; i < manifest.materials.length; i++) await packTexture(manifest.materials[i], i)
if (elements || chess) {
  manifest.variant = mobile ? 'classic' : 'hd'
  manifest.game = chess ? 'chess' : 'elements'
  // Keep the alpha or luminance of each original rune as a colourable mask.
  // The overlays share the existing decal array and ship only with this game.
  manifest.overlays = {}
  const overlays = {
    seal: 'textures/aurarune8.dds',
    curse: 'abilities/spells/undead/vampiricaura/aurarune6.dds',
    ward: 'abilities/spells/human/devotionaura/aurarune10.dds',
    fire: 'textures/ringofire.dds',
    fork: 'textures/lightning2b.dds',
    star: 'textures/star7b.dds',
    spiral: 'textures/magic1.dds',
  }
  for (const [name, file] of Object.entries(overlays)) {
    const { data, info } = await decode(read(file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const hasAlpha = data.some((v, i) => i % 4 === 3 && v < 230)
    const mask = Buffer.alloc(info.width * info.height)
    for (let i = 0; i < mask.length; i++) {
      const k = i * 4
      mask[i] = hasAlpha ? data[k + 3] : Math.max(data[k], data[k + 1], data[k + 2])
    }
    const resource = 'overlay-' + name + '.webp'
    manifest.overlays[name] = resource
    write(
      resource,
      await sharp(mask, { raw: { width: info.width, height: info.height, channels: 1 } })
        .resize(256, 256, { fit: 'fill' })
        .webp({ quality: 95 })
        .toBuffer()
    )
  }
  write('pack.json', JSON.stringify(manifest))
  const bundle = makeBundle(files, mobile)
  fs.writeFileSync(path.join(dir, manifest.game + (mobile ? 'sd.bin' : 'hd.bin')), bundle)
  console.log(manifest.game, '3D', bundle.length)
} else if (mobile) {
  manifest.variant = 'classic'
  write('pack.json', JSON.stringify(manifest))
  const bundle = makeBundle(files, true)
  fs.writeFileSync(path.join(dir, 'mobile.bin'), bundle)
  console.log('Classic mobile 3D:', bundle.length, 'bytes')
} else {
  for (const [i, name] of [
    'highelvenarcher',
    'rifleman',
    'sorceress',
    'assassin',
    'witchdoctor',
    'priest',
    'tauren',
    'spellbreaker',
  ].entries()) {
    const file = hd + 'replaceabletextures/commandbuttons/btn' + name + '.dds'
    manifest.icons.push(file)
    write('icon' + i + '.webp', await decode(read(file)).resize(192, 192).webp({ quality: 94 }).toBuffer())
  }
  const flac = scan(root, /\.flac$/i)
  for (const [key, name] of Object.entries({
    click: 'mouseclick1',
    build: 'buildingplacement',
    upgrade: 'questactivatewhat1',
    start: 'thehornofcenarius',
    ice: 'frostarrowlaunch1',
    bomb: 'cannontowermissilelaunch1',
    bolt: 'lightningbolt',
    arrow: 'arrowattack1',
    hit: 'frostarrowhit1',
    spell: 'frostnovatarget1',
    leak: 'buildingdeathsmallhuman',
    music: 'human1',
    water: 'waterstreamloop1',
    win: 'questcompleted',
    lose: 'hcancelbuilding',
  })) {
    const file = flac.find((f) => !f.startsWith('_') && f.endsWith('/' + name + '.flac'))
    if (!file) {
      console.warn('No sound', key)
      continue
    }
    manifest.sounds[key] = file
    write(key + '.flac', read(file))
  }
  write('pack.json', JSON.stringify(manifest))
  console.log(
    'Complete',
    manifest.materials.length,
    'materials',
    Object.keys(manifest.sounds).length,
    'sounds'
  )
}
