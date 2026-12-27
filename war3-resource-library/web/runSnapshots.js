import { rebuildObstacles } from './navigation.js'
import { installTownBell } from './militia.js'
import { writeTerrain } from '../shared/terrain.js'

const version = 1

// A source URL may point to a different draft after editing. Check both
// obstacle layers and placements before reconnecting actors to the document.
export function mapIdentity(doc) {
  const { terrain, objects } = doc
  let sum = 2166136261
  function add(data) {
    for (let i = 0; i < data.length; i++) sum = Math.imul(sum ^ data[i], 16777619)
  }
  // A new, unsaved blank map randomizes the cosmetic tile variants on load.
  if (doc.original || doc.terrainEdited) add(writeTerrain(terrain))
  add(terrain.pathing)
  add(new TextEncoder().encode(JSON.stringify(objects)))
  return [doc.name, terrain.tileset, terrain.width, terrain.height, sum].join('/')
}

// The IndexedDB put below clones the graph as a single value. Shared actor,
// inventory and skill references, cycles, Sets and infinite timers survive.
// Do not serialize pathfinder functions or duplicate the terrain and catalog.
export function captureRun(w, map) {
  const { m, movement, mechanics, itemCatalog, clearance, blocks, hover, ...state } = w.run
  return {
    meta: { version, map, time: state.time, updated: Date.now() },
    state,
    selected: w.selected,
    camera: w.view?.cameraState(),
    sound: w.sound,
    display: w.display,
  }
}

export function restoreRun(w, snapshot, map) {
  if (!snapshot || snapshot.meta?.version !== version) throw Error('快照格式不兼容')
  if (map !== snapshot.meta.map) throw Error('地图已修改，无法恢复这份快照')
  const { state, selected, camera } = snapshot
  if (!Array.isArray(state?.actors) || !Number.isFinite(state.time) || !(selected instanceof Set))
    throw Error('快照数据不完整')
  const sources = new Map(w.doc.objects.map((o) => [o.key, o]))
  for (const a of state.actors) {
    // Older saves rotated the entire building towards its last target.
    if (a.row?.building && a.source?.angle != null) a.angle = a.source.angle
    if (a.runtime || a.temporary) continue
    const source = sources.get(a.key)
    if (!source || source.id !== a.source?.id) throw Error('快照与当前地图的对象不匹配')
    a.source = source
    // Older snapshots tracked the chased unit but not the camp position.
    if (a.player === 12 && a.autoTarget && !a.guard) a.guard = { x: source.x, y: source.y }
  }
  state.m = w.doc.terrain
  state.movement = w.movement
  state.mechanics = w.db.mechanics
  state.itemCatalog = w.db.item
  installTownBell(w, state)
  state.paused = true
  // Don't call prepareRun: starting bases, orders in transit and the exact
  // waypoints around obstacles are already present.
  rebuildObstacles(state)
  Object.assign(w, {
    run: state,
    last: null,
    opening: state.opening,
    selected,
    sound: snapshot.sound,
    ghost: null,
    pick: null,
    rotation: false,
    marker: null,
    pos: null,
    hits: [],
  })
  w.view?.cursor(null, {})
  if (camera) w.view?.restoreCamera(camera)
  w.update()
}

// Use a separate database so a tab running an older build can't block an
// upgrade of the editor's draft store. Each map has two bounded save slots.
let pending
export function openSnapshots() {
  if (!pending)
    pending = new Promise((resolve, reject) => {
      const request = indexedDB.open('war-atlas-runs', 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('runs')
        request.result.createObjectStore('times')
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  return pending
}

export function readSnapshot(db, source, slot, summary = false) {
  return new Promise((resolve, reject) => {
    const name = summary ? 'times' : 'runs'
    const req = db.transaction(name).objectStore(name).get([source, slot])
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export function writeSnapshot(db, source, slot, snapshot) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['runs', 'times'], 'readwrite')
    const key = [source, slot]
    tx.oncomplete = () => resolve(snapshot.meta)
    tx.onabort = () => reject(tx.error)
    tx.objectStore('runs').put(snapshot, key)
    tx.objectStore('times').put(snapshot.meta, key)
    tx.commit?.()
  })
}
