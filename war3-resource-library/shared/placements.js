import { at, clamp, rampLayer } from './terrain.js'

export const categories = { units: '单位', destructibles: '可破坏物', items: '物品', doodads: '装饰物' }
export const isUnitFile = (o) => o.group === 'units' || o.group === 'items'
export const worldPos = (m, x, y) => ({
  x: Math.round(x * 128 + m.center[0]),
  y: Math.round(y * 128 + m.center[1]),
})
export const cellPos = (m, o) => [(o.x - m.center[0]) / 128, (o.y - m.center[1]) / 128]
export function ground(m, o) {
  const [x, y] = cellPos(m, o),
    i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j
  const z = (a, b) => rampLayer(m, a, b) - 2 + at(m, a, b).z
  return (
    128 *
    (z(i, j) * (1 - Math.max(u, v)) +
      z(i + 1, j + 1) * Math.min(u, v) +
      (u > v ? z(i + 1, j) * (u - v) : z(i, j + 1) * (v - u)))
  )
}
export function placement(group, id, key, number, where, options = {}) {
  return {
    key,
    number,
    group,
    id,
    x: where.x,
    y: where.y,
    alt: 0,
    angle: 270,
    scale: [1, 1, 1],
    variation: 0,
    player: group === 'items' ? 15 : 0,
    life: group === 'doodads' ? 255 : group === 'destructibles' ? 100 : -1,
    mana: -1,
    level: 1,
    gold: 12500,
    acquire: -1,
    skills: [],
    inventory: [],
    drops: [],
    ...options,
  }
}
function loadFiles(p, map) {
  const units = new p.unitsdoo.File(),
    scene = new p.doo.File()
  scene.version = 8
  scene.u1[0] = 11
  const info = map.getMapInformation()
  const version = info?.getBuildVersion() || 127
  const dropTables = new Map(info?.randomItemTables?.map((t) => [t.id, t.sets]))
  const a = map.get('war3mapUnits.doo'),
    b = map.get('war3map.doo')
  if (a) units.load(a.arrayBuffer(), version)
  if (b) scene.load(b.arrayBuffer(), version)
  return { units, scene, version, dropTables }
}
function readDrops(sets) {
  return sets.map((set) => set.items.map(({ id, chance }) => ({ id, chance })))
}
export function readObjects(p, doc, db) {
  if (doc.objects) return doc.objects
  if (!doc.original)
    return (doc.objects = [
      placement('units', 'sloc', 'u0', 0, { x: 0, y: 0 }, { life: 0, mana: 0, level: 0 }),
    ])
  const map = new p.Map()
  map.load(doc.original, true)
  const { units, scene, dropTables } = loadFiles(p, map)
  const types = new Set(db.destructibles.map((r) => r.id))
  function read(r, index, unit) {
    const group = unit
      ? db.item.has(r.id)
        ? 'items'
        : 'units'
      : types.has(r.id)
        ? 'destructibles'
        : 'doodads'
    const [x, y, z] = r.location,
      number = unit ? r.creationNumber : r.editorId
    const table = unit ? r.droppedItemTable : r.itemTable
    const o = placement(
      group,
      r.id,
      (unit ? 'u' : 'd') + index,
      number,
      { x, y },
      {
        index,
        angle: (r.angle * 180) / Math.PI,
        variation: r.variation,
        scale: Array.from(r.scale),
        life: unit ? r.hitpoints : r.life,
        alt: z - ground(doc.terrain, { x, y }),
        drops: readDrops(dropTables.get(table) || r.droppedItemSets || r.itemSets),
        ...(dropTables.has(table) ? { dropTable: table } : {}),
      }
    )
    if (unit)
      Object.assign(o, {
        player: r.player,
        mana: r.mana,
        gold: r.goldAmount,
        acquire: r.targetAcquisition,
        level: r.heroLevel,
        skills: r.modifiedAbilities.map((a) => ({ id: a.id, level: a.heroLevel, auto: a.activeForAutocast })),
        inventory: r.itemsInInventory.map(({ slot, id }) => ({ slot, id })),
      })
    return o
  }
  return (doc.objects = [
    ...units.units.map((r, i) => read(r, i, true)),
    ...scene.doodads.map((r, i) => read(r, i, false)),
  ])
}

