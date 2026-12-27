import { readTerrain, writeTerrain, makePathing } from './terrain.js'
import { writeObjects } from './placements.js'

export function openMap(w3x, bytes, catalog, name) {
  let map, terrain
  if (String.fromCharCode(...bytes.subarray(0, 4)) === 'W3E!') terrain = readTerrain(bytes)
  else {
    map = new w3x.Map()
    map.load(bytes, true)
    const file = map.get('war3map.w3e')
    if (!file) throw Error('这张地图缺少 war3map.w3e')
    terrain = readTerrain(new Uint8Array(file.arrayBuffer()))
  }
  if (
    !catalog.sets[terrain.tileset] ||
    terrain.tiles.some((t) => !catalog.tiles[t]) ||
    terrain.cliffs.some((t) => !catalog.cliffs[t])
  )
    throw Error('本地资源库中缺少该图使用的地形贴图')
  const paths = map?.get('war3map.wpm')
  if (paths) {
    const p = new w3x.wpm.File()
    p.load(paths.arrayBuffer())
    if (p.size[0] === terrain.width * 4 && p.size[1] === terrain.height * 4)
      terrain.pathing = p.pathing.slice()
  }
  terrain.pathing ??= makePathing(terrain, catalog)
  const starts = []
  if (map) {
    const info = map.getMapInformation()
    for (const player of info?.players || [])
      starts.push(player.startLocation.map((value, i) => (value - terrain.center[i]) / 128))
  }
  return { terrain, name, original: map ? bytes : null, starts }
}

const text = (s) => new TextEncoder().encode(s)
function blankMap(p, terrain, name) {
  const { width, height, tileset } = terrain
  const map = new p.Map()
  map.archive.resizeHashtable(64)
  const info = new p.w3i.File()
  Object.assign(info, {
    version: 25,
    saves: 1,
    editorVersion: 6052,
    tileset,
    name,
    author: 'War Atlas',
    recommendedPlayers: '1',
    campaignBackground: -1,
    loadingScreen: -1,
    flags: 0x8000,
  })
  info.waterVertexColor.fill(255)
  info.fogColor.set([0, 0, 0, 255])
  info.fogHeight.set([3000, 5000])
  const x = (width / 2 - 10) * 128,
    y = (height / 2 - 6) * 128,
    t = (height / 2 - 10) * 128
  info.cameraBoundsComplements.set([6, 6, 4, 8])
  info.cameraBounds.set([-x, -y, x, t, -x, t, x, -y])
  info.playableSize.set([width - 12, height - 12])
  const player = Object.assign(new p.w3i.Player(), { name: 'Player 1', type: 1, race: 1 })
  info.players.push(player)
  info.forces.push(Object.assign(new p.w3i.Force(), { playerMasks: 1, name: 'Team 1' }))
  Object.assign(map, { name, maxPlayers: 1, flags: info.flags })
  map.set('war3map.w3i', info.save())
  const scenery = new p.doo.File()
  scenery.version = 8
  scenery.u1[0] = 11
  map.set('war3map.doo', scenery.save(127))
  const units = new p.unitsdoo.File()
  const start = Object.assign(new p.unitsdoo.Unit(), {
    id: 'sloc',
    flags: 2,
    angle: 1.5 * Math.PI,
    hitpoints: 0,
    mana: 0,
    droppedItemTable: -1,
    customTeamColor: -1,
    waygate: -1,
  })
  start.level[0] = 1
  units.units.push(start)
  map.set('war3mapUnits.doo', units.save(127))
  const icons = new p.mmp.File(),
    icon = new p.mmp.MinimapIcon()
  icon.type = 2
  icon.location.set([128, Math.round(128 - 512 / (height - 12))])
  icon.color.set([3, 3, 255, 255])
  icons.icons.push(icon)
  map.set('war3map.mmp', icons.save())
  for (const [ext, version] of [
    ['wtg', 7],
    ['wct', 1],
    ['w3r', 5],
    ['w3c', 0],
  ]) {
    const file = new p[ext].File()
    file.version = version
    map.set('war3map.' + ext, file.save())
  }
  map.set('war3map.shd', new Uint8Array(width * height * 16))
  map.set('war3map.wts', text('\r\n'))
  map.set(
    'war3map.j',
    text(
      [
        'function config takes nothing returns nothing',
        'call SetPlayers(1)',
        'call SetTeams(1)',
        'call DefineStartLocation(0,0.,0.)',
        'call SetPlayerStartLocation(Player(0),0)',
        'call SetPlayerController(Player(0),MAP_CONTROL_USER)',
        'endfunction',
        'function main takes nothing returns nothing',
        'call SetCameraBounds(' +
          Array.from(info.cameraBounds)
            .map((n) => n + '.')
            .join(',') +
          ')',
        'call InitBlizzard()',
        'endfunction',
        '',
      ].join('\r\n')
    )
  )
  return map
}

// BLP1 with an opaque 8-bit palette. The image is north-up, like the
// editor minimap. Store a complete chain for clients that request mipmaps.
export function minimapBlp(rgba) {
  const size = 256
  let w = size,
    offset = 156 + 1024
  const bytes = new Uint8Array(offset + 87381),
    v = new DataView(bytes.buffer)
  bytes.set(text('BLP1'))
  for (const [i, n] of [1, 0, w, w, 5, 1].entries()) v.setUint32(4 + i * 4, n, true)
  for (let i = 0; i < 256; i++)
    bytes.set(
      [(i & 3) * 85, Math.round((((i >> 2) & 7) * 255) / 7), Math.round(((i >> 5) * 255) / 7), 255],
      156 + 4 * i
    )
  for (let n = 0; w >= 1; n++, w >>= 1) {
    v.setUint32(28 + n * 4, offset, true)
    v.setUint32(92 + n * 4, w * w, true)
    for (let y = 0; y < w; y++)
      for (let x = 0; x < w; x++) {
        const i = 4 * ((y << n) * size + (x << n))
        bytes[offset++] = (rgba[i] & 224) | ((rgba[i + 1] >> 3) & 28) | (rgba[i + 2] >> 6)
      }
  }
  return bytes.subarray(0, offset)
}
export function exportMap(p, doc, preview) {
  const { terrain, original, name } = doc
  let map
  if (original) {
    map = new p.Map()
    map.load(original.slice(), false)
  } else {
    if (terrain.width < 32 || terrain.height < 32 || terrain.width % 32 || terrain.height % 32)
      throw Error('新地图须使用 32 的倍数，可先导出 W3E')
    map = blankMap(p, terrain, name.replace(/\.\w+$/, ''))
  }
  const w3e = writeTerrain(terrain)
  const pathing = new p.wpm.File()
  pathing.size.set([terrain.width * 4, terrain.height * 4])
  pathing.pathing = terrain.pathing
  const wpm = pathing.save()
  map.set('war3map.w3e', w3e)
  map.set('war3map.wpm', wpm)
  if (preview) map.set('war3mapMap.blp', minimapBlp(preview))
  const files = writeObjects(p, map, doc)
  const result = map.save()
  // Reject an incomplete archive rather than offering it for download.
  const check = new p.Map()
  check.load(result, true)
  for (const [file, expected] of [['war3map.w3e', w3e], ['war3map.wpm', wpm], ...files]) {
    const actual = new Uint8Array(check.get(file).arrayBuffer())
    if (actual.length !== expected.length || actual.some((b, i) => b !== expected[i]))
      throw Error('导出校验失败，请先下载 W3E 地形')
  }
  if (preview && !check.get('war3mapMap.blp')?.arrayBuffer()?.byteLength) throw Error('小地图写入失败')
  return result
}
