import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { build } from 'esbuild'
import { makeServer } from '../server.mjs'
import { games, gameUrl } from '../src/platform/catalog.js'
import { lifetime } from '../src/platform/lifetime.js'
import { Team } from '../src/net.js'

test('lobby imports only its catalog and links to distinct documents', async (t) => {
  const { metafile } = await build({
    entryPoints: ['src/lobby.js'],
    bundle: true,
    write: false,
    metafile: true,
  })
  assert.deepEqual(Object.keys(metafile.inputs).sort(), ['src/lobby.js', 'src/platform/catalog.js'])
  const server = makeServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port + '/'
  const page = await (await fetch(base)).text()
  assert.match(page, /src\/lobby.js/)
  assert.doesNotMatch(page, /assets\/|src\/main|data-packs|\.bin/)
  assert.equal(new Set(games.map((g) => g.page)).size, games.length)
  for (const g of games) {
    const url = gameUrl(g, { room: '123456', renderer: 'webgl' })
    const html = await (await fetch(new URL(url, base))).text()
    assert.ok(html.includes(g.entry) && html.includes(g.style))
    assert.equal((await fetch(base + 'covers/' + g.cover)).status, 200)
    assert.equal((await fetch(base + 'modes/' + g.id + '.mjs')).status, 404)
    if (g.soloOnly) {
      const launch = new URL(
        gameUrl(g, { room: '123456', team: true, recover: true, renderer: 'webgl' }),
        base
      )
      assert.equal(launch.searchParams.get('renderer'), 'webgl')
      for (const key of ['room', 'team', 'resume']) assert.ok(!launch.searchParams.has(key))
      if (g.standalone) assert.equal(launch.searchParams.get('lobby'), '1')
      continue
    }
    const adapter = await import('../modes/' + g.id + '.mjs')
    const w = adapter.create({})
    assert.ok(adapter.snapshot(w))
  }
})
test('torch serves its own scripts and cacheable assets without exposing design files', async (t) => {
  const server = makeServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const torch = games.find((g) => g.id === 'torch')
  assert.ok(torch.soloOnly && torch.standalone)
  const base = new URL(gameUrl(torch), 'http://127.0.0.1:' + server.address().port)
  const html = await (await fetch(base)).text()
  const scripts = [...html.matchAll(/<script defer src="([^"]+)"/g)]
  assert.ok(scripts.length)
  for (const [, path] of scripts)
    assert.equal((await fetch(new URL(path, base), { method: 'HEAD' })).status, 200, path)
  for (const path of [
    'art/mesh/hd/hfoo.js',
    'art/mesh/classic/hfoo.js',
    'art/audio/arrowhit.flac',
    'art/court.webp',
  ]) {
    const url = new URL(path, base)
    const asset = await fetch(url, { method: 'HEAD' })
    assert.equal(asset.status, 200, path)
    const etag = asset.headers.get('etag')
    assert.ok(etag)
    assert.equal((await fetch(url, { headers: { 'If-None-Match': etag } })).status, 304)
  }
  for (const path of [
    'torch.md',
    'server.mjs',
    'tools/torch-lan.mjs',
    'art/%2e%2e%2ftools%2ftorch-files.mjs',
  ])
    assert.equal((await fetch(new URL(path, base))).status, 404)
})
test('hide suspends the seat, foreground resumes once, pagehide unloads every owned resource', () => {
  const page = new EventTarget(),
    doc = new EventTarget(),
    calls = []
  const call = (k) => () => calls.push(k)
  page.requestAnimationFrame = () => 17
  page.cancelAnimationFrame = (id) => calls.push(id)
  page.location = { reload: call('reload') }
  const life = lifetime(
    {
      save: call('save'),
      resume: call('clock'),
      gpu: { dispose: call('gpu') },
      sound: { dispose: call('sound') },
      team: { suspend: call('close'), resume: call('connect') },
    },
    page,
    doc,
  )
  life.run(() => {})
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  doc.dispatchEvent(new Event('freeze'))
  doc.hidden = false
  doc.dispatchEvent(new Event('resume'))
  doc.dispatchEvent(new Event('visibilitychange'))
  page.dispatchEvent(new Event('pagehide'))
  life.dispose()
  page.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
  assert.deepEqual(calls, [
    'save',
    'close',
    'clock',
    'connect',
    'save',
    'close',
    17,
    'sound',
    'gpu',
    'reload',
  ])
})
test('a game that finishes loading in the background waits for its first visible frame', () => {
  const page = new EventTarget(),
    doc = new EventTarget()
  const events = []
  let callback
  doc.hidden = true
  page.requestAnimationFrame = (fn) => {
    callback = fn
    return 1
  }
  page.cancelAnimationFrame = () => {}
  const session = lifetime(
    {
      save: () => events.push('save'),
      resume: () => events.push('resume'),
      team: { suspend: () => events.push('pause socket'), resume: () => events.push('resume socket') },
    },
    page,
    doc,
  )
  session.run(() => events.push('draw'))
  callback(0)
  assert.deepEqual(events, ['save', 'pause socket'])
  doc.hidden = false
  doc.dispatchEvent(new Event('visibilitychange'))
  callback(20)
  assert.deepEqual(events.slice(2), ['resume', 'resume socket', 'draw'])
  session.dispose()
})

test('a disconnected tab keeps its ticket only under the current game key', () => {
  const c = new Team(() => {}, 'sample', 'sample')
  const ticket = { kind: 'resume', code: '654321', token: 'a'.repeat(48) }
  c.ticket = ticket
  let opened,
    closed = 0
  c.socket = {
    close() {
      closed++
    },
  }
  c.connect = (m) => (opened = m)
  c.suspend()
  c.resume()
  assert.equal(closed, 1)
  assert.deepEqual(opened, ticket)
  assert.notEqual(c.key, new Team(() => {}).key)
})