function assignObject(p, m, r, o, version, dropTables) {
  const unit = isUnitFile(o)
  if (!r) {
    r = unit ? new p.unitsdoo.Unit() : new p.doo.Doodad()
    r.flags = 2
    if (version > 131) r.skin = o.id
    if (unit) {
      r.customTeamColor = -1
      r.waygate = -1
      r.droppedItemTable = -1
      r.level[0] = 1
    }
  }
  r.id = o.id
  r.variation = o.variation
  r.location.set([o.x, o.y, ground(m, o) + o.alt])
  r.scale.set(o.scale)
  r.angle = (o.angle * Math.PI) / 180
  const SetType = unit ? p.unitsdoo.DroppedItemSet : p.doo.RandomItemSet,
    Item = unit ? p.unitsdoo.DroppedItem : p.doo.RandomItem
  // Retain the shared table unless this instance's drops were edited.
  const shared = dropTables.get(o.dropTable)
  const linked = shared && JSON.stringify(readDrops(shared)) === JSON.stringify(o.drops)
  r[unit ? 'droppedItemTable' : 'itemTable'] = linked ? o.dropTable : -1
  const drops = (linked ? [] : o.drops).map((items) =>
    Object.assign(new SetType(), {
      items: items.map(({ id, chance }) => Object.assign(new Item(), { id, chance })),
    })
  )
  if (unit) {
    Object.assign(r, {
      player: o.player,
      hitpoints: o.life,
      mana: o.mana,
      heroLevel: o.level,
      goldAmount: o.gold,
      targetAcquisition: o.acquire,
      creationNumber: o.number,
      droppedItemSets: drops,
    })
    r.itemsInInventory = o.inventory.map(({ id, slot }) =>
      Object.assign(new p.unitsdoo.InventoryItem(), { id, slot })
    )
    r.modifiedAbilities = o.skills.map(({ id, level, auto }) =>
      Object.assign(new p.unitsdoo.ModifiedAbility(), { id, heroLevel: level, activeForAutocast: +!!auto })
    )
  } else Object.assign(r, { editorId: o.number, life: o.life, itemSets: drops })
  return r
}

export function writeObjects(p, map, doc) {
  if (!doc.objects || (doc.original && !doc.objectsEdited && !doc.terrainEdited)) return []
  const { units, scene, version, dropTables } = loadFiles(p, map)
  const changed = []
  for (const [unit, file, prop, key] of [
    [true, units, 'units', 'war3mapUnits.doo'],
    [false, scene, 'doodads', 'war3map.doo'],
  ]) {
    const raw = file[prop]
    file[prop] = doc.objects
      .filter((o) => isUnitFile(o) === unit)
      .map((o) => {
        const r = doc.original ? raw[o.index] : null
        if (r && !o.edited) {
          if (doc.terrainEdited) r.location[2] = ground(doc.terrain, o) + o.alt
          return r
        }
        return assignObject(p, doc.terrain, r, o, version, dropTables)
      })
    const bytes = file.save(version)
    map.set(key, bytes)
    changed.push([key, bytes])
  }
  const script = map.get('war3map.j')?.text() || ''
  if (!doc.original || script.startsWith('// War Atlas preview')) {
    writePreview(p, map, doc)
  }
  return changed
}

