import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { once } from 'node:events'
import { makeServer } from '../server.mjs'
import { unzipSync } from 'fflate'
import { unpackVertices, unpackPoses, packPoses } from '../src/view/3d/codec.js'
import sharp from 'sharp'
import { resizeUnitOrm } from '../tools/unit-orm.mjs'
const asset = (name) => new URL('../assets/' + name, import.meta.url)
const skip = !existsSync(asset('pack.json'))
const read = (name) => readFileSync(asset(name))
function checkMeshes(read) {
  const pack = JSON.parse(read('pack.json'))
  const array = (T, name) => new T(Uint8Array.from(read(name + '.bin')).buffer)
  const idx = array(Uint32Array, 'indices'),
    v = array(Float32Array, 'vertices'),
    pose = array(Float32Array, 'poses')
  assert.ok(v.every(Number.isFinite) && pose.every(Number.isFinite))
  assert.equal(idx.length % 3, 0)
  assert.equal(v.length % 21, 0)
  assert.equal(pose.length % 16, 0)
  for (const m of Object.values(pack.models)) {
    assert.ok(m.index + m.length <= idx.length)
    for (const clip of Object.values(m.clips)) {
      assert.ok(clip.samples > 0 && clip.duration > 0)
      assert.ok(m.offset + clip.offset + m.count * clip.samples <= pose.length / 16)
    }
    for (let i = m.index; i < m.index + m.length; i++) {
      const base = idx[i] * 21
      assert.ok(base + 20 < v.length)
      if (pack.variant === 'classic' && m.clips.attack)
        assert.ok(Math.hypot(v[base + 3], v[base + 4], v[base + 5]) > 0.9, 'invalid guard normal')
      for (let k = 0; k < 4; k++) assert.ok(v[base + 12 + k] < m.count)
      assert.ok(v[base + 20] < pack.materials.length)
    }
  }
  for (const key of ['bow', 'gun', 'mage', 'ranger', 'doctor', 'priest', 'brute', 'breaker'])
    assert.ok(pack.models[key].clips.attack.samples > 1)
  for (const key of ['skeleton', 'wolf', 'heavy', 'lord', 'harpy', 'healer', 'shield', 'shade'])
    assert.ok(pack.models[key].clips.walk.samples > 1)
  for (const key of ['ice', 'nova', 'bomb']) assert.ok(pack.models[key].clips.birth)
  for (const [i] of pack.materials.entries()) {
    for (const kind of ['c', 'n'])
      assert.equal(read(kind + i + '.webp').toString('ascii', 8, 12), 'WEBP')
  }
  return pack
}
test('pose quantization preserves affine transforms and rejects unrepresentable data', () => {
  const m = new Float32Array([
    1, 0, 0, 0, 0, 0.704, -0.704, 0, 0, 0.704, 0.704, 0, -44.393, 150.81, 0.9, 1,
  ])
  const bytes = new Uint8Array(m.buffer)
  const data = packPoses(bytes)
  assert.equal(data.byteLength, 24)
  const out = new Float32Array(unpackPoses(data).buffer)
  for (const [i, v] of m.entries()) assert.ok(Math.abs(v - out[i]) <= 0.5 / (i < 12 ? 16384 : 128))
  assert.throws(() => unpackPoses(data.subarray(1)), /Invalid packed poses/)
  m[12] = 290
  assert.throws(() => packPoses(bytes), /out of range/)
  m[3] = 1
  assert.throws(() => packPoses(bytes), /Non-affine/)
})

test('3D asset pack has valid triangles, bone indices, clip offsets and materials', { skip }, () => {
  const pack = checkMeshes(read)
  assert.equal(pack.icons.length, 8)
  for (const i of pack.icons.keys())
    assert.equal(read('icon' + i + '.webp').toString('ascii', 8, 12), 'WEBP')
  for (const name of Object.keys(pack.sounds))
    assert.equal(read(name + '.flac').toString('ascii', 0, 4), 'fLaC')
})

