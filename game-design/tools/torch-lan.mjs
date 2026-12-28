// LAN service for this one game. Run with Node 20+ from any directory.
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join, extname, relative, isAbsolute } from 'node:path'
import { realpath, stat } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import { BlockList } from 'node:net'

const root = await realpath(fileURLToPath(new URL('../torch/', import.meta.url)))
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.flac': 'audio/flac',
}
const addresses = Object.values(networkInterfaces())
  .flat()
  .filter(
    (ip) =>
      ip.family === 'IPv4' &&
      !ip.internal &&
      /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(ip.address)
  )
const nic = addresses.find((ip) => ip.address === process.argv[2]) || addresses[0]
if (!nic) throw Error('请先连接局域网')
const subnet = new BlockList()
subnet.addSubnet(nic.address, Number(nic.cidr.split('/')[1]))
const port = Number(process.argv[3] || 4184)
const server = createServer(async (req, res) => {
  const reject = (code) => res.writeHead(code).end()
  if (!subnet.check(req.socket.remoteAddress)) return reject(403)
  if (!['GET', 'HEAD'].includes(req.method)) return reject(405)
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    const file = path === '/' ? 'index.html' : path.slice(1)
    const type = types[extname(file)]
    if (!type || !/^([\w-]+\/)*[\w-]+\.\w+$/.test(file)) return reject(404)
    const absolute = await realpath(join(root, file))
    const own = relative(root, absolute)
    if (own.startsWith('..') || isAbsolute(own)) return reject(404)
    const meta = await stat(absolute)
    if (!meta.isFile()) return reject(404)
    const compressed =
      /\bgzip\b/.test(req.headers['accept-encoding'] || '') && /\.(js|html|css|svg)$/.test(file)
    const tag = `W/"${meta.size.toString(16)}-${Math.trunc(meta.mtimeMs).toString(16)}"`
    res.setHeader(
      'Cache-Control',
      file.startsWith('art/') && file !== 'art/audio/voices.js' ? 'private, max-age=86400' : 'no-cache'
    )
    res.setHeader('ETag', tag)
    res.setHeader('Vary', 'Accept-Encoding')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    if (req.headers['if-none-match'] === tag) return res.writeHead(304).end()
    res.setHeader('Content-Type', type)
    if (compressed) res.setHeader('Content-Encoding', 'gzip')
    else res.setHeader('Content-Length', meta.size)
    if (req.method === 'HEAD') return res.end()
    const stream = createReadStream(absolute)
    if (compressed) await pipeline(stream, createGzip({ level: 2 }), res)
    else await pipeline(stream, res)
  } catch {
    if (!res.headersSent && !res.destroyed) reject(404)
    else res.destroy()
  }
})
server.listen(port, nic.address, () => console.log(`携炬远征  http://${nic.address}:${port}/`))
