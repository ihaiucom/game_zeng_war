import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { makeBundle } from '../tools/bundle.mjs'
import { loadAssets } from '../src/view/3d/loading.js'

const bytes = readFileSync(new URL('../assets/mobile.bin', import.meta.url))
const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16)
const file = 'mobile-' + hash + '.bin'

function setup(t, serve, lan = false) {
  const fields = {},
    progress = []
  fields.loadBar = {
    set value(n) {
      progress.push(n)
    },
  }
  globalThis.document = {
    documentElement: {
      dataset: lan ? {} : { packs: JSON.stringify({ mobile: { bytes: bytes.length, file } }) },
    },
    getElementById: (key) => (fields[key] ??= {}),
  }
  t.after(() => {
    delete globalThis.document
  })
  return { progress, fields, requests: t.mock.method(globalThis, 'fetch', serve).mock }
}
test('Pages verifies a streamed classic pack, retries interrupted download and reports byte progress', async (t) => {
  const { progress, fields, requests } = setup(t, async (url, opts) => {
    assert.equal(url, './assets/' + file)
    if (opts.cache === 'default') return new Response(bytes.subarray(0, 500))
    return new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(bytes.subarray(0, bytes.length / 2))
          controller.enqueue(bytes.subarray(bytes.length / 2))
          controller.close()
        },
      }),
    )
  })
  const loaded = await loadAssets(true)
  assert.equal(requests.callCount(), 2)
  assert.ok(progress.includes(39))
  assert.equal(progress.at(-1), 75)
  assert.equal(fields.loadNote.textContent, (bytes.length / 1e6).toFixed(2) + ' MB')
  assert.equal(loaded.pack.variant, 'classic')
  assert.ok(loaded.get('vertices.bin').byteLength > 0)
  loaded.release()
})
test('HD bundle decodes all mesh attributes and poses, including long translations', async (t) => {
  const read = (name) => readFileSync(new URL('../assets/' + name, import.meta.url))
  const names = ['pack.json', 'vertices.bin', 'poses.bin', 'indices.bin']
  const files = Object.fromEntries(names.map((n) => [n, read(n)]))
  const zip = makeBundle(files, false)
  const file = 'desktop-' + createHash('sha256').update(zip).digest('hex').slice(0, 16) + '.bin'
  const { requests } = setup(t, async (url) => {
    assert.equal(url, './assets/' + file)
    return new Response(zip)
  })
  document.documentElement.dataset.packs = JSON.stringify({ desktop: { file, bytes: zip.length } })
  const loaded = await loadAssets(false)
  assert.equal(requests.callCount(), 1)
  assert.equal(loaded.pack.translationScale, 64)
  for (const key of ['vertices.bin', 'poses.bin']) {
    const bytes = files[key]
    const src = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)
    const decoded = new Float32Array(loaded.get(key))
    assert.equal(src.length, decoded.length)
    assert.ok(
      decoded.every((v, i) => Math.abs(v - src[i]) <= 1 / 128),
      key,
    )
  }
  loaded.release()
})

test('LAN loads the classic pack from a single request without a Pages manifest', async (t) => {
  const { requests } = setup(
    t,
    async (url) => {
      assert.equal(url, './assets/mobile.bin?pack=5')
      return new Response(bytes, { headers: { 'Content-Length': String(bytes.length) } })
    },
    true,
  )
  const loaded = await loadAssets(true)
  assert.equal(loaded.side, 256)
  assert.equal(requests.callCount(), 1)
})
test('a corrupt mobile bundle cannot trigger a silent HD download', async (t) => {
  const { requests } = setup(t, async () => new Response(new Uint8Array(bytes.length)))
  await assert.rejects(loadAssets(true), /校验失败/)
  assert.equal(requests.callCount(), 1)
})
