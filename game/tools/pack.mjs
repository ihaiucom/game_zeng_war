import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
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
const sharp = createRequire(new URL('../../war3-resource-library/package.json', import.meta.url))(
  'sharp',
)
const dir = path.resolve(import.meta.dirname, '../assets')
fs.mkdirSync(dir, { recursive: true })
const list = (type) => JSON.parse(fs.readFileSync(path.join(out, type + '.json'))).map((m) => m.file)
const models = list('models'),
  textures = new Set(list('textures'))
const write = (name, b) => fs.writeFileSync(path.join(dir, name), b)
const manifest = { models: {}, materials: [], sounds: {}, icons: [] }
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
}
function material(paths) {
  const file = paths[0]
  if (!textures.has(file)) throw Error('Missing diffuse ' + file)
  let id = manifest.materials.findIndex((m) => m[0] === file)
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
  const file = models.find(
    (f) => f.startsWith(hd) && !f.includes('teen') && f.endsWith('/' + name + '.mdx'),
  )
  const m = parseModel(read(file))
  const { clips, count, data } = bake(m, motion)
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
    const paths = layers
      .slice(0, 3)
      .map((l) => hd + slash(m.textures[l.textureId].path).replace(/\.[^.]*$/, '.dds'))
    const id = material(replacements[key] ? family('replaceabletextures/' + replacements[key]) : paths)
    const n = g.vertices.length / 3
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
              ((data[o + k] * p[0] +
                data[o + 4 + k] * p[1] +
                data[o + 8 + k] * p[2] +
                data[o + 12 + k]) *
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
        id,
      )
    }
    for (const f of g.faces) indices.push(f + base)
    base += n
  }
  if (indices.length === index || !Number.isFinite(max[0])) throw Error('Empty ' + key)
  const size = min.map((x, i) => max[i] - x)
  manifest.models[key] = {
    file,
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
    max.map(Math.round).join(','),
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
        1,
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
const side = 512
function channel(file) {
  if (!textures.has(file)) return null
  return decode(read(file)).resize(side, side, { fit: 'fill' }).ensureAlpha().raw().toBuffer()
}
async function packTexture([color, normal, orm], id) {
  const [rgb, n, r] = await Promise.all([channel(color), channel(normal), channel(orm)])
  const detail = Buffer.alloc(rgb.length)
  const team = !!r && r.some((v, i) => i % 4 === 3 && v < 248)
  for (let i = 0; i < rgb.length; i += 4) {
    const shade = r?.[i] == null ? 1 : 0.48 + (0.52 * r[i]) / 255
    for (let c = 0; c < 3; c++) rgb[i + c] = Math.round(rgb[i + c] * shade)
    detail[i] = n?.[i] ?? 128
    detail[i + 1] = n?.[i + 1] ?? 128
    detail[i + 2] = team ? r[i + 3] : 0
    detail[i + 3] = Math.max(8, r?.[i + 1] ?? 180)
  }
  const raw = { width: side, height: side, channels: 4 }
  write('c' + id + '.webp', await sharp(rgb, { raw }).webp({ quality: 91 }).toBuffer())
  write('n' + id + '.webp', await sharp(detail, { raw }).webp({ quality: 87 }).toBuffer())
}
for (let i = 0; i < manifest.materials.length; i++) await packTexture(manifest.materials[i], i)
for (const [i, name] of [
  'highelvenarcher',
  'rifleman',
  'sorceress',
  'assassin',
  'frostbolt',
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
  'sounds',
)
