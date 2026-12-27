import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { gzipSync } from 'node:zlib'
import { zipSync, strToU8 } from 'fflate'
import { root, out, read, json, scan, parseModel, mapsDir } from './assets.js'
import { png } from './models.js'
import { HD, indexFiles, norm, resolveTexture, stem } from '../shared/catalog.js'
import './build.js'
import { convertData } from './data.js'
import { terrainCatalog, example, skirmishMap } from './terrain.js'
import { launchTest } from './testMap.js'

const port = Number(process.env.PORT || 4173)
const objects = ['buffs', 'items', 'destructibles', 'doodads']
const tables = ['units', 'skills', ...objects, 'mechanics', 'maps', 'models', 'textures']
const load = (f) => fs.readFileSync(path.join(out, f))
const needsDataUpdate = () => {
  const meta = JSON.parse(load('mechanics.json'))
  return (
    meta.previewVersion !== 6 ||
    !meta.revival ||
    meta.pawnItemRate === undefined ||
    meta.CallForHelp === undefined
  )
}
if (
  [...tables, 'coverage'].some(
    (name) => !objects.includes(name) && !fs.existsSync(path.join(out, name + '.json'))
  )
) {
  process.argv[2] = 'all'
  await import('./convert.js')
} else if (objects.some((name) => !fs.existsSync(path.join(out, name + '.json'))) || needsDataUpdate()) {
  convertData()
}

let models, textures, maps, support, sounds, cache, terrainCache
function refresh() {
  terrainCache = null
  const data = Object.fromEntries(tables.map((k) => [k, JSON.parse(load(k + '.json'))]))
  models = indexFiles(data.models)
  textures = indexFiles(data.textures)
  maps = indexFiles(data.maps)
  sounds = new Set(Object.values(data.mechanics.sounds.clips).flatMap((clip) => clip.files))
  support = new Map(scan(root, /\.slk$/i).map((f) => [norm(f), f]))
  cache = gzipSync(json(data), { level: 4 })
}
refresh()

