// Packed mobile vertex attributes. Keep mesh topology, bone IDs, weights and all pose matrices.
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
  if (!Number.isInteger(count)) throw Error('Invalid mobile mesh')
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
