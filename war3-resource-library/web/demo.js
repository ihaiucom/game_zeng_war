import { resolveModel, blizzardPlan } from '../shared/catalog.js'
import { lightningPlan, boltRenderer } from './lightning.js'

export function demoFor(db, skill, level, targets) {
  const owner = db.unit.get(skill.owners[0])
  const source = owner || db.unit.get(skill.code === 'Asph' ? 'espv' : 'hfoo')
  // Blood Mage has a different cast point in the 1.27 client recording.
  const release = skill.id === 'AHdr' ? 0.3 : source?.stats.castpt || 0.35
  const lightning = lightningPlan(skill, level, release, targets)
  if (lightning && resolveModel(db.modelIndex, source?.model))
    return {
      source,
      anchor: source.model,
      release,
      lightning,
      level,
      skill,
      duration: lightning.duration,
      flight: lightning.flight,
    }
  const summon = level.summons.map((id) => db.unit.get(id)).find((x) => x?.model)
  const missile = skill.code !== 'Asph' && level.effects.find((e) => e.role === '投射物')
  const blizzard =
    ['AHbz', 'ANrf'].includes(skill.code) && level.data.datac && level.effects.some((e) => e.role === '效果')
  const spin = skill.code === 'AOww'
  const blink = skill.code === 'AEbl'
  if (!owner && !summon && !missile && !blizzard && !blink && skill.code !== 'Asph') return
  if (!level.effects.length && !summon && !spin && !skill.anim?.length) return
  const anchor = level.effects[0]?.file || summon?.model || source?.model
  if (!resolveModel(db.modelIndex, anchor)) return
  const plan = blizzard ? blizzardPlan(level) : null
  const flight = missile ? Math.max(0.18, 360 / (skill.missileSpeed || 650)) : 0
  const duration = plan ? plan.duration + 1.5 : Math.max(3.5, flight + release + 2)
  return { source, summon, plan, anchor, flight, release, spin, blink, level, skill, duration }
}

// Prefer "Chest Ref" over "Chest Mount Ref" on riders. A multi-part
// attachment such as "chest,mount" refers to the mount itself.
function attachment(item, name) {
  if (!item || !name) return
  const parts = name
    .toLowerCase()
    .split(',')
    .map((s) => s.trim())
  const names = item.model.attachments.map((a) =>
    a.name
      .toLowerCase()
      .split(/[\s-]+/)
      .filter((s) => s && s !== 'ref')
  )
  const matches = (words) => parts.every((part) => words.includes(part))
  let index = names.findIndex((words) => words.length === parts.length && matches(words))
  if (index < 0) index = names.findIndex(matches)
  if (index < 0 && parts[0] === 'weapon') return attachment(item, ['hand', ...parts.slice(1)].join(','))
  if (index >= 0) return item.obj.getAttachment(index)
}

export function demoTarget(skill, level) {
  const flags = new Set(level.targets?.split(','))
  const passive = ['AUts', 'ANeg', 'Asph'].includes(skill.code)
  const self =
    passive ||
    ['Absk', 'AOre', 'Apsh', 'Atol'].includes(skill.code) ||
    (flags.has('self') && !flags.has('enemy') && !flags.has('friend')) ||
    level.effects.every((x) => x.role === '施法者' || (!level.rng && x.attach === 'origin'))
  const friendly = flags.has('friend') || flags.has('player') || skill.code === 'AHhb'
  return { self, passive, friendly: friendly && !flags.has('enemy') }
}

function targetPositions(count, fork) {
  if (count === 1) return [[195, 0]]
  if (fork)
    return Array.from({ length: count }, (_, i) => {
      const y = (i / (count - 1) - 0.5) * 348
      return [145 + Math.abs(y) * 0.38, y]
    })
  // Stagger the rows so each jump remains visible at the default angle.
  const columns = Math.ceil(count / 2)
  const step = Math.min(170, 370 / Math.max(1, columns - 1))
  return Array.from({ length: count }, (_, i) => [
    105 - ((columns - 1) * step) / 2 + Math.floor(i / 2) * step,
    (i % 2 ? -1 : 1) * (95 + (i % 3) * 18),
  ])
}

