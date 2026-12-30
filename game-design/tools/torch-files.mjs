import { fileURLToPath } from 'node:url'
import { join, extname, relative, isAbsolute } from 'node:path'
import { realpath, stat } from 'node:fs/promises'
import { cpSync, createReadStream, lstatSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'

const root = await realpath(fileURLToPath(new URL('../torch/', import.meta.url)))
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.flac': 'audio/flac',
}

const scripts = new Set([
  'audio.js',
  'battlefx.js',
  'camera.js',
  'campaign.js',
  'factions.js',
  'handbook.js',
  'preview.js',
  'render3d.js',
  'road.js',
  'roster.js',
  'skirmish.js',
  'tactics.js',
  'terrain.js',
  'training.js',
  'warfx.js',
])

// 大厅、独立局域网服务与 Pages 共用同一份运行文件清单。
function runtime(file) {
  return (
    file === 'index.html' ||
    file === 'style.css' ||
    scripts.has(file) ||
    /^art\/(?:[\w-]+\/)*[\w-]+\.(?:webp|svg|flac|js)$/.test(file)
  )
}

export function publishTorch(destination) {
  cpSync(root, destination, {
    recursive: true,
    filter(path) {
      const entry = lstatSync(path)
      const file = relative(root, path).replaceAll('\\', '/')
      if (entry.isDirectory()) return !file || file === 'art' || file.startsWith('art/')
      return entry.isFile() && runtime(file)
    },
  })
}

export async function serveTorch(req, res, name) {
  const reject = (code) => res.writeHead(code).end()
  if (!['GET', 'HEAD'].includes(req.method)) return reject(405)
  try {
    const file = decodeURIComponent(name) || 'index.html'
    if (!runtime(file)) return reject(404)
    const type = types[extname(file)]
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
}
