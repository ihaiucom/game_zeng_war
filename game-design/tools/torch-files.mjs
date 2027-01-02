import { fileURLToPath, pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { join, extname, relative, isAbsolute } from 'node:path'
import { readFile, readdir, realpath, stat, writeFile } from 'node:fs/promises'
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
  '.json': 'application/json; charset=utf-8',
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
  if (file === 'art/local-list.js') return false
  return (
    file === 'index.html' ||
    file === 'style.css' ||
    scripts.has(file) ||
    /^art\/(?:[\w-]+\/)*[\w-]+\.(?:webp|svg|flac|js)$/.test(file)
  )
}

// 只列出游戏素材。启动脚本已随入口加载，不能在下载任务中再执行。
const asset = (name) => /^art\/(?:.*\.(?:flac|svg|webp)|(?:mesh|cast)\/.*\.js)$/.test(name)

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 20)
const stampOf = (info) => [info.size, info.mtimeNs, info.ctimeNs].join('-')

// 每次打开入口时只检查文件属性。内容没变的文件即使重新部署，地址也不变。
// 同时进入的玩家共用一次检查，限制并发，避免加载整个资源库到内存。
function releases(directory) {
  let previous = new Map(), pending
  async function scan() {
    const names = (await readdir(directory, { recursive: true, withFileTypes: true }))
      .filter((entry) => entry.isFile())
      .map((entry) => relative(directory, join(entry.parentPath ?? entry.path, entry.name)).replaceAll('\\', '/'))
      .filter(runtime)
      .sort()
    const files = new Map()
    let cursor = 0
    async function worker() {
      while (cursor < names.length) {
        const name = names[cursor++]
        const path = join(directory, name)
        const info = await stat(path, { bigint: true })
        const stamp = stampOf(info)
        let item = previous.get(name)
        if (item?.stamp !== stamp) {
          const bytes = await readFile(path)
          item = { stamp, hash: digest(bytes), size: bytes.length }
          if (name === 'index.html' || name === 'style.css') item.source = bytes.toString('utf8')
        }
        files.set(name, item)
      }
    }
    await Promise.all(Array.from({ length: 6 }, worker))
    previous = files
    const hashes = Object.fromEntries(names.map((name) => [name, files.get(name).hash]))
    function url(name) {
      if (!hashes[name]) throw Error('Missing game resource: ' + name)
      return name + '?v=' + hashes[name]
    }
    const css = files.get('style.css').source.replace(/url\((art\/[^)]+)\)/g, (_, name) => 'url(' + url(name) + ')')
    hashes['style.css'] = digest(css)
    const assets = Object.fromEntries(names.filter((n) => n.startsWith('art/')).map((n) => [n, hashes[n]]))
    const sizes = Object.fromEntries(names.filter(asset).map((n) => [n, files.get(n).size]))
    const html = files.get('index.html').source
      .replace(/(src|href)="(?!data:)([^"]+)"/g, (_, attr, name) => attr + '="' + url(name.split('?')[0]) + '"')
      .replace('id="torch-versions">{}', 'id="torch-versions">' + JSON.stringify(assets))
      .replace('id="torch-sizes">{}', 'id="torch-sizes">' + JSON.stringify(sizes))
    const build = digest(html)
    const body = {
      'index.html': Buffer.from(html.replace('data-build=""', 'data-build="' + build + '"')),
      'style.css': Buffer.from(css),
      'version.json': Buffer.from(JSON.stringify({ build })),
    }
    hashes['index.html'] = build
    hashes['version.json'] = build
    return { hashes, body, files }
  }
  return () => {
    pending ??= scan().finally(() => {
      pending = null
    })
    return pending
  }
}

// 仅供没有动态入口的旧局域网服务。按它实际使用的 ETag 生成本机清单。
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url && process.argv.includes('--legacy-list')) {
  const { files } = await releases(root)()
  const list = {}
  for (const name of [...files.keys()].filter(asset).sort()) {
    const meta = await stat(join(root, name))
    list[name] = [meta.size, `W/"${meta.size.toString(16)}-${Math.trunc(meta.mtimeMs).toString(16)}"`, files.get(name).hash]
  }
  await writeFile(join(root, 'art/local-list.js'), JSON.stringify(list))
}

export async function publishTorch(destination) {
  cpSync(root, destination, {
    recursive: true,
    filter(path) {
      const entry = lstatSync(path)
      const file = relative(root, path).replaceAll('\\', '/')
      if (entry.isDirectory()) return !file || file === 'art' || file.startsWith('art/')
      return entry.isFile() && runtime(file)
    },
  })
  const { body } = await releases(destination)()
  for (const [name, bytes] of Object.entries(body)) await writeFile(join(destination, name), bytes)
}

export function torchHandler(directory = root) {
  const scan = releases(directory)
  let current
  return async (req, res, name) => {
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end()
    try {
      const file = decodeURIComponent(name) || 'index.html'
      if (!runtime(file) && file !== 'version.json') return res.writeHead(404).end()
      let absolute, info
      if (file !== 'version.json') {
        absolute = await realpath(join(directory, file))
        const own = relative(directory, absolute)
        if (own.startsWith('..') || isAbsolute(own)) return res.writeHead(404).end()
        info = await stat(absolute, { bigint: true })
        if (!info.isFile()) return res.writeHead(404).end()
      }
      if (file === 'index.html' || !info || current?.files.get(file)?.stamp !== stampOf(info)) {
        current = await scan()
      }
      await serve(req, res, file, current, absolute, info)
    } catch {
      if (!res.headersSent && !res.destroyed) res.writeHead(404).end()
      else res.destroy()
    }
  }
}
export const serveTorch = torchHandler()

async function serve(req, res, file, release, absolute, info) {
  const bytes = release.body[file]
  const hash = release.hashes[file]
  if (!hash) return res.writeHead(404).end()
  const version = new URL(req.url, 'http://local').searchParams.get('v')
  const entry = file === 'index.html' || file === 'version.json'
  // 已打开的旧页面可能在部署后才请求某个模型，不能把新包永久写到旧地址。
  if (!entry && /^[a-f0-9]{20}$/.test(version) && version !== hash) {
    return res.writeHead(409, { 'Cache-Control': 'no-store' }).end()
  }
  const compressed =
    /\bgzip\b/.test(req.headers['accept-encoding'] || '') && /\.(js|html|css|svg)$/.test(file)
  const tag = `W/"${hash}"`
  res.setHeader('Cache-Control', !entry && version === hash ? 'private, max-age=31536000, immutable' : 'no-cache')
  res.setHeader('ETag', tag)
  res.setHeader('Vary', 'Accept-Encoding')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  if (req.headers['if-none-match'] === tag) return res.writeHead(304).end()
  res.setHeader('Content-Type', types[extname(file)])
  if (compressed) res.setHeader('Content-Encoding', 'gzip')
  else res.setHeader('Content-Length', bytes?.length ?? Number(info.size))
  if (req.method === 'HEAD') return res.end()
  if (bytes && !compressed) return res.end(bytes)
  const stream = bytes ? [bytes] : createReadStream(absolute)
  if (compressed) await pipeline(stream, createGzip({ level: 2 }), res)
  else await pipeline(stream, res)
}