function bundle(file) {
  const mdx = load('models/' + file)
  const model = parseModel(mdx)
  const meta = JSON.parse(load('models/' + file + '.json'))
  const missing = [],
    assets = {}
  for (const texture of model.textures) {
    if (!texture.path) continue
    const found = resolveTexture(textures, texture.path, norm(file).startsWith(HD), file)
    if (!found) {
      missing.push(texture.path)
      continue
    }
    texture.path = found.file.replace(/^_hd\.w3mod\//i, '')
    assets[texture.path] = read(found.file)
  }
  const name = stem(file)
  return zipSync(
    {
      ...assets,
      [name + '.mdx']: new Uint8Array(model.saveMdx()),
      [name + '.mdl']: strToU8(model.saveMdl()),
      [name + '.json']: strToU8(json({ ...meta, missing }, true)),
    },
    { level: 1 }
  )
}

let task = { running: false, message: '' }
function startJob(mode) {
  task = { running: true, message: '正在读取源文件' }
  const child = spawn(process.execPath, ['tools/convert.js', mode], { windowsHide: true })
  child.stdout.on('data', (x) => {
    task.message = x.toString().trim().split('\n').at(-1)
  })
  child.stderr.on('data', (x) => console.error(x.toString()))
  child.on('close', (code) => {
    try {
      if (code) throw Error('conversion failed')
      refresh()
      task = { running: false, message: '转换完成，请刷新资源库' }
    } catch (error) {
      console.error(error)
      task = { running: false, message: '转换失败，请查看终端日志' }
    }
  })
}
const mime = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  png: 'image/png',
  zip: 'application/zip',
  flac: 'audio/flac',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
}
const server = http.createServer(async (req, res) => {
  const send = (bytes, ext, status = 200) => {
    res.setHeader('Content-Type', mime[ext] || 'application/octet-stream')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Length', bytes.length)
    res.writeHead(status)
    res.end(bytes)
  }
  try {
    if (!['localhost:' + port, '127.0.0.1:' + port].includes(req.headers.host))
      return send(Buffer.from('Forbidden'), 'txt', 403)
    const { pathname, searchParams } = new URL(req.url, 'http://localhost')
    const [, kind, ...parts] = decodeURIComponent(pathname).split('/')
    const name = parts.join('/'),
      key = norm(name)
    if (
      req.method === 'POST' &&
      kind === 'convert' &&
      req.headers.origin === 'http://' + req.headers.host &&
      req.headers['x-war-atlas'] === '1' &&
      ['data', 'maps', 'models', 'png', 'all', 'audit'].includes(name)
    ) {
      if (!task.running) startJob(name)
      return send(Buffer.from(json(task)), 'json')
    }
    if (
      req.method === 'POST' &&
      pathname === '/test-map' &&
      req.headers.origin === 'http://' + req.headers.host &&
      req.headers['x-war-atlas'] === '1' &&
      req.headers['content-type'] === 'application/json'
    ) {
      try {
        await launchTest(req)
        return send(Buffer.from('OK'), 'txt')
      } catch (e) {
        return send(Buffer.from(e.message), 'txt', 400)
      }
    }
    if (req.method !== 'GET') return send(Buffer.from('Method not allowed'), 'txt', 405)
    if (kind === 'task') return send(Buffer.from(json(task)), 'json')
    if (kind === 'terrain') {
      if (name === 'catalog') {
        terrainCache ??= gzipSync(json(terrainCatalog(models, textures)))
        res.setHeader('Content-Encoding', 'gzip')
        return send(terrainCache, 'json')
      }
      if (name === 'example' && fs.existsSync(example)) return send(fs.readFileSync(example), 'w3x')
      if (name === 'skirmish' && fs.existsSync(skirmishMap)) return send(fs.readFileSync(skirmishMap), 'w3x')
      if (maps.has(key)) return send(fs.readFileSync(path.join(mapsDir, maps.get(key).file)), 'w3x')
    }
    if (kind === 'landscape') {
      res.setHeader('Content-Type', 'image/jpeg')
      return res.end(read('webui/common/homescreen.jpg'))
    }
    if (kind === 'catalog') {
      res.setHeader('Content-Encoding', 'gzip')
      return send(cache, 'json')
    }
    if (['/', '/app.css', '/app.js', '/viewer.js'].includes(pathname)) {
      const file = kind || 'index.html'
      return send(fs.readFileSync('dist/' + file), file.split('.').pop())
    }
    if (kind === 'table' && [...tables, 'coverage'].includes(name)) return send(load(name + '.json'), 'json')
    if (kind === 'support' && support.has(key)) return send(read(support.get(key)), 'slk')
    if (kind === 'sound' && sounds.has(key)) {
      res.setHeader('Cache-Control', 'private, max-age=3600')
      return send(read(key), key.split('.').pop())
    }
    if (kind === 'map' && maps.has(key)) {
      const row = maps.get(key)
      const layer = searchParams.get('layer')
      if (!layer) return send(load('maps/' + row.file + '.json'), 'json')
      if (row.layers.includes(layer)) return send(load('maps/' + row.file + '.' + layer + '.png'), 'png')
    }
    res.setHeader('Cache-Control', 'private, no-cache')
    const file = models.get(key)?.file
    if (file) {
      if (kind === 'model') return send(load('models/' + file), 'mdx')
      if (kind === 'meta') return send(load('models/' + file + '.json'), 'json')
      if (kind === 'mdl') return send(Buffer.from(parseModel(load('models/' + file)).saveMdl()), 'mdl')
      if (kind === 'bundle') return send(bundle(file), 'zip')
      if (kind === 'tracks') return send(Buffer.from(json(parseModel(load('models/' + file)))), 'json')
    }
    const tex = textures.get(key)?.file
    if (tex) {
      if (kind === 'raw') return send(read(tex), 'dds')
      if (kind === 'png' || kind === 'thumb') return send(await png(tex, kind === 'thumb'), 'png')
    }
    send(Buffer.from('Asset not found'), 'txt', 404)
  } catch (error) {
    console.error(req.url, error.message)
    send(Buffer.from('Cannot convert asset'), 'txt', 500)
  }
})
server.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port))
