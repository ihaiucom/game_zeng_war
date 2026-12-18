import { resolveModel, blizzardPlan } from '../shared/catalog.js'

export function demoFor(db, skill, level) {
  const owner = db.unit.get(skill.owners[0])
  const summon = level.summons.map((id) => db.unit.get(id)).find((x) => x?.model)
  const missile = level.effects.find((e) => e.role === '投射物')
  const blizzard = skill.code === 'AHbz' && level.data.datac && level.effects.some((e) => e.role === '效果')
  const spin = skill.code === 'AOww'
  if (!owner && !summon && !missile && !blizzard) return
  if (!level.effects.length && !summon && !spin && !skill.anim?.length) return
  const source = owner || db.unit.get('hfoo')
  const anchor = level.effects[0]?.file || summon?.model || source?.model
  if (!resolveModel(db.modelIndex, anchor)) return
  const plan = blizzard ? blizzardPlan(level) : null
  const flight = missile ? Math.max(0.18, 360 / (skill.missileSpeed || 650)) : 0
  const release = source?.stats.castpt || 0.35
  const duration = plan ? plan.duration + 1.5 : Math.max(3.5, flight + release + 2)
  return { source, summon, plan, anchor, flight, release, spin, level, skill, duration }
}

// All coordinates are in model units. The stage is a visual preview, without
// pathfinding or combat. Position the actors along +X as in the MDX files.
export async function buildDemo(spec, db, scene, load) {
  const { source, summon, plan, spin, level, skill, flight, release } = spec
  const impact = release + flight
  const selfOnly =
    spin ||
    (!summon && !flight && !plan && level.effects.every((x) => x.role === '施法者' || x.attach === 'origin'))
  const x0 = selfOnly ? 0 : plan ? -235 : -180,
    x1 = selfOnly ? 0 : plan ? 155 : 180
  const actors = []
  const fetchModel = async (file) => {
    const row = resolveModel(db.modelIndex, file)
    return row ? load(row.file) : null
  }
  const [casterModel, targetModel, models] = await Promise.all([
    fetchModel(source?.model),
    selfOnly ? null : fetchModel(summon?.model || db.unit.get('hfoo')?.model),
    Promise.all(level.effects.map((x) => fetchModel(x.file))),
  ])

  function actor(model, x, y, z, enemy = false) {
    if (!model) return null
    const obj = model.addInstance()
    obj.setScene(scene)
    obj.setLocation([x, y, z])
    if (enemy) obj.setRotation([0, 0, 1, 0])
    obj.hide()
    const props = { obj, model, enemy, visible: false, index: -1 }
    actors.push(props)
    return props
  }

  function pose(item, age, patterns, loop = true) {
    if (!item) return
    const { obj, model } = item
    if (age < 0) {
      if (item.visible) {
        obj.hide()
        obj.clearEmittedObjects()
        item.visible = false
      }
      return
    }
    let index = -1
    for (const re of patterns) {
      index = model.sequences.findIndex((seq) => re.test(seq.name))
      if (index !== -1) break
    }
    if (index < 0 && model.sequences.length) index = 0
    if (!item.visible || item.index !== index || age < item.age) {
      obj.show()
      obj.setSequence(index)
      obj.clearEmittedObjects()
      item.index = index
      item.visible = true
    }
    item.age = age
    const seq = model.sequences[index]
    if (seq) {
      const [start, end] = seq.interval,
        len = Math.max(1, end - start)
      obj.setSequenceLoopMode(loop ? 2 : 1)
      obj.frame = start + (loop ? (age * 1000) % len : Math.min(len, age * 1000))
    }
  }
  const caster = actor(casterModel, x0, 0, 0)
  const target = selfOnly ? caster : actor(targetModel, x1, 0, 0, !summon)
  const stand = [/^stand( -)?( \d+)?$/i, /^stand/i]
  const anim = skill.anim?.filter((w) => /^[a-z0-9]+$/i.test(w))
  const cast = spin
    ? [/spin/i]
    : [...(anim?.length ? [new RegExp(anim.join('.*'), 'i')] : []), /spell/i, /attack/i, ...stand]
  const channel = plan || spin || anim?.includes('channel')
  const effects = []
  level.effects.forEach((e, i) => {
    const model = models[i]
    if (!model) return
    const thrower = e.role === '施法者'
    const projectile = e.role === '投射物'
    const anchor = thrower ? caster : target
    const attach = e.attach?.split(',')[0].toLowerCase()
    const attachIndex = attach
      ? anchor?.model.attachments.findIndex((a) => a.name.toLowerCase().startsWith(attach))
      : -1
    const z = attach === 'overhead' ? 120 : attach === 'chest' ? 65 : 0
    if (plan && e.role === '效果') {
      // Two or more waves can overlap while the previous shards dissipate.
      const pools = Math.min(plan.waves, Math.ceil(3.5 / plan.period))
      for (let p = 0; p < pools; p++)
        for (let k = 0; k < plan.count; k++) {
          const shard = actor(model, 0, 0, 0)
          effects.push((t) => {
            const wave = Math.floor(((t - level.cast) / plan.period - p) / pools) * pools + p
            const age = t - level.cast - wave * plan.period
            if (wave < 0 || wave >= plan.waves || age > 3.4) return pose(shard, -1)
            const angle = (wave * plan.count + k) * 2.39996
            const distance = level.area * (0.18 + (0.8 * ((k * 7 + wave * 3) % plan.count)) / plan.count)
            shard.obj.setLocation([x1 + Math.cos(angle) * distance, Math.sin(angle) * distance, 0])
            pose(shard, age, [/birth/i], false)
          })
        }
      return
    }
    const fx = actor(model, thrower ? x0 : x1, 0, z)
    if (attachIndex >= 0 && !projectile) {
      fx.obj.setParent(anchor.obj.getAttachment(attachIndex))
      fx.obj.setLocation([0, 0, 0])
    }
    effects.push((t) => {
      if (projectile) {
        const r = Math.min(1, Math.max(0, (t - release) / flight))
        fx.obj.setLocation([
          x0 + (x1 - x0) * r,
          0,
          80 - 20 * r + 4 * r * (1 - r) * skill.missileArc * (x1 - x0),
        ])
        if (t >= impact) return pose(fx, t - impact, [/death/i], false)
        return pose(fx, t - release, [/^stand/i, /birth/i])
      }
      const age = t - (thrower ? 0 : plan ? level.cast + 0.8 : impact)
      pose(fx, age, [/^stand/i, /birth/i], !!model.sequences.find((s) => /^stand/i.test(s.name)))
    })
  })
  return (time, color) => {
    for (const a of actors) a.obj.setTeamColor(a.enemy ? (color === 0 ? 1 : 0) : color)
    const casting = channel || time < release + 0.65
    pose(caster, casting ? time : time - release - 0.65, casting ? cast : stand)
    if (!selfOnly) {
      const born = summon && time < impact + 0.95
      pose(target, summon ? time - impact : time, born ? [/birth/i, ...stand] : stand, !born)
    }
    for (const animate of effects) animate(time)
  }
}
