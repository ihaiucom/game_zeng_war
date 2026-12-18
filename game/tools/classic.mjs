import { bake } from './poses.mjs'

// Classic geosets assign a vertex to a matrix group (not the HD four-weight SKIN chunk).
// Average the complete group offline. Some archers reference seven bones per vertex.
export function classic(m, motion) {
  const raw = bake(m, motion)
  const sequence = Object.values(raw.clips)[0].source
  const start = m.sequences.find((s) => s.name === sequence).interval[0]
  const groups = [],
    lookup = new Map()
  m.geosets = m.geosets.filter((geo, i) => {
    const layer = m.materials[geo.materialId].layers.at(-1)
    const tex = m.textures[layer.textureId]
    // Screen-facing additive glow planes are drawn by the game's particle pass.
    if (tex.replaceableId === 2 || (layer.filterMode >= 3 && /glow|flare|firering/i.test(tex.path)))
      return false
    const anim = m.geosetAnimations.find((a) => a.geosetId === i)
    const alpha = anim?.animations.find((a) => a.name === 'KGAO')
    // Tracks in another sequence (e.g. birth) do not affect the standing pose.
    const idx = alpha?.frames.findIndex((f) => f === start)
    return (idx >= 0 ? alpha.values[idx][0] : (anim?.alpha ?? 1)) > 0.01
  })
  for (const g of m.geosets) {
    const groupIds = []
    let cursor = 0
    for (const size of g.matrixGroups) {
      const joints = Array.from(g.matrixIndices.subarray(cursor, cursor + size))
      if (!size || joints.some((id) => id >= raw.count)) throw Error('Invalid classic bone group')
      cursor += size
      const id = joints.join(',')
      if (!lookup.has(id)) {
        lookup.set(id, groups.length)
        groups.push(joints)
      }
      groupIds.push(lookup.get(id))
    }
    g.skin = new Uint8Array(g.vertexGroups.length * 8)
    for (const [i, id] of g.vertexGroups.entries()) {
      if (groupIds[id] == null || groupIds[id] > 255) throw Error('Invalid group index')
      g.skin[i * 8] = groupIds[id]
      g.skin[i * 8 + 4] = 255
    }
    g.lod = 0
  }
  const count = groups.length
  const frames = raw.data.length / (raw.count * 16)
  const data = new Float32Array(count * 16 * frames)
  for (const clip of Object.values(raw.clips)) clip.offset = (clip.offset / raw.count) * count
  for (let f = 0; f < frames; f++)
    for (const [i, joints] of groups.entries()) {
      for (const bone of joints)
        for (let k = 0; k < 16; k++)
          data[(f * count + i) * 16 + k] += raw.data[(f * raw.count + bone) * 16 + k] / joints.length
    }
  return { data, count, clips: raw.clips }
}
