import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, lstatSync } from 'node:fs'
import { runtimeFiles } from '../tools/pages.mjs'

test('Pages includes the runtime pack and no local project files', () => {
  const assets = new URL('../assets/', import.meta.url)
  const pack = JSON.parse(readFileSync(new URL('pack.json', assets)))
  const files = runtimeFiles(pack)
  for (const name of [
    'music.flac',
    'water.flac',
    'icon0.webp',
    'c0.webp',
    'n0.webp',
    'vertices.bin',
    'poses.bin',
    'indices.bin',
    'pack.json',
  ])
    assert.ok(files.includes(name), name)
  for (const name of files) {
    assert.match(name, /^[a-z0-9]+\.(bin|json|webp|flac)$/)
    const stat = lstatSync(new URL(name, assets))
    assert.ok(stat.isFile() && stat.size > 0, name)
  }
  assert.throws(() => runtimeFiles({ ...pack, sounds: { '../bad': true } }), /Invalid sound name/)
})
