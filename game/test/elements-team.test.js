import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { makeServer } from '../server.mjs'

test(
  'expedition seats, roster updates, readiness, control ownership, offline takeover and frozen room',
  { timeout: 12000 },
  async (t) => {
    const server = makeServer()
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const connections = []
    t.after(() => {
      for (const socket of connections) socket.terminate()
      server.close()
    })
    async function connect(hello) {
      const ws = new WebSocket('ws://127.0.0.1:' + server.address().port + '/team')
      connections.push(ws)
      const incoming = []
      ws.on('message', (data) => incoming.push(JSON.parse(data)))
      await once(ws, 'open')
      const send = (m) => ws.send(JSON.stringify(m))
      send({ game: 'elements', ...hello })
      return {
        async wait(predicate) {
          for (let i = 0; i < 160; i++) {
            while (incoming.length) {
              const m = incoming.shift()
              if (predicate(m)) return m
            }
            await sleep(12)
          }
          assert.fail('Timeout ' + predicate)
        },
        cmd: (action, fields = {}) => send({ kind: 'command', cmd: { action, ...fields } }),
        close: async (leave = false) => {
          const closed = once(ws, 'close')
          if (leave) send({ kind: 'leave' })
          else ws.close()
          await closed
        },
      }
    }
    const hello = (m) => m.kind === 'welcome'
    const a = await connect({ kind: 'create' })
    const room = await a.wait(hello)
    const code = room.code
    const other = await connect({ kind: 'join', game: 'frost', code })
    assert.match((await other.wait((m) => m.fatal)).message, /元素远征/)
    const b = await connect({ kind: 'join', code })
    const second = await b.wait(hello)
    assert.equal(second.seat, 2)
    const roster = await a.wait((m) => m.state?.heroes[1].online)
    assert.ok(!JSON.stringify(roster).includes(second.token))
    b.cmd('role', { role: 3, seat: 1 })
    const role = await a.wait((m) => m.state?.heroes[1].role === 3)
    assert.equal(role.state.heroes[0].role, 0)
    await b.close()
    await a.wait((m) => m.state?.heroes[1].claimed && !m.state.heroes[1].online)
    const resume = (client) => connect({ kind: 'resume', code, token: client.token })
    const restored = await resume(second)
    assert.equal((await restored.wait(hello)).seat, 2)
    await a.wait((m) => m.state?.heroes[1].online)
    a.cmd('start')
    await a.wait((m) => m.state?.phase === 'ready' && m.state.heroes[0].ready)
    restored.cmd('start')
    await a.wait((m) => m.state?.phase === 'battle')
    restored.cmd('buy', { item: 4, tier: 0, seat: 1 })
    const equipped = await a.wait((m) => m.state?.heroes[1].gear[4] === 1)
    assert.equal(equipped.state.heroes[1].slots[0], 4)
    assert.equal(equipped.state.heroes[0].gear[4], 0)
    restored.cmd('order', { item: 4 })
    await a.wait((m) => m.state?.heroes[1].order === 4)
    restored.cmd('rank', { slot: 0 })
    const denied = await restored.wait((m) => m.kind === 'error')
    assert.match(denied.message, /营地/)
    restored.cmd('dir', { x: 1, y: 0, seat: 1 })
    const move = await a.wait((m) => m.state?.heroes[1].dir)
    assert.equal(move.state.heroes[0].dir, null)
    await restored.close()
    const disconnected = await a.wait((m) => m.state && !m.state.heroes[1].online)
    assert.equal(disconnected.state.heroes[1].dir, null)
    const bot = await a.wait((m) => m.state?.clock > disconnected.state.clock + 12)
    assert.ok(
      bot.state.heroes[1].damage > 0 || bot.state.heroes[1].walk || bot.state.heroes[1].cd.some(Boolean),
    )
    await a.close()
    await sleep(430)
    const c = await resume(second)
    assert.equal((await c.wait(hello)).seat, 2)
    const after = await c.wait((m) => m.state)
    assert.equal(after.state.heroes[1].role, 3)
    assert.equal(after.state.heroes[1].order, 4)
    assert.equal(after.state.heroes[1].slots[0], 4)
    assert.ok(after.state.clock - bot.state.clock < 5)
    await c.close(true)
    const invalid = await resume(second)
    await invalid.wait((m) => m.fatal)
  },
)
