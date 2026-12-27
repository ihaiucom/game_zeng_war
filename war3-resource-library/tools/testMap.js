import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import viewer from 'mdx-m3-viewer'
import { readTerrain } from '../shared/terrain.js'
import { categories, placement } from '../shared/placements.js'
import { exportMap } from '../shared/mapFile.js'
import { out } from './assets.js'

const client = process.env.WAR3_CLIENT || 'E:/game/War3_1.27/Warcraft III Frozen Throne'
const number = (x, min, max) => {
  if (!Number.isFinite(x) || x < min || x > max) throw Error('地图对象属性超出范围')
  return x
}
export function testArchive(data) {
  const terrain = readTerrain(Buffer.from(data.terrain, 'base64'))
  if (
    !/^[A-Z]$/.test(terrain.tileset) ||
    [...terrain.tiles, ...terrain.cliffs].some((id) => !/^[a-zA-Z0-9_]{4}$/.test(id)) ||
    !terrain.center.every(Number.isFinite)
  )
    throw Error('仅支持经典地形')
  terrain.pathing = Uint8Array.from(Buffer.from(data.pathing, 'base64'))
  if (terrain.pathing.length !== terrain.width * terrain.height * 16 || data.objects.length > 30000)
    throw Error('地图数据不完整或物件过多')
  const allowed = Object.fromEntries(
    [...Object.keys(categories), 'skills'].map((name) => [
      name,
      new Set(JSON.parse(fs.readFileSync(path.join(out, name + '.json'))).map((r) => r.id)),
    ])
  )
  allowed.units.add('sloc')
  const check = (k, id) => {
    if (!Object.hasOwn(allowed, k) || !allowed[k].has(id))
      throw Error('客户端测试暂不支持自定义对象 ' + String(id).slice(0, 4))
    return id
  }
  const objects = data.objects.map((v, i) => {
    const o = placement(v.group, check(v.group, v.id), 'obj' + i, i, v)
    for (const k of ['x', 'y', 'alt', 'angle']) o[k] = number(v[k], -131072, 131072)
    for (const k of ['variation', 'life', 'mana', 'level', 'gold', 'acquire', 'player'])
      o[k] = Math.trunc(number(v[k], -2, 10000000))
    number(o.player, 0, 15)
    o.scale = [0, 1, 2].map((k) => number(v.scale[k], 0, 100))
    o.skills = v.skills
      .slice(0, 80)
      .map((s) => ({ id: check('skills', s.id), level: number(s.level, 0, 100), auto: !!s.auto }))
    o.inventory = v.inventory
      .slice(0, 6)
      .map((s) => ({ id: check('items', s.id), slot: number(s.slot, 0, 5) }))
    o.drops = v.drops.map((items) =>
      items.map((s) => ({ id: check('items', s.id), chance: number(s.chance, 0, 100) }))
    )
    return o
  })
  return exportMap(viewer.parsers.w3x, { terrain, objects, name: 'War Atlas Test.w3x' })
}
let launching = false
export async function launchTest(req) {
  if (launching) throw Error('已有测试正在准备或运行，请先退出测试窗口')
  const exe = path.resolve(client, 'War3.exe')
  if (!fs.existsSync(exe)) throw Error('未找到 War3.exe，请设置 WAR3_CLIENT')
  launching = true
  try {
    let size = 0
    const chunks = []
    for await (const chunk of req) {
      size += chunk.length
      if (size > 24 * 1024 * 1024) throw Error('测试地图过大')
      chunks.push(chunk)
    }
    const bytes = testArchive(JSON.parse(Buffer.concat(chunks)))
    const folder = path.resolve(client, 'Maps/Test')
    fs.mkdirSync(folder, { recursive: true })
    const target = path.join(folder, 'WarAtlas-' + Date.now() + '.w3x')
    fs.writeFileSync(target, bytes, { flag: 'wx' })
    const child = spawn(exe, ['-window', '-loadfile', path.relative(client, target)], {
      cwd: client,
      stdio: 'ignore',
      windowsHide: false,
    })
    const cleanup = () => {
      launching = false
      fs.rm(target, { force: true }, () => {})
    }
    child.once('exit', cleanup)
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve)
      child.once('error', (e) => {
        cleanup()
        reject(e)
      })
    })
    child.unref()
  } catch (e) {
    launching = false
    throw e
  }
}