// The native test archive is built from data, never executable text from an uploaded map.
const raw = (id) => {
  if (!/^[0-9A-Za-z_]{4}$/.test(id)) throw Error('不支持的对象 ID')
  return "'" + id + "'"
}
const num = (v) => {
  if (!Number.isFinite(v) || Math.abs(v) > 1e8) throw Error('属性数值无效')
  return v.toFixed(3)
}
const integer = (v) => {
  num(v)
  return Math.trunc(v)
}
function writePreview(p, map, doc) {
  const info = map.getMapInformation(),
    objects = doc.objects
  const players = new Map([[0, [0, 0]]])
  for (const o of objects)
    if (o.group === 'units' && o.player >= 0 && o.player < 12 && (!players.has(o.player) || o.id === 'sloc'))
      players.set(o.player, [o.x, o.y])
  const ids = [...players.keys()].sort((a, b) => a - b)
  info.players = ids.map((id) => {
    const v = Object.assign(new p.w3i.Player(), {
      id,
      type: id === 0 ? 1 : 2,
      race: 1,
      isFixedStartPosition: 1,
      name: 'Player ' + (id + 1),
    })
    v.startLocation.set(players.get(id))
    return v
  })
  info.forces = [
    Object.assign(new p.w3i.Force(), {
      playerMasks: ids.reduce((v, id) => v | (1 << id), 0),
      name: 'Players',
    }),
  ]
  map.maxPlayers = ids.length
  map.set('war3map.w3i', info.save())
  const script = [
    '// War Atlas preview',
    'function config takes nothing returns nothing',
    'call SetPlayers(' + ids.length + ')',
    'call SetTeams(' + ids.length + ')',
  ]
  ids.forEach((id, i) => {
    const [x, y] = players.get(id)
    script.push(
      'call DefineStartLocation(' + i + ',' + num(x) + ',' + num(y) + ')',
      'call SetPlayerStartLocation(Player(' + id + '),' + i + ')',
      'call SetPlayerTeam(Player(' + id + '),' + i + ')',
      'call SetPlayerController(Player(' + id + '),MAP_CONTROL_' + (id === 0 ? 'USER' : 'COMPUTER') + ')'
    )
  })
  script.push(
    'endfunction',
    'function main takes nothing returns nothing',
    'local unit u',
    'local item it',
    'call SetCameraBounds(' + Array.from(info.cameraBounds, num).join(',') + ')',
    'call SetDayNightModels("Environment\\\\DNC\\\\DNCLordaeron\\\\DNCLordaeronTerrain\\\\DNCLordaeronTerrain.mdl","Environment\\\\DNC\\\\DNCLordaeron\\\\DNCLordaeronUnit\\\\DNCLordaeronUnit.mdl")',
    'call InitBlizzard()',
    'call FogEnable(false)',
    'call FogMaskEnable(false)'
  )
  for (const o of objects) {
    if (!isUnitFile(o) || o.id === 'sloc') continue
    const location = raw(o.id) + ',' + num(o.x) + ',' + num(o.y)
    if (o.group === 'items') {
      script.push('set it=CreateItem(' + location + ')')
      continue
    }
    script.push('set u=CreateUnit(Player(' + integer(o.player) + '),' + location + ',' + num(o.angle) + ')')
    if (o.level > 1) script.push('call SetHeroLevel(u,' + integer(o.level) + ',false)')
    if (o.life >= 0) script.push('call SetUnitLifePercentBJ(u,' + num(o.life) + ')')
    if (o.mana >= 0) script.push('call SetUnitState(u,UNIT_STATE_MANA,' + num(o.mana) + ')')
    if (o.scale.some((v) => v !== 1)) script.push('call SetUnitScale(u,' + o.scale.map(num).join(',') + ')')
    if (o.alt) script.push('call SetUnitFlyHeight(u,' + num(o.alt) + ',0.)')
    if (o.acquire >= 0) script.push('call SetUnitAcquireRange(u,' + num(o.acquire) + ')')
    if (o.id === 'ngol' || o.id === 'ugol') script.push('call SetResourceAmount(u,' + integer(o.gold) + ')')
    for (const s of o.skills) {
      if (s.level > 0)
        script.push(
          'call UnitAddAbility(u,' + raw(s.id) + ')',
          'call SetUnitAbilityLevel(u,' + raw(s.id) + ',' + integer(s.level) + ')'
        )
    }
    for (const it of o.inventory)
      script.push('call UnitAddItemToSlotById(u,' + raw(it.id) + ',' + integer(it.slot) + ')')
  }
  const center = objects.find((o) => o.group === 'units' && o.player === 0 && o.id !== 'sloc')
  const [x, y] = center ? [center.x, center.y] : players.get(0)
  script.push(
    'call PanCameraTo(' + num(x) + ',' + num(y) + ')',
    'set u=null',
    'set it=null',
    'endfunction',
    ''
  )
  map.set('war3map.j', new TextEncoder().encode(script.join('\r\n')))
}
