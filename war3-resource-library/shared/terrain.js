// Coordinates increase east and north. A w by h map has (w+1)*(h+1)
// independently editable W3E corners and 4x4 WPM samples per cell.
export const clamp = (x, min, max) => Math.min(max, Math.max(min, x))
export const height = (c) => c.layer - 2 + c.z
export const indexOf = (m, x, y) => y * (m.width + 1) + x
export const at = (m, x, y) => m.points[indexOf(m, clamp(x, 0, m.width), clamp(y, 0, m.height))]
export const cell = (m, x, y) => [at(m, x, y), at(m, x, y + 1), at(m, x + 1, y + 1), at(m, x + 1, y)]
export const lerp = (a, b, t) => a + (b - a) * t
export const bilinear = (a, b, c, d, u, v) => lerp(lerp(a, d, u), lerp(b, c, u), v)

export function readTerrain(bytes) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let off = 0
  const id = (n = 4) => {
    const s = String.fromCharCode(...bytes.subarray(off, off + n))
    off += n
    return s
  }
  const int = () => {
    off += 4
    return data.getInt32(off - 4, true)
  }
  const list = () => {
    const n = int()
    if (n < 1 || n > 16) throw Error('不支持的地形贴图数量')
    return Array.from({ length: n }, () => id())
  }
  if (id() !== 'W3E!') throw Error('文件缺少有效的 W3E 地形')
  const version = int(),
    tileset = id(1),
    custom = int(),
    tiles = list(),
    cliffs = list(),
    width = int() - 1,
    height = int() - 1
  const center = [data.getFloat32(off, true), data.getFloat32(off + 4, true)]
  off += 8
  const count = (width + 1) * (height + 1)
  if (width < 1 || height < 1 || width > 512 || height > 512 || off + count * 7 !== bytes.length)
    throw Error('仅支持经典 7 字节地形，最大 512 × 512 格')
  const points = []
  for (let i = 0; i < count; i++, off += 7) {
    const water = data.getUint16(off + 2, true),
      flags = bytes[off + 4],
      variation = bytes[off + 5],
      level = bytes[off + 6]
    points.push({
      z: (data.getInt16(off, true) - 8192) / 512,
      w: ((water & 16383) - 8192) / 512,
      edge: water & 49152,
      tile: flags & 15,
      ramp: !!(flags & 16),
      blight: !!(flags & 32),
      water: !!(flags & 64),
      boundary: !!(flags & 128),
      variation: variation & 31,
      cv: variation >> 5,
      cliff: level >> 4,
      layer: level & 15,
    })
  }
  return { version, tileset, custom, tiles, cliffs, width, height, center, points }
}
export function writeTerrain(m) {
  const bytes = new Uint8Array(37 + 4 * (m.tiles.length + m.cliffs.length) + 7 * m.points.length)
  const data = new DataView(bytes.buffer)
  let off = 0
  const id = (s) => {
    for (const c of s) bytes[off++] = c.charCodeAt(0)
  }
  const int = (n) => {
    data.setInt32(off, n, true)
    off += 4
  }
  id('W3E!')
  int(m.version)
  id(m.tileset)
  int(m.custom)
  for (const a of [m.tiles, m.cliffs]) {
    int(a.length)
    a.forEach(id)
  }
  int(m.width + 1)
  int(m.height + 1)
  for (const x of m.center) {
    data.setFloat32(off, x, true)
    off += 4
  }
  for (const p of m.points) {
    data.setInt16(off, Math.round(p.z * 512) + 8192, true)
    data.setUint16(off + 2, p.edge | clamp(Math.round(p.w * 512) + 8192, 0, 16383), true)
    bytes[off + 4] =
      p.tile | (p.ramp ? 16 : 0) | (p.blight ? 32 : 0) | (p.water ? 64 : 0) | (p.boundary ? 128 : 0)
    bytes[off + 5] = p.variation | (p.cv << 5)
    bytes[off + 6] = p.layer | (p.cliff << 4)
    off += 7
  }
  return bytes
}

export function newTerrain(catalog, tileset, width, height, level = 2, water = 0, tile = 0) {
  const set = catalog.sets[tileset]
  const points = Array.from({ length: (width + 1) * (height + 1) }, (_, i) => {
    const x = i % (width + 1),
      y = Math.floor(i / (width + 1))
    return {
      tile,
      layer: level,
      z: 0,
      w: level - 2 + water,
      edge: x < 6 || x >= width - 6 || y < 4 || y >= height - 8 ? 16384 : 0,
      ramp: false,
      blight: false,
      water: !!water,
      boundary: false,
      variation: Math.random() < 0.55 ? 16 : i % 16,
      cv: 0,
      cliff: 15,
    }
  })
  return {
    version: 11,
    tileset,
    tiles: [...set.tiles],
    cliffs: [...set.cliffs],
    custom: 0,
    width,
    height,
    center: [-width * 64, -height * 64],
    points,
  }
}

