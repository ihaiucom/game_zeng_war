// Shared animation sampling, instance layout and draw ordering for WebGPU and WebGL 2.
export const maxObjects = 6000,
  maxFX = 4096

export function batches(pack) {
  const meshList = new Float32Array(maxObjects * 16),
    fxList = new Float32Array(maxFX * 12)
  const lists = Object.fromEntries(Object.keys(pack.models).map((k) => [k, []]))
  let n = 0
  function drawMesh(
    key,
    x,
    y,
    z,
    angle,
    scale,
    color,
    tag = 0,
    clip = 'stand',
    time = 0,
    chill = 0,
    height = 1,
    transition = null,
  ) {
    const m = pack.models[key],
      seq = m.clips[clip] || Object.values(m.clips)[0]
    const frame = ((time % seq.duration) / seq.duration) * seq.samples
    const a = Math.floor(frame)
    const base = m.offset + seq.offset
    let first = base + a * m.count,
      second = base + ((a + 1) % seq.samples) * m.count,
      mix = frame - a
    if (transition) {
      // Reuse the two pose slots for the short crossfade between clips.
      const old = m.clips[transition.clip]
      const prev =
        Math.round(((transition.time % old.duration) / old.duration) * old.samples) % old.samples
      first = m.offset + old.offset + prev * m.count
      second = base + (Math.round(frame) % seq.samples) * m.count
      mix = transition.weight
    }
    lists[key].push(
      x,
      y,
      z + scale * (m.lift ?? 0),
      scale * (m.scale ?? 1),
      Math.cos(angle),
      Math.sin(angle),
      first,
      second,
      color[0],
      color[1],
      color[2],
      mix,
      tag,
      chill,
      height,
      0,
    )
  }
  function sprite(type, x, y, z, w, h, color, alpha = 1, angle = 0, extra = 0) {
    if (n >= maxFX || alpha <= 0) return
    fxList.set([x, y, z, w, color[0], color[1], color[2], alpha, h, angle, type, extra], n++ * 12)
  }
  function drain() {
    let count = 0
    const draws = []
    for (const [key, arr] of Object.entries(lists)) {
      if (!arr.length) continue
      const m = pack.models[key]
      const amount = arr.length / 16
      if (count + amount <= maxObjects) {
        meshList.set(arr, count * 16)
        draws.push([m.length, amount, m.index, 0, count])
        count += amount
      }
      arr.length = 0
    }
    const particles = n
    n = 0
    return { draws, count, particles }
  }
  return { drawMesh, sprite, drain, meshList, fxList }
}
