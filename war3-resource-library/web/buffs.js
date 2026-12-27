import { materialPlan, applyMaterial, materialAt } from './materials.js'
import { growthFactor, lengthOf } from './actions.js'

// These are standalone glow models, separate from AbilityBuffData records.
export function glowModels(models) {
  return models.flatMap(({ file }) => {
    const match =
      /^(?:sharedmodels\/(glow1_red)|doodads\/cinematic\/glowingrunes\/(glowingrunes(\d+)))\.mdx$/.exec(file)
    if (!match) return []
    return [
      {
        id: match[1] || match[2],
        name: match[1] ? '红色光辉' : '发光符文 ' + (Number(match[3]) + 1),
        description: '独立光辉模型，可切换单位查看。',
        type: '光辉',
        race: 'other',
        effects: [{ role: '目标', file, attach: 'origin' }],
        sources: [],
        sounds: [],
      },
    ]
  })
}

// Keep the carrier's aura and the generic aura on nearby allies separate.
export function buffArt(db, buff) {
  const skills = buff.sources.map((id) => db.skill.get(id)).filter(Boolean)
  const levels = skills.map((s) => s.levels.find((l) => l.status.includes(buff.id))).filter(Boolean)
  const art = [...buff.effects]
  if (buff.type === '光环' || !art.length) {
    const extra = levels
      .flatMap((l) => l.effects)
      .filter((e) => e.role === '目标' && buff.sources.includes(e.source))
    for (const e of extra)
      if (!art.some((x) => x.file === e.file && x.attach === e.attach))
        art.push({ ...e, carrier: buff.type === '光环' })
  }
  return art.sort((a, b) => Number(!!b.carrier) - Number(!!a.carrier))
}
export function buffDemo(db, buff, art, host) {
  if (buff.id === 'Xdis') {
    const source = db.unit.get('Hamg'),
      level = { effects: [], status: [buff.id], data: {}, summons: [] }
    return {
      key: buff.id,
      buff,
      source,
      anchor: source.model,
      level,
      skill: { id: buff.id, code: 'buff', levels: [level] },
      release: 0.4,
      flight: 0,
      duration: 6,
      dissipate: true,
    }
  }
  const parent = db.skill.get(buff.sources[0])
  const linked = parent?.levels.find((l) => l.status.includes(buff.id))
  const material = linked && materialPlan(parent, linked)
  const growth = linked ? growthFactor(parent, linked) : 1
  if (!art.length && !material && growth === 1) return
  const carrier = art.some((e) => e.carrier)
  const defaultId = carrier
    ? parent?.owners[0]
    : ['Bena', 'Bwea', 'Bmlt'].includes(buff.id)
      ? 'hgry'
      : buff.id === 'Bfrz'
        ? 'hhou'
        : 'hfoo'
  const source = db.unit.get(host || defaultId) || db.unit.get('hfoo')
  const level = {
    effects: art,
    targets: 'self',
    status: [buff.id],
    data: {},
    summons: [],
    sounds: buff.sounds,
  }
  const skill = { id: buff.id, code: 'buff', owners: [], levels: [level] }
  return {
    key: 'buff-' + buff.id + '-' + source.id,
    buff,
    skill,
    source,
    level,
    art,
    carrier,
    growth,
    material: material && { ...material, delay: 0, hold: 4, restore: true },
    duration: 6,
    release: 0.35,
    flight: 0,
    anchor: source.model,
  }
}
export async function buildBuff(spec, { actor, pose, fetchModel, attachment, db, stand }) {
  const { source, carrier, art, material, growth, release } = spec
  const center = actor(await fetchModel(source.model), carrier ? -105 : 0, 0, source.stats.moveheight)
  if (spec.dissipate) {
    const length = lengthOf(center.model, /^death/i)
    return (t) =>
      t < release
        ? pose(center, t, stand)
        : t < release + length
          ? pose(center, t - release, [/^death/i], false)
          : pose(center, t - release - length, [/^dissipate/i], false)
  }
  const receiver = carrier ? actor(await fetchModel(db.unit.get('hfoo').model), 132, 0, 0) : center
  const effects = []
  const primary = art.filter((e) => e.role === '目标')
  for (const e of primary.length ? primary : art.slice(0, 1)) {
    const model = await fetchModel(e.file)
    if (!model) continue
    const fx = actor(model, 0, 0, 0)
    if (spec.buff.id === 'glow1_red') {
      fx.obj.setUniformScale(3)
      fx.obj.setLocation([0, 0, 50])
    }
    const target = e.carrier ? center : receiver
    const node = attachment(target, e.attach)
    fx.obj.setParent(node || target.obj)
    if (!node && e.attach === 'overhead') fx.obj.setLocation([0, 0, 125])
    const birth = lengthOf(model, /^birth/i),
      death = lengthOf(model, /^death/i)
    const idle = model.sequences.find((s) => /^stand/i.test(s.name))
    effects.push((t) => {
      const age = t - release
      if (age < 0) return pose(fx, -1)
      if (t > 4.6 && death) return pose(fx, t < 4.6 + death ? t - 4.6 : -1, [/^death/i], false)
      if (t > 4.6) return pose(fx, -1)
      if (age < birth) return pose(fx, age, [/^birth/i], false)
      if (idle) return pose(fx, age - birth, idle, !idle.nonLooping)
      if (birth) return pose(fx, -1)
      pose(fx, age, [/^death/i], false)
    })
  }
  return (t) => {
    pose(center, t, stand)
    if (receiver !== center) pose(receiver, t, stand)
    if (material) applyMaterial(receiver, material.kind, materialAt(material, t - release))
    if (growth > 1)
      receiver.obj.setUniformScale(
        1 + (growth - 1) * Math.min(1, Math.max(0, (t - release) / 0.35), Math.max(0, (5 - t) / 0.4))
      )
    for (const fx of effects) fx(t)
  }
}
