import http from 'node:http'
import https from 'node:https'
import { readFileSync, createReadStream, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { randomBytes, randomInt } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { WebSocketServer } from 'ws'
import { missions } from './src/maps/valley.js'
import { createWorld, step, command, snapshot } from './src/core/world.js'
import { HZ } from './src/core/rules.js'

const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' }
async function serve(req, res) {
  try {
    const name = new URL(req.url, 'http://local').pathname
    if (/^\/assets\/[a-z0-9]+\.(bin|json|webp|flac)$/.test(name)) {
      const ext = name.split('.').at(-1)
      const src = new URL('.' + name, import.meta.url)
      const { size } = statSync(src)
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '')
      const start = Number(range?.[1] || 0),
        end = Math.min(size - 1, Number(range?.[2] || size - 1))
      if (start > end) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + size })
        res.end()
        return
      }
      const headers = {
        'Content-Type': {
          bin: 'application/octet-stream',
          json: 'application/json',
          webp: 'image/webp',
          flac: 'audio/flac',
        }[ext],
        'Content-Length': end - start + 1,
        'Cache-Control': 'private, max-age=120',
        'Accept-Ranges': 'bytes',
      }
      if (range) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size
      res.writeHead(range ? 206 : 200, headers)
      const stream = createReadStream(src, { start, end })
      res.on('close', () => stream.destroy())
      stream.on('error', () => res.destroy())
      stream.pipe(res)
      return
    }
    if (
      name !== '/node_modules/fflate/esm/browser.js' &&
      !/^\/(?:|index\.html|style\.css|icon\.svg|src\/[a-zA-Z0-9_/-]+\.js)$/.test(name)
    )
      throw Error()
    const file = name === '/' ? 'index.html' : name.slice(1)
    const data = await readFile(new URL(file, import.meta.url))
    res.writeHead(200, {
      'Content-Type': types[file.split('.').pop()] + '; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(data)
  } catch {
    res.writeHead(404)
    res.end('Not found')
  }
}

function newBattle(options, previous) {
  const map = missions.find((item) => item.id === options.map) || previous?.map || missions[0]
  return createWorld(map, {
    heroic: options.heroic ?? previous?.heroic,
    seed: randomInt(2 ** 32),
    loot: previous?.loot ?? options.loot,
  })
}

const emit = (ws, body) => {
  if (ws?.readyState === 1) ws.send(JSON.stringify(body))
}
const online = (r) => r.players.filter((p) => p.ws)
function roster(r) {
  const players = r.players.map((p) => ({ seat: p.seat, online: !!p.ws }))
  for (const p of online(r)) emit(p.ws, { kind: 'players', players })
}
function broadcast(r) {
  const data = JSON.stringify({ kind: 'state', state: snapshot(r.world) })
  for (const { ws } of online(r)) if (ws.readyState === 1 && ws.bufferedAmount < 131072) ws.send(data)
}

export function makeServer({ tls, ttl = 10 * 60 * 1000 } = {}) {
  const server = tls ? https.createServer(tls, serve) : http.createServer(serve)
  const sockets = new WebSocketServer({
    server,
    path: '/team',
    maxPayload: 2048,
    verifyClient: ({ origin, req }) => {
      if (!origin) return true
      try {
        return new URL(origin).host === req.headers.host
      } catch {
        return false
      }
    },
  })
  const rooms = new Map()
  sockets.on('connection', (ws) => {
    let room,
      player,
      quota = 30,
      last = Date.now()
    const error = (message, fatal = false) => emit(ws, { kind: 'error', message, fatal })
    ws.alive = true
    ws.on('pong', () => {
      ws.alive = true
    })
    ws.on('error', () => ws.terminate())
    function detach(leaving = false) {
      if (!player || player.ws !== ws) return
      player.offline = Date.now()
      player.ws = null
      if (leaving) room.players.splice(room.players.indexOf(player), 1)
      if (!room.players.length) rooms.delete(room.code)
      else roster(room)
      player = null
    }
    ws.on('close', () => detach())
    ws.on('message', (raw) => {
      const now = Date.now()
      quota = Math.min(30, quota + (now - last) / 75)
      last = now
      if (quota < 1) return error('操作太快')
      quota--
      let msg
      try {
        msg = JSON.parse(raw)
      } catch {
        return error('请求无效')
      }
      if (!msg || typeof msg !== 'object') return
      if (!player) {
        if (msg.kind === 'create') {
          if (rooms.size >= 128) return error('房间已满', true)
          let code
          do {
            code = String(randomInt(100000, 1000000))
          } while (rooms.has(code))
          room = { code, world: newBattle(msg), players: [] }
          rooms.set(code, room)
        } else if (msg.kind === 'join' || msg.kind === 'resume') {
          room = rooms.get(msg.code)
          if (!room) return error('房间不存在或已过期', true)
        } else return error('请先加入房间', true)
        if (msg.kind === 'resume') {
          player = room.players.find((p) => p.token === msg.token)
          if (!player) return error('重连凭据已失效', true)
          player.ws?.close(4001, 'replaced')
        } else {
          const seat = [1, 2, 3, 4].find((s) => !room.players.some((p) => p.seat === s))
          if (!seat) return error('该房间已有四人', true)
          player = { seat, token: randomBytes(24).toString('hex') }
          room.players.push(player)
        }
        player.ws = ws
        emit(ws, {
          kind: 'welcome',
          code: room.code,
          seat: player.seat,
          token: player.token,
          map: room.world.map.id,
        })
        roster(room)
        broadcast(room)
        return
      }
      if (player.ws !== ws) return
      if (msg.kind === 'leave') {
        detach(true)
        ws.close()
        return
      }
      if (msg.kind !== 'command') return
      if (msg.cmd?.action === 'restart' && ['won', 'lost'].includes(room.world.phase)) {
        room.world = newBattle(msg.cmd, room.world)
      } else {
        const reason = command(room.world, msg.cmd)
        if (reason) return error(reason)
      }
      broadcast(room)
    })
  })
  let ticks = 0
  const timer = setInterval(() => {
    ticks++
    const now = Date.now()
    for (const [code, r] of rooms) {
      const prev = r.players.length
      r.players = r.players.filter((p) => p.ws || now - p.offline < ttl)
      if (!r.players.length) {
        rooms.delete(code)
        continue
      }
      if (prev !== r.players.length) roster(r)
      if (!r.players.some((p) => p.ws) || r.world.phase !== 'battle') continue
      step(r.world)
      if (ticks % 2 === 0 || r.world.phase !== 'battle') broadcast(r)
    }
    if (ticks % (HZ * 10) === 0)
      for (const ws of sockets.clients) {
        if (!ws.alive) {
          ws.terminate()
          continue
        }
        ws.alive = false
        ws.ping()
      }
  }, 1000 / HZ)
  server.on('close', () => clearInterval(timer))
  return server
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const {
    PORT = 4180,
    HOST = process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1',
    TLS_CERT,
    TLS_KEY,
  } = process.env
  const tls = TLS_CERT && TLS_KEY ? { cert: readFileSync(TLS_CERT), key: readFileSync(TLS_KEY) } : null
  makeServer({ tls }).listen(Number(PORT), HOST, () => {
    const addresses =
      HOST === '0.0.0.0'
        ? Object.values(networkInterfaces())
            .flat()
            .filter((n) => n.family === 'IPv4')
            .map((n) => n.address)
        : [HOST]
    for (const addr of addresses)
      console.log('Frostwatch ' + (tls ? 'https' : 'http') + '://' + addr + ':' + PORT)
  })
}