test('resizing unit materials keeps surface channels independent of the dye mask', async () => {
  const image = (a, b) =>
    sharp(Buffer.from([200, 80, 40, a, 60, 160, 180, b]), {
      raw: { width: 2, height: 1, channels: 4 },
    })
  const undyed = await resizeUnitOrm(image(0, 0), 1)
  const partial = await resizeUnitOrm(image(0, 255), 1)
  const dyed = await resizeUnitOrm(image(255, 255), 1)
  for (let i = 0; i < 3; i++) {
    assert.equal(undyed[i], dyed[i])
    assert.equal(partial[i], dyed[i])
    assert.ok(Math.abs(dyed[i] - [130, 120, 110][i]) <= 1)
  }
  assert.equal(undyed[3], 0)
  assert.ok(Math.abs(partial[3] - 128) <= 1)
  assert.equal(dyed[3], 255)
})

test('packed HD units retain roughness outside the team-color mask', { skip }, async () => {
  const { materials } = JSON.parse(read('pack.json'))
  let checked = 0
  for (const [i, [file]] of materials.entries()) {
    if (!file.includes('/units/') || !file.endsWith('_main_diffuse.dds')) continue
    const detail = await sharp(read('n' + i + '.webp'))
      .ensureAlpha()
      .raw()
      .toBuffer()
    let count = 0,
      roughness = 0
    for (let j = 0; j < detail.length; j += 4) {
      if (detail[j + 2] > 20) continue
      count++
      roughness += detail[j + 3]
    }
    assert.ok(count > 0 && roughness / count > 32, file)
    checked++
  }
  assert.ok(checked >= 8, 'expected the main materials of four guards and four enemies')
})

test('mobile bundle uses classic characters and scenery with sampled poses and 256px textures', async () => {
  const bytes = read('mobile.bin')
  assert.ok(bytes.length < 3000000)
  const files = unzipSync(bytes)
  assert.equal(JSON.parse(new TextDecoder().decode(files['pack.json'])).translationScale, 128)
  files['vertices.bin'] = unpackVertices(files['vertices.bin'])
  files['poses.bin'] = unpackPoses(files['poses.bin'])
  const pack = checkMeshes((name) => Buffer.from(files[name]))
  const hd = JSON.parse(read('pack.json'))
  assert.equal(pack.variant, 'classic')
  assert.deepEqual(Object.keys(pack.models), Object.keys(hd.models))
  for (const [key, model] of Object.entries(pack.models)) {
    if (!model.file || model.clips.birth) continue
    assert.ok(!model.file.startsWith('_hd'), key)
    assert.ok(model.length > 0 && model.length < hd.models[key].length, key)
    assert.ok(model.scale > 0 && Number.isFinite(model.lift), key)
    if (model.clips.attack) assert.match(model.clips.attack.source, /attack/i)
    if (model.clips.walk) assert.match(model.clips.walk.source, /walk/i)
  }
  for (const i of pack.materials.keys())
    for (const kind of ['c', 'n']) {
      const info = await sharp(files[kind + i + '.webp']).metadata()
      assert.equal(info.width, 256)
      assert.equal(info.height, 256)
    }
})
test('music streaming supports byte ranges, server only exposes game files', { skip }, async (t) => {
  const server = makeServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const res = await fetch(base + '/assets/music.flac', { headers: { range: 'bytes=0-3' } })
  assert.equal(res.status, 206)
  assert.equal(await res.text(), 'fLaC')
  assert.equal(
    (await fetch(base + '/assets/music.flac', { headers: { range: 'bytes=999999999-' } })).status,
    416,
  )
  assert.equal((await fetch(base + '/tools/pack.mjs')).status, 404)
})

test('both 3D renderers and their shader modules are available over plain HTTP', async (t) => {
  const server = makeServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const zip = await fetch(base + '/node_modules/fflate/esm/browser.js')
  assert.equal(zip.status, 200)
  await zip.body.cancel()
  assert.equal((await fetch(base + '/node_modules/fflate/package.json')).status, 404)
  for (const name of [
    'renderer',
    'shaders',
    'webgl',
    'glsl',
    'unit-lighting',
    'batches',
    'loading',
    'codec',
  ]) {
    const res = await fetch(base + '/src/view/3d/' + name + '.js')
    assert.equal(res.status, 200, name)
    assert.match(res.headers.get('content-type'), /javascript/)
    await res.body.cancel()
  }
})
