// Packed vertex attributes. Keep mesh topology, bone IDs, weights and all pose matrices.
const columns = Array.from({ length: 21 }, (_, i) => {
  if (i < 3) return [2, 64]
  if (i === 6 || i === 7) return [2, 8192]
  if (i < 12) return [1, 127]
  if (i >= 16 && i < 20) return [1, 255]
  return [1, 1]
})
export function packVertices(bytes) {
  const v = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
  const count = v.length / 21
  if (!Number.isInteger(count)) throw Error('Invalid vertex count')
  const packed = new Uint8Array(count * 26)
  let n = 0
  for (const [i, [width, scale]] of columns.entries()) {
    for (let j = i; j < v.length; j += 21) {
      const x = Math.round(v[j] * scale)
      const signed = i < 12,
        limit = width === 2 ? 32768 : signed ? 128 : 256
      if (x < (signed ? -limit : 0) || x >= limit || !Number.isFinite(x))
        throw Error('Vertex attribute out of range: ' + i)
      packed[n++] = x
      if (width === 2) packed[n++] = x >> 8
    }
  }
  return packed
}
export function unpackVertices(packed) {
  const count = packed.length / 26
  if (!Number.isInteger(count)) throw Error('Invalid packed mesh')
  const v = new Float32Array(count * 21)
  let n = 0
  for (const [i, [width, scale]] of columns.entries()) {
    for (let j = i; j < v.length; j += 21) {
      let x = packed[n++]
      if (width === 2) x = ((x | (packed[n++] << 8)) << 16) >> 16
      else if (i < 12) x = (x << 24) >> 24
      v[j] = x / scale
    }
  }
  return new Uint8Array(v.buffer)
}

// Column-major affine matrices. The last row is constant. Store each
// component as a separate stream so adjacent animation samples compress.
export function packPoses(bytes, translationScale = 128) {
  const m = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
  const count = m.length / 16
  if (!Number.isInteger(count)) throw Error('Invalid pose count')
  const data = new Int16Array(count * 12)
  let next = 0
  for (let i = 0; i < 16; i++) {
    const scale = i < 12 ? 16384 : translationScale
    for (let j = i; j < m.length; j += 16) {
      if (i % 4 === 3) {
        if (m[j] !== Number(i === 15)) throw Error('Non-affine pose')
        continue
      }
      const x = Math.round(m[j] * scale)
      if (!Number.isFinite(x) || x < -32768 || x > 32767) throw Error('Pose out of range')
      data[next++] = x
    }
  }
  return new Uint8Array(data.buffer)
}

export function unpackPoses(bytes, translationScale = 128) {
  const count = bytes.length / 24
  if (!Number.isInteger(count)) throw Error('Invalid packed poses')
  const data = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2)
  const m = new Float32Array(count * 16)
  let next = 0
  for (let i = 0; i < 16; i++) {
    const scale = i < 12 ? 16384 : translationScale
    for (let j = i; j < m.length; j += 16) m[j] = i % 4 === 3 ? Number(i === 15) : data[next++] / scale
  }
  return new Uint8Array(m.buffer)
}