export function footprint(m, x, y, brush) {
  const n = brush.size,
    r = n / 2,
    offset = n % 2 ? 0 : 0.5
  const cx = Math.round(x - offset) + offset,
    cy = Math.round(y - offset) + offset
  const samples = []
  for (let j = Math.max(0, Math.ceil(cy - r + 0.01)); j <= Math.min(m.height, cy + r - 0.01); j++) {
    for (let i = Math.max(0, Math.ceil(cx - r + 0.01)); i <= Math.min(m.width, cx + r - 0.01); i++) {
      const d = brush.square ? Math.max(Math.abs(i - cx), Math.abs(j - cy)) : Math.hypot(i - cx, j - cy)
      if (d <= r + 0.001) samples.push({ x: i, y: j, weight: Math.cos((d / r) * 1.4) ** 2 })
    }
  }
  return { cx, cy, samples }
}

// WorldEdit ramps span two cells, with height stored as a low, low,
// high triplet. Interpolate the shared middle row for rendering and pathing.
export function rampLayer(m, x, y) {
  const c = at(m, x, y)
  if (!c.ramp) return c.layer
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
  ]) {
    const a = at(m, x - dx, y - dy),
      b = at(m, x + dx, y + dy)
    if (a === c || b === c || !a.ramp || !b.ramp || a.layer === b.layer) continue
    if (c.layer === Math.min(a.layer, b.layer) && Math.abs(a.layer - b.layer) <= 2)
      return (a.layer + b.layer) / 2
  }
  return c.layer
}
const cellOffsets = [
  [0, 0],
  [0, 1],
  [1, 1],
  [1, 0],
]
// Both low and high ends of a ramp have a two-cell side wall.
function rampSide(m, x, y, pts) {
  for (const [a, b] of [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
  ]) {
    if (!pts[a].ramp || !pts[b].ramp || pts[a].layer !== pts[b].layer) continue
    const [i, j] = cellOffsets[a],
      [u, v] = cellOffsets[b]
    for (const p of [at(m, x + 2 * i - u, y + 2 * j - v), at(m, x + 2 * u - i, y + 2 * v - j)]) {
      if (p.ramp && p.layer > pts[a].layer) return true
    }
  }
  return false
}
export function pathBits(m, catalog, x, y, pts = cell(m, x, y)) {
  const base = pts[0],
    tex = catalog.tiles[m.tiles[base.tile]]
  const ramp = pts.every((p) => p.ramp)
  const drop = pts.some((p) => p.layer !== base.layer) && !ramp
  const side = !ramp && pts.some((p) => p.ramp) && rampSide(m, x, y, pts)
  const wet = pts.some((p) => p.water)
  const water = catalog.sets[m.tileset].water
  const onEdge = base.edge || pts.some((p) => p.boundary)
  const z = ramp
      ? cellOffsets.map(([i, j], k) => rampLayer(m, x + i, y + j) - 2 + pts[k].z)
      : pts.map(height),
    levels = pts.map((p) => p.w)
  const steep = !ramp && Math.max(...z) - Math.min(...z) > 0.5
  const submerged = drop && pts.every((p) => p.water && p.w + water.height > height(p))
  const bits = []
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 4; i++) {
      const u = (i + 0.5) / 4,
        v = (j + 0.5) / 4
      const n = v < 0.5 ? (u < 0.5 ? 0 : 3) : u < 0.5 ? 1 : 2,
        nearest = pts[n]
      const depth = wet ? bilinear(...levels, u, v) + water.height - (ramp ? z[n] : bilinear(...z, u, v)) : 0
      const deepShore =
        submerged || (drop && nearest.water && nearest.w + water.height - height(nearest) > 0.5)
      const wall = (drop && !deepShore) || onEdge || side
      let b = nearest.blight ? 32 : 0
      if ((depth <= 0 && !deepShore) || wall || ramp) b |= 64
      if (wall || (water.impassable && depth > 0)) b |= 128
      if (wall || deepShore || depth > 0.5 || !tex?.walk || (water.impassable && depth > 0)) b |= 2
      if (onEdge || !tex?.fly) b |= 4
      if (wall || deepShore || depth > 0 || !tex?.build || steep) b |= 8
      bits.push(b)
    }
  return bits
}
export function makePathing(m, catalog) {
  const bytes = new Uint8Array(m.width * m.height * 16)
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) {
      const bits = pathBits(m, catalog, x, y)
      for (let j = 0; j < 4; j++) bytes.set(bits.slice(j * 4, j * 4 + 4), ((y * 4 + j) * m.width + x) * 4)
    }
  return bytes
}

