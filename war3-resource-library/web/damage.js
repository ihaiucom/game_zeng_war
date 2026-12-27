// Only the first short burst of a model's death emitter is used for a hit.
// Ignore splats and the rest of the death animation. Sequences and particle
// settings are shared by other actors, so gate emission on the instance only.
export function limitBurst(obj, strength = 1) {
  for (const emitter of obj.particleEmitters2) {
    const emit = emitter.updateEmission
    emitter.updateEmission = function (dt) {
      const seq = obj.model.sequences[obj.sequence]
      if (!seq || !dt) return
      const age = (obj.frame - seq.interval[0]) / 1000
      const portion = Math.max(0, Math.min(age, 0.145) - Math.max(0, age - dt))
      if (portion > 0) emit.call(this, portion * strength)
    }
  }
}

// Prefer the target's own SPN art. The gryphon has no blood event and is
// the organic airborne test target for shackles.
export function bloodFile(unit) {
  if (!unit || unit.building || unit.id === 'tree') return
  return (
    unit.blood ||
    (unit.id === 'hgry' ? 'objects/spawnmodels/human/humanblood/humanbloodsmall0.mdx' : undefined)
  )
}

export function damageTimes(spec, index = 0) {
  const { reaction: r, weapon, skill, level, lightning, barrage, material, swarm } = spec
  if (swarm) return swarm.victims[index].hits
  if (
    spec.summon ||
    spec.process ||
    spec.action ||
    spec.buff ||
    weapon?.missing ||
    barrage?.heal ||
    lightning?.friendly ||
    ['tree', 'structure'].includes(weapon?.type) ||
    ['sleep', 'cyclone', 'snare'].includes(r?.kind)
  )
    return []
  const { code } = skill
  const { dataa, datab, datac, dataf } = level.data
  if (r?.kind === 'volcano') return r.waves[index]
  const hits = r?.perTarget ? [r.hits[index]] : r?.hits || []
  const start = hits[0] ?? spec.release + spec.flight
  if (code === 'AHdr' && !dataa) return []
  // Damage-over-time intervals come from the specific ability, not the
  // number of projectiles or the number of buff attachments.
  const poison = material?.kind === 'poison'
  const interval = poison
    ? code === 'AEsh'
      ? level.cast
      : 1
    : {
        ANab: dataf,
        ANso: datab,
        AEer: 1,
        AHdr: datac,
        Amls: 1,
        Auhf: 1,
        Auuf: 1,
      }[code]
  if (interval > 0) {
    const last = Math.min(spec.duration - 0.15, start + (poison ? material.hold : level.dur))
    const result = poison || code === 'ANab' ? [start] : []
    for (let n = 1; start + n * interval <= last; n++) result.push(start + n * interval)
    return result
  }
  // Lightning Shield damages nearby units, never its host. An armor debuff,
  // a stun without damage or a building-only spell has no flesh impact.
  if (code === 'Alsh' || code === 'Acor' || r?.damage === false) return []
  return hits.filter(Number.isFinite)
}

export function damageTarget(spec, db) {
  const unit = spec.targetUnit || db.unit.get(spec.lightning?.target || 'hfoo')
  if (bloodFile(unit) && damageTimes(spec).length) return unit
}

export async function createBursts(spec, targets, { db, fetchModel, actor, pose, settings }) {
  if (!targets.length) return
  const unit = damageTarget(spec, db)
  if (!unit) return
  const model = await fetchModel(bloodFile(unit))
  if (!model?.particleEmitters2?.length) return
  const birth = [/^birth/i]
  const tracks = targets.map((target, i) => {
    const burst = actor(model, 0, 0, 0, true)
    const hits = damageTimes(spec, i)
    const scale = spec.weapon?.rocket ? 0.68 : 1
    burst.obj.setUniformScale(scale)
    limitBurst(burst.obj, hits.length > 1 ? 0.34 : 0.62)
    return (t) => {
      const hit = hits.findLast((v) => v <= t)
      const age = t - hit
      if (!settings.blood || !(age < 0.78)) return pose(burst, -1)
      const [x, y, z] = target.obj.localLocation
      burst.obj.setLocation([x, y, z + (unit.id === 'hgry' ? -50 : 0)])
      pose(burst, age, birth, false)
    }
  })
  return (t) => {
    for (const show of tracks) show(t)
  }
}