// All coordinates are in model units. The stage is a visual preview, without
// pathfinding or combat. Position the actors along +X as in the MDX files.
export async function buildDemo(spec, db, scene, load) {
  const { source, summon, plan, spin, level, skill, flight, release, lightning, blink } = spec
  const impact = release + flight
  const mode = demoTarget(skill, level)
  const selfOnly = spin || (!lightning && !summon && !flight && !plan && mode.self)
  let x0 = -180
  if (selfOnly) x0 = 0
  else if (plan) x0 = -235
  else if (skill.code === 'ANfl') x0 = -175
  else if (lightning) x0 = lightning.bolts.length > 1 ? -225 : -195
  const x1 = selfOnly ? 0 : plan ? 155 : 180
  const actors = []
  const fetchModel = async (file) => {
    const row = resolveModel(db.modelIndex, file)
    return row ? load(row.file) : null
  }
  const targetUnit = summon || db.unit.get(lightning?.target || 'hfoo')
  const art = lightning?.effects || level.effects.filter((e) => skill.code !== 'Asph' || e.role !== '投射物')
  const [casterModel, targetModel, models] = await Promise.all([
    fetchModel(source?.model),
    selfOnly || blink ? null : fetchModel(targetUnit?.model),
    Promise.all(art.map((x) => fetchModel(x.file))),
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
  const caster = actor(casterModel, x0, 0, lightning ? source.stats.moveheight || 0 : 0)
  const positions = lightning ? targetPositions(lightning.bolts.length, skill.code === 'ANfl') : [[x1, 0]]
  const friendly = lightning?.friendly ?? mode.friendly
  const targets =
    selfOnly || blink
      ? []
      : positions.map(([x, y]) =>
          actor(targetModel, x, y, lightning ? targetUnit.stats.moveheight || 0 : 0, !summon && !friendly)
        )
  const target = selfOnly ? caster : targets[0]
  let draw
  if (lightning) {
    const anchors = [caster, ...targets].map((item, i) => {
      const name = skill.code === 'Amfl' ? 'overhead' : skill.code === 'Amls' && i ? 'chest,mount' : 'chest'
      return (
        attachment(item, name)?.worldLocation || [
          item.obj.localLocation[0],
          item.obj.localLocation[1],
          item.obj.localLocation[2] + 65,
        ]
      )
    })
    draw = await boltRenderer(scene, db, lightning.bolts, anchors, load)
  }
  const stand = [/^stand( -)?( \d+)?$/i, /^stand/i]
  const anim = skill.anim?.filter((w) => /^[a-z0-9]+$/i.test(w))
  const cast = [
    ...(spin ? [/spin/i] : []),
    ...(lightning?.channel ? [/channel/i] : []),
    ...(skill.code === 'Alit' ? [/attack/i] : []),
    ...(anim?.length ? [new RegExp(anim.join('.*'), 'i')] : []),
    /^spell$/i,
    /spell/i,
    /attack/i,
    ...stand,
  ]
  const channel =
    !!plan || spin || lightning?.channel || anim?.includes('channel') || anim?.includes('looping')
  const effects = []
  art.forEach((e, i) => {
    const model = models[i]
    if (!model) return
    if (lightning) {
      const length = (re) => {
        const seq = model.sequences.find((s) => re.test(s.name))
        return seq ? (seq.interval[1] - seq.interval[0]) / 1000 : 0
      }
      const birth = length(/^birth/i),
        death = length(/^death/i)
      const life = length(/^stand/i) || birth
      if (e.role === '投射物') {
        // The Chimera uses both a missile and a beam. The missile's stand
        // and death animations travel between the airborne and ground units.
        const fx = actor(model, x0, 0, 0)
        const origin = attachment(caster, 'weapon')?.worldLocation || caster.obj.localLocation
        const dest = attachment(target, 'chest')?.worldLocation || target.obj.localLocation
        effects.push((t) => {
          if (t < release || t >= impact + death) return pose(fx, -1)
          const r = Math.min(1, (t - release) / flight)
          fx.obj.setLocation(origin.map((v, axis) => v + r * (dest[axis] - v)))
          if (t >= impact) return pose(fx, t - impact, [/death/i], false)
          pose(fx, t - release, [/^stand/i])
        })
        return
      }
      for (const bolt of e.caster ? lightning.bolts.slice(0, 1) : lightning.bolts) {
        const unit = e.caster ? caster : targets[bolt.to - 1]
        const node = attachment(unit, e.attach || 'chest')
        const fx = actor(model, ...unit.obj.localLocation)
        if (node) {
          fx.obj.setParent(node)
          fx.obj.setLocation([0, 0, 0])
        }
        const start = e.caster ? release : bolt.impact
        const end = e.persistent
          ? level.dur
            ? Math.min(release + level.dur, spec.duration)
            : spec.duration
          : start + life
        effects.push((t) => {
          if (t < start || t >= end + death) return pose(fx, -1)
          if (t >= end) return pose(fx, t - end, [/^death/i], false)
          if (e.persistent && t < start + birth) return pose(fx, t - start, [/^birth/i], false)
          pose(fx, t - start - (e.persistent ? birth : 0), [/^stand/i, /^birth/i], e.persistent)
        })
      }
      return
    }
    const thrower =
      e.role === '施法者' ||
      (blink && e.role === '特殊') ||
      (e.role === '效果' && ['AEsf', 'AEtq', 'AEfk'].includes(skill.code))
    const projectile = e.role === '投射物'
    const anchor = thrower ? caster : target
    const attach = e.attach?.split(',')[0].toLowerCase()
    const node = attachment(anchor, e.attach)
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
    // Some Spirit of Vengeance models have no named sprite sockets. Spread
    // the available orbs around the actor for those previews.
    if (skill.code === 'Asph' && !node) {
      const orb = actor(model, 0, 0, 0)
      effects.push((t) => {
        const angle = 2 * Math.PI * (t / spec.duration + i / art.length)
        orb.obj.setLocation([
          x0 + 108 * Math.cos(angle),
          108 * Math.sin(angle),
          130 + 18 * Math.sin(angle * 2),
        ])
        pose(orb, t, stand)
      })
      return
    }
    // A missing paired socket would otherwise put every piece at the feet.
    if (mode.passive && e.attach && !node) return
    const fx = actor(model, thrower ? x0 : x1, 0, z)
    if (node && !projectile) {
      fx.obj.setParent(node)
      fx.obj.setLocation([0, 0, 0])
    }
    let start = impact
    if (thrower || mode.passive) start = 0
    else if (plan) start = level.cast + 0.8
    if (blink) start = release + (thrower ? 0 : level.dur)
    const loop = model.sequences.some((s) => /^stand/i.test(s.name) && !s.nonLooping)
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
      const age = t - start
      if (skill.code === 'AEsf' && e.role === '目标' && age >= 0 && level.data.datab > 0)
        return pose(fx, age % level.data.datab, [/birth/i], false)
      pose(fx, age, [/^stand/i, /birth/i], loop)
    })
  })
  function update(time, color) {
    for (const a of actors) a.obj.setTeamColor(a.enemy ? (color === 0 ? 1 : 0) : color)
    const castEnd = channel ? (lightning ? release + level.dur : Infinity) : release + 0.65
    const casting = !mode.passive && time < castEnd
    if (blink) caster.obj.setLocation([time < release + level.dur ? x0 : x1, 0, 0])
    const vanishing = blink && time >= release && time < release + level.dur
    const age = casting || mode.passive ? time : time - castEnd
    pose(caster, vanishing ? -1 : age, casting ? cast : stand, !casting || !!channel)
    for (const target of targets) {
      if (skill.code === 'Amfl' && time >= release && time < release + 1.3) {
        pose(target, time - release, [/spell/i, /attack/i], false)
        continue
      }
      const born = summon && time < impact + 0.95
      pose(target, summon ? time - impact : time, born ? [/birth/i, ...stand] : stand, !born)
    }
    for (const animate of effects) animate(time)
  }
  return { update, draw }
}
