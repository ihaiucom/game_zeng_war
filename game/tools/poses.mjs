import { mat4, vec3, quat } from 'gl-matrix'

// MDX component tracks are relative to the rest pose and rotate around a model-space pivot.
function track(a, seq, m) {
  const rot = a.name === 'KGRT'
  const global = m.globalSequences[a.globalSequenceId]
  const min = global ? 0 : seq.interval[0],
    max = global || seq.interval[1]
  const start = a.frames.findIndex((x) => x >= min)
  const end = a.frames.findLastIndex((x) => x <= max)
  if (start < 0 || start > end) return null
  const out = rot ? quat.create() : vec3.create()
  return (t) => {
    t = global ? t % global : t + min
    let j = start
    while (j < end && a.frames[j + 1] <= t) j++
    const a0 = a.values[j]
    if (t <= a.frames[j] || j === end || !a.interpolationType) return a0
    const p = (t - a.frames[j]) / (a.frames[j + 1] - a.frames[j])
    const b = a.values[j + 1]
    if (rot) return quat.slerp(out, a0, b, p)
    if (a.interpolationType === 1) return vec3.lerp(out, a0, b, p)
    const u = a.outTans[j],
      v = a.inTans[j + 1],
      q = 1 - p
    for (let k = 0; k < 3; k++) {
      out[k] =
        a.interpolationType === 2
          ? (1 + 2 * p) * q * q * a0[k] +
            p * q * q * u[k] -
            p * p * q * v[k] +
            p * p * (3 - 2 * p) * b[k]
          : q * q * q * a0[k] + 3 * p * q * q * u[k] + 3 * p * p * q * v[k] + p * p * p * b[k]
    }
    return out
  }
}

export function bake(m, motion) {
  const nodes = [...m.bones, ...m.helpers]
  const count = Math.max(1, ...nodes.map((n) => n.objectId + 1))
  const matrices = Array.from({ length: count }, () => mat4.create())
  const ordered = [],
    seen = new Set()
  function visit(n) {
    if (!n || seen.has(n)) return
    seen.add(n)
    visit(nodes.find((p) => p.objectId === n.parentId))
    ordered.push(n)
  }
  nodes.forEach(visit)
  const clips = {},
    frames = []
  const clipsWanted =
    motion === 'actor'
      ? ['stand', 'walk', 'attack', 'death']
      : motion === 'tower'
        ? ['stand', 'attack']
        : motion === 'mob'
          ? ['walk']
          : motion === 'fx'
            ? ['birth']
            : ['stand']
  for (const name of clipsWanted) {
    const seq = m.sequences.find((s) => s.name.toLowerCase().startsWith(name)) ||
      m.sequences.find((s) => s.name.toLowerCase().includes(name)) ||
      m.sequences[0] || { interval: [0, 1] }
    const duration = Math.max(50, seq.interval[1] - seq.interval[0])
    const samples = motion
      ? Math.min(name === 'death' ? 24 : 90, Math.max(2, Math.ceil(duration * 0.024)))
      : 1
    const steps = ordered.map((n) => {
      const anim = Object.fromEntries(n.animations.map((a) => [a.name, track(a, seq, m)]))
      const matrix = matrices[n.objectId],
        parent = matrices[n.parentId]
      const pivot = m.pivotPoints[n.objectId] || [0, 0, 0]
      return (t) => {
        mat4.fromRotationTranslationScaleOrigin(
          matrix,
          anim.KGRT?.(t) || [0, 0, 0, 1],
          anim.KGTR?.(t) || [0, 0, 0],
          anim.KGSC?.(t) || [1, 1, 1],
          pivot,
        )
        if (parent) mat4.multiply(matrix, parent, matrix)
      }
    })
    clips[name] = { offset: frames.length / 16, duration, samples, source: seq.name }
    for (let i = 0; i < samples; i++) {
      const time = (duration * i) / samples
      for (const sample of steps) sample(time)
      for (const a of matrices) frames.push(...a)
    }
  }
  return { count, clips, data: new Float32Array(frames) }
}