const offsets = [
  [-1, 0],
  [1, 0],
  [0, 1],
  [0, -1],
]
const deltas = { down2: -2, down: -1, level: 0, up: 1, up2: 2, shallow: -1, deep: -2 }
export function beginStroke(m, brush, x, y) {
  const c = at(m, Math.round(x), Math.round(y))
  const amount = deltas[brush.cliff] ?? 0
  const water = brush.cliff === 'shallow' || brush.cliff === 'deep'
  const surface = water && c.water ? c.w + 2 : c.layer
  const target = clamp(Math.round(surface + amount), 0, 15)
  return {
    brush: { ...brush },
    start: { ...c },
    target,
    waterLevel: water ? target - 2 - amount : c.w,
    before: new Map(),
    paths: new Map(),
    affected: new Set(),
    last: null,
    visits: new Set(),
  }
}
function mark(m, s, x, y, props) {
  if (x < 0 || y < 0 || x > m.width || y > m.height) return
  const i = indexOf(m, x, y),
    c = m.points[i]
  if (!Object.keys(props).some((k) => props[k] !== c[k])) return
  if (!s.before.has(i)) s.before.set(i, { ...c })
  if (!s.region) s.region = [x, y, x, y]
  const r = s.region
  r[0] = Math.min(x, r[0])
  r[1] = Math.min(y, r[1])
  r[2] = Math.max(x, r[2])
  r[3] = Math.max(y, r[3])
  const pad = c.ramp || props.ramp ? 1 : 0
  if (pad) s.rampsChanged = true
  Object.assign(c, props)
  for (let yy = Math.max(0, y - 1 - pad); yy <= Math.min(y + pad, m.height - 1); yy++)
    for (let xx = Math.max(0, x - 1 - pad); xx <= Math.min(x + pad, m.width - 1); xx++)
      s.affected.add(yy * m.width + xx)
}
function ramp(m, s, x, y) {
  let best
  for (const [dx, dy] of offsets)
    for (let k = -1; k <= 1; k++) {
      const i = x + k * dx,
        j = y + k * dy
      const low = at(m, i - dx, j - dy).layer,
        high = at(m, i + dx, j + dy).layer
      if (
        high <= low ||
        high - low > 2 ||
        i < Math.abs(dx) ||
        j < Math.abs(dy) ||
        i > m.width - Math.abs(dx) ||
        j > m.height - Math.abs(dy)
      )
        continue
      const score = Math.abs(k) + (at(m, i, j).layer === low ? 0 : 2)
      if (!best || score < best.score) best = { dx, dy, i, j, low, high, score }
    }
  if (!best) return
  const { dx, dy, i, j, low, high } = best
  const half = Math.max(1, Math.floor(s.brush.size / 2))
  for (let a = -half; a <= half; a++)
    for (let b = -1; b <= 1; b++) {
      mark(m, s, i + a * dy + b * dx, j - a * dx + b * dy, {
        ramp: true,
        layer: b === 1 ? high : low,
        cliff: s.brush.cliffType,
      })
    }
}
function paintPath(m, s, x, y, bits) {
  const i = y * m.width * 4 + x
  if (bits === m.pathing[i]) return
  if (!s.paths.has(i)) s.paths.set(i, m.pathing[i])
  m.pathing[i] = bits
}
function stamp(m, s, x, y, repeat) {
  const b = s.brush,
    { cx, cy, samples } = footprint(m, x, y, b)
  if (b.path) {
    const mask = b.path === 'ground' ? 2 : b.path === 'air' ? 4 : 8
    for (
      let j = Math.max(0, Math.floor((y - b.size / 2) * 4));
      j < Math.min(m.height * 4, (y + b.size / 2) * 4);
      j++
    )
      for (
        let i = Math.max(0, Math.floor((x - b.size / 2) * 4));
        i < Math.min(m.width * 4, (x + b.size / 2) * 4);
        i++
      ) {
        if (!b.square && Math.hypot((i + 0.5) / 4 - x, (j + 0.5) / 4 - y) > b.size / 2) continue
        const old = m.pathing[j * m.width * 4 + i]
        paintPath(m, s, i, j, b.block ? old | mask : old & ~mask)
      }
    return
  }
  if (b.cliff === 'ramp') ramp(m, s, Math.round(cx), Math.round(cy))
  const changes = []
  for (const { x, y, weight } of samples) {
    const idx = indexOf(m, x, y),
      c = m.points[idx],
      props = {}
    const first = !s.visits.has(idx)
    s.visits.add(idx)
    if (first && b.paint != null) {
      if (typeof b.paint === 'number') {
        props.tile = b.paint
        props.blight = false
        props.variation =
          b.variation >= 0 ? b.variation : Math.random() < 0.6 ? 16 : Math.floor(Math.random() * 16)
      }
      if (b.paint === 'blight' || b.paint === 'clean') props.blight = b.paint === 'blight'
      if (b.paint === 'boundary' || b.paint === 'open') props.boundary = b.paint === 'boundary'
    }
    if (first && b.cliff) {
      if (b.cliff in deltas) {
        const wet = b.cliff === 'shallow' || b.cliff === 'deep'
        const copy = b.cliff === 'level'
        const water = wet || (copy ? s.start.water : c.water && s.target < c.w + 2)
        Object.assign(props, {
          cliff: b.cliffType,
          layer: s.target,
          ramp: false,
          water,
          w: wet || copy ? s.waterLevel : c.w,
          cv: Math.floor(Math.random() * 4),
        })
      } else if (b.cliff === 'dry') props.water = false
      else if (b.cliff === 'unramp') props.ramp = false
      else if (b.cliff === 'face') props.cliff = b.cliffType
    }
    if (b.sculpt && (first || repeat || b.sculpt === 'plateau')) {
      const force = (b.strength / 100) * weight
      let z = c.z
      if (b.sculpt === 'raise') z += force * 0.28
      if (b.sculpt === 'lower') z -= force * 0.28
      if (b.sculpt === 'plateau') z = s.start.z
      if (b.sculpt === 'noise') z += force * (Math.random() - 0.5) * 1.45
      if (b.sculpt === 'smooth')
        z = lerp(c.z, offsets.reduce((sum, [dx, dy]) => sum + at(m, x + dx, y + dy).z, 0) / 4, force)
      props.z = clamp(Math.round(z * 512) / 512, -8192 / 512, 8191 / 512)
    }
    changes.push([x, y, props])
  }
  for (const args of changes) mark(m, s, ...args)
  if (b.cliff in deltas) {
    // Keep adjacent terraces within the two-level range supported by
    // the classic cliff meshes. Propagate only out from painted corners.
    const queue = samples.map(({ x, y }) => [x, y])
    for (let k = 0; k < queue.length; k++) {
      const [i, j] = queue[k],
        c = at(m, i, j)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = i + dx,
            yy = j + dy
          if (xx < 0 || xx > m.width || yy < 0 || yy > m.height) continue
          const n = at(m, xx, yy)
          const layer = clamp(n.layer, c.layer - 2, c.layer + 2)
          if (
            n.layer !== layer &&
            !s.visits.has(indexOf(m, xx, yy)) &&
            Math.abs(layer - s.target) < Math.abs(n.layer - s.target)
          ) {
            mark(m, s, xx, yy, { layer, ramp: false, cliff: b.cliffType })
            queue.push([xx, yy])
          }
          if (dx <= 0 && dy <= 0 && n.layer !== c.layer) mark(m, s, xx, yy, { cliff: b.cliffType })
          // The eight dry shore corners also carry the adjacent water level.
          if (c.water && !n.water) mark(m, s, xx, yy, { w: c.w })
        }
    }
  }
}

