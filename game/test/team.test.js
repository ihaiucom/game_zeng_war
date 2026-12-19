import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { makeServer } from '../server.mjs'
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

for (const [map, condition] of [
  ['ember-v1', undefined],
  ['gale-v1', 'wind'],
])
  test(
    map + ' two clients, conflicting builds, disconnect, resume, pause and expiry',
    { timeout: 8000 },
    async (t) => {
      const server = makeServer({ ttl: 1100 })
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const clients = []
      t.after(() => {
        for (const c of clients) c.terminate()
        server.close()
      })
      async function client(hello) {
        const ws = new WebSocket('ws://127.0.0.1:' + server.address().port + '/team')
        clients.push(ws)
        const history = []
        ws.on('message', (data) => history.push(JSON.parse(data)))
        await once(ws, 'open')
        const send = (m) => ws.send(JSON.stringify(m))
        send(hello)
        return {
          ws,
          send,
          history,
          async wait(fn) {
            for (let i = 0; i < 110; i++) {
              const m = history.find(fn)
              if (m) return m
              await sleep(12)
            }
            assert.fail('Missing response ' + fn)
          },
        }
      }
      const startLoot = condition === 'wind'
      const a = await client({ kind: 'create', map, heroic: true, ...(startLoot ? { loot: true } : {}) })
      const { code, token } = await a.wait((m) => m.kind === 'welcome')
      const b = await client({ kind: 'join', code })
      const second = await b.wait((m) => m.kind === 'welcome')
      assert.notEqual(second.token, token)
      await a.wait((m) => m.players?.length === 2)
      await b.wait((m) => m.state?.loot === startLoot)
      b.send({ kind: 'command', cmd: { action: 'loot', active: !startLoot } })
      await a.wait((m) => m.state?.loot === !startLoot)
      const c = await client({ kind: 'join', code })
      const d = await client({ kind: 'join', code })
      await a.wait((m) => m.players?.length === 4)
      const full = await client({ kind: 'join', code })
      await full.wait((m) => m.fatal)
      c.send({ kind: 'leave' })
      d.send({ kind: 'leave' })
      await once(d.ws, 'close')
      a.send({ kind: 'command', cmd: { action: 'bounty', active: true, wave: 0 } })
      await b.wait((m) => m.state?.bounty && m.state.heroic && m.state.mapId === map)
      const build = { kind: 'command', cmd: { action: 'build', slot: 1, type: 2 } }
      a.send(build)
      b.send(build)
      for (const c of [a, b]) await c.wait((m) => m.state?.gold === 140)
      await sleep(60)
      assert.equal([...a.history, ...b.history].filter((m) => m.kind === 'error').length, 1)
      b.send({ kind: 'command', cmd: { action: 'start' } })
      a.ws.terminate()
      await b.wait((m) => m.state?.frame > 4)
      const bad = await client({ kind: 'resume', code, token: 'wrong' })
      await bad.wait((m) => m.fatal)
      const re = await client({ kind: 'resume', code, token })
      assert.equal((await re.wait((m) => m.kind === 'welcome')).seat, 1)
      const alive = await re.wait((m) => m.state?.frame > 4)
      assert.equal(alive.state.buildings[1][0], 2)
      assert.equal(alive.state.mapId, map)
      assert.equal(alive.state.condition, condition)
      assert.equal(alive.state.heroic, true)
      assert.equal(alive.state.loot, !startLoot)
      assert.equal(alive.state.bounty, true)
      re.ws.terminate()
      b.ws.terminate()
      await sleep(330)
      const again = await client({ kind: 'resume', code, token })
      const paused = await again.wait((m) => m.state)
      assert.ok(paused.state.frame - alive.state.frame <= 2)
      again.ws.terminate()
      await sleep(1250)
      const expired = await client({ kind: 'resume', code, token })
      await expired.wait((m) => m.fatal)
    },
  )
