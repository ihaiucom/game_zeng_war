import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { makeServer } from '../server.mjs'

test(
  'chess rooms enforce private shops, refuse late joins and restore seats',
  { timeout: 12000 },
  async (t) => {
    const server = makeServer()
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const sockets = []
    t.after(() => {
      for (const ws of sockets) ws.terminate()
      server.close()
    })
    async function open(hello) {
      const ws = new WebSocket('ws://127.0.0.1:' + server.address().port + '/team')
      sockets.push(ws)
      const queue = []
      ws.on('message', (data) => queue.push(JSON.parse(data)))
      await once(ws, 'open')
      ws.send(JSON.stringify({ game: 'chess', ...hello }))
      return {
        async wait(kind, match = () => true) {
          for (let i = 0; i < 180; i++) {
            while (queue.length) {
              const msg = queue.shift()
              if (msg.kind === kind && match(msg.state ?? msg)) return msg.state ?? msg
            }
            await sleep(15)
          }
          assert.fail('Missing ' + kind + ' ' + match)
        },
        cmd(action, data = {}) {
          ws.send(JSON.stringify({ kind: 'command', cmd: { action, round: 1, epoch: 1, ...data } }))
        },
        async disconnect() {
          const done = once(ws, 'close')
          ws.close()
          await done
        },
      }
    }
    const a = await open({ kind: 'create', solo: true })
    const host = await a.wait('welcome')
    a.cmd('start')
    await a.wait('error', (m) => m.message.includes('还需'))
    const b = await open({ kind: 'join', code: host.code })
    const guest = await b.wait('welcome')
    a.cmd('start')
    const start = await a.wait('state', (w) => w.stage === 'prep')
    assert.equal(start.solo, false)
    assert.equal(start.players[1].shop, undefined)
    assert.equal(start.players[1].gold, undefined)
    assert.equal(start.players[0].shop.length, 5)
    const late = await open({ kind: 'join', code: host.code })
    await late.wait('error', (m) => m.fatal)
    const other = await b.wait('state', (w) => w.stage === 'prep')
    assert.equal(other.players[0].shop, undefined)
    for (let i = 0; i < 3; i++) b.cmd('buy', { index: i, k: other.players[1].shop[i], seat: 1 })
    const bought = await b.wait('state', (w) => w.players[1].gold === 2)
    assert.equal(bought.players[0].units.length, 0)
    await b.disconnect()
    await a.wait('state', (w) => w.stage === 'prep' && w.online.length === 1)
    const c = await open({ kind: 'resume', code: host.code, token: guest.token })
    const restored = await c.wait('state')
    assert.deepEqual(restored.players[1].units, bought.players[1].units)
    assert.deepEqual(restored.players[1].shop, bought.players[1].shop)
    a.cmd('buy', { index: 0, k: start.players[0].shop[0] })
    a.cmd('ready')
    c.cmd('ready')
    const fight = await a.wait('state', (w) => w.stage === 'fight')
    assert.equal(fight.battle.a, 1)
    assert.equal(fight.battle.b, 0)
    assert.equal((await c.wait('state', (w) => w.stage === 'fight')).battle.a, 2)
    await c.disconnect()
    await a.disconnect()
    await sleep(300)
    const d = await open({ kind: 'resume', code: host.code, token: host.token })
    assert.ok((await d.wait('state')).battle.tick < 6)
  }
)