export function strokeTo(m, s, x, y, repeat = false) {
  s.region = null
  const [px, py] = s.last || [x, y]
  const steps = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) * (s.brush.path ? 4 : 1.5)))
  for (let n = 1; n <= steps; n++) stamp(m, s, lerp(px, x, n / steps), lerp(py, y, n / steps), repeat)
  s.last = [x, y]
  return s.region
}
export function finishStroke(m, s, catalog) {
  // Ramp heights depend on the two corners beyond the current cell.
  let old = m
  if (s.rampsChanged) {
    old = { ...m, points: m.points.slice() }
    for (const [i, c] of s.before) old.points[i] = c
  }
  for (const k of s.affected) {
    const x = k % m.width,
      y = Math.floor(k / m.width),
      bits = pathBits(m, catalog, x, y)
    const corners = [indexOf(m, x, y), indexOf(m, x, y + 1), indexOf(m, x + 1, y + 1), indexOf(m, x + 1, y)]
    const previous = pathBits(
      old,
      catalog,
      x,
      y,
      corners.map((i) => s.before.get(i) ?? m.points[i])
    )
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) {
        const p = (y * 4 + j) * m.width * 4 + x * 4 + i
        // Preserve existing blockers and manual overrides on unchanged channels.
        const next = bits[j * 4 + i],
          mask = previous[j * 4 + i] ^ next
        if (mask) paintPath(m, s, x * 4 + i, y * 4 + j, (next & mask) | (m.pathing[p] & ~mask))
      }
  }
  return {
    points: Array.from(s.before, ([i, c]) => [i, c, { ...m.points[i] }]),
    paths: Array.from(s.paths, ([i, c]) => [i, c, m.pathing[i]]),
  }
}
export function replay(m, edit, forward) {
  const side = forward ? 2 : 1
  for (const p of edit.points) m.points[p[0]] = { ...p[side] }
  for (const p of edit.paths) m.pathing[p[0]] = p[side]
}
