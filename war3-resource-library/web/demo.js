import { resolveModel, blizzardPlan } from '../shared/catalog.js'
import { lightningPlan, boltRenderer } from './lightning.js'
import { actionPlan, buildAction, ease, growthFactor, lengthOf } from './actions.js'
import { barragePlan, reactionPlan, reactTarget } from './reactions.js'
import { materialPlan, materialAt, applyMaterial } from './materials.js'
import { attackSkill, weaponAnimation } from './weapons.js'
import { swarmPlan, buildSwarm } from './swarm.js'
import { buildProcess, blightRenderer, buildingAnimations, processDemo } from './production.js'
import { buildBuff, buffDemo } from './buffs.js'
import { wellArt, wellHeight } from './moonwell.js'
import { createBursts } from './damage.js'

export function unitDemo(db, unit, option, settings) {
  if (!resolveModel(db.modelIndex, unit.model)) return
  const { skill } = option
  if (skill && ['Afbt', 'Afsh', 'Afra', 'Afr2', 'ACfb', 'ACtn'].includes(skill.id)) {
    const cast = demoFor(db, skill, skill.levels[settings.rank], undefined, unit)
    if (cast) return { ...cast, unitPreview: true, key: [unit.id, skill.id, settings.rank].join('-') }
  }
  return processDemo(db, unit, option, settings)
}

export function statusDemo(db, buff, art, host) {
  const direct = buffDemo(db, buff, art, host)
  // A burst on dispel or a spawned unit's death is only a fragment of
  // polymorph, mirror image, cyclone and summons. Play the linked action.
  if (
    direct &&
    (direct.dissipate ||
      art.some((e) => e.role === '目标') ||
      (direct.material &&
        !direct.material.summon &&
        !db.skill.get(buff.sources[0])?.levels[0].summons.length))
  )
    return direct
  const scene = { Bmil: ['hkee', 'Amic'], Xbli: ['unpl', 'Abgl'], Beat: ['etol', 'Aeat'] }[buff.id]
  if (scene) {
    const source = db.unit.get(scene[0]),
      skill = db.skill.get(scene[1])
    if (source && skill)
      return { ...processDemo(db, source, { skill, name: skill.name, mode: 'ability' }), example: true }
  }
  for (const id of buff.sources) {
    const skill = db.skill.get(id)
    const level = skill?.levels.find((l) => l.status.includes(buff.id))
    const source = level && demoFor(db, skill, level)
    if (
      source &&
      (!direct ||
        source.action ||
        source.summon ||
        source.barrage ||
        source.swarm ||
        source.reaction?.kind === 'cyclone' ||
        source.plan)
    )
      return source
  }
  if (direct) return direct
  // Orphaned and legacy status entries have no BuffID link. Keep the
  // related demonstration separate from the actual source skill links.
  const example = {
    BHav: 'AHav',
    Bphx: 'AHpx',
    Bstt: 'Asta',
    BIwb: 'AIwb',
    Bivs: 'Aivs',
    BUad: 'AUan',
    Btdg: 'ANto',
    BNch: 'ANch',
    BNmo: 'ANmo',
    Btau: 'Atau',
    BOws: 'AOws',
    BUlo: 'AUls',
    BNsp: 'ANsl',
    BIpi: 'AIpb',
  }[buff.id]
  const skill = db.skill.get(example)
  const demo = skill && demoFor(db, skill, skill.levels[0])
  if (demo) return { ...demo, example: true }
}

export function trajectory(source, target, skill, summon) {
  // Units face +X. Launch Y is forward, X is lateral. Heights in the
  // weapons table are relative to the moving unit, including airborne units.
  const [side, forward, height] = source?.launch || [0, 0, 60]
  const ground = ['AOsh', 'AUcs'].includes(skill.code)
  const from = [-180 + forward, -side, ground ? 0 : Math.max(0, (source?.stats.moveheight || 0) + height)]
  const to = [180, 0, ground || summon ? 0 : (target?.stats.moveheight || 0) + (target?.impactZ ?? 60)]
  const distance = Math.hypot(to[0] - from[0], side)
  const arc = distance * (skill.missileArc || 0)
  return { from, to, distance, arc, ground }
}

export function flightPose({ from, to, distance, arc }, r, lift = 0) {
  const pos = from.map((v, i) => v + (to[i] - v) * r)
  pos[2] += 4 * r * (1 - r) * (arc + lift)
  const pitch = -Math.atan2(to[2] - from[2] + 4 * (1 - 2 * r) * (arc + lift), distance) / 2
  const yaw = Math.atan2(to[1] - from[1], to[0] - from[0]) / 2
  return {
    pos,
    rotation: [
      -Math.sin(yaw) * Math.sin(pitch),
      Math.cos(yaw) * Math.sin(pitch),
      Math.sin(yaw) * Math.cos(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    ],
  }
}

export function demoFor(db, skill, level, targets, caster) {
  const preferred = skill.code === 'Absk' && skill.owners.includes('otbk') ? 'otbk' : skill.owners[0]
  const owner = caster || db.unit.get(preferred || db.skill?.get(skill.code)?.owners[0])
  const source = owner || db.unit.get(skill.code === 'Asph' ? 'espv' : 'hfoo')
  const weapon = source && attackSkill(db, source, skill, level)
  if (weapon) return weapon
  // Blood Mage has a different cast point in the 1.27 client recording.
  const release = skill.id === 'AHdr' ? 0.3 : source?.stats.castpt || 0.35
  const lightning = lightningPlan(skill, level, release, targets)
  if (lightning && resolveModel(db.modelIndex, source?.model))
    return {
      source,
      anchor: source.model,
      release,
      lightning,
      reaction: reactionPlan(skill, level, release, lightning.flight, null, null, lightning),
      level,
      skill,
      duration: lightning.duration,
      flight: lightning.flight,
    }
  const action = actionPlan(db, skill, level, source, release)
  if (action && resolveModel(db.modelIndex, source?.model))
    return {
      source,
      anchor: source.model,
      release,
      flight: 0,
      skill,
      level,
      action,
      duration: action.duration,
      note: action.note,
    }
  const summon = level.summons.map((id) => db.unit.get(id)).find((x) => x?.model)
  if (skill.code === 'AUls' && summon?.attacks.length) {
    const swarm = swarmPlan(level, release, summon)
    const art = [{ role: '投射物', file: swarm.weapon.model, source: summon.id }]
    return {
      skill,
      level,
      source,
      summon,
      swarm,
      release,
      flight: 0,
      art,
      anchor: summon.model,
      targetUnit: db.unit.get('hfoo'),
      duration: swarm.duration,
      note: swarm.note,
    }
  }
  const missile = skill.code !== 'Asph' && level.effects.find((e) => e.role === '投射物')
  const blizzard =
    ['AHbz', 'ANrf'].includes(skill.code) && level.data.datac && level.effects.some((e) => e.role === '效果')
  const spin = skill.code === 'AOww'
  const blink = skill.code === 'AEbl'
  const growth = growthFactor(skill, level)
  const material = materialPlan(skill, level, summon)
  if (!material && !level.sounds?.length && growth === 1) {
    if (!owner && !summon && !level.effects.length) return
    if (!level.effects.length && !summon && !spin && !skill.anim?.length) return
  }
  const anchor = level.effects[0]?.file || summon?.model || source?.model
  if (!resolveModel(db.modelIndex, anchor)) return
  const plan = blizzard ? blizzardPlan(level) : null
  const air =
    missile && level.targets?.includes('air') && (!level.targets.includes('ground') || skill.code === 'Aens')
  const targetUnit = summon || db.unit.get(air ? 'hgry' : material?.kind === 'frozen' ? 'hhou' : 'hfoo')
  const path = missile && trajectory(source, targetUnit, skill, summon)
  const flight = missile ? Math.max(0.18, path.distance / (skill.missileSpeed || 650)) : 0
  const barrage = barragePlan(skill, level, release, path)
  const reaction = summon ? null : reactionPlan(skill, level, release, flight, barrage, plan)
  const duration = material
    ? release + flight + material.delay + material.hold + (material.restore ? 1.25 : 0.5)
    : plan
      ? plan.duration + 1.5
      : Math.max(3.5, flight + release + 2)
  const note =
    skill.code === 'Absk'
      ? '狂暴 · 双矛附着红光 · 演示放大 ' + Math.round((growth - 1) * 100) + '%'
      : growth !== 1
        ? '体型放大 ' + Math.round((growth - 1) * 100) + '%'
        : material?.note ||
          barrage?.note ||
          reaction?.note ||
          (level.summonGroup && '召唤 ' + level.summonGroup.length + ' 个单位')
  return {
    source,
    summon,
    plan,
    art: skill.code === 'Ambt' ? wellArt(source, level) : undefined,
    anchor,
    flight,
    release,
    spin,
    blink,
    level,
    skill,
    duration: barrage?.duration || reaction?.duration || duration,
    reaction,
    barrage,
    path,
    targetUnit,
    growth,
    material,
    note,
  }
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
  if (level.effects.some((e) => e.file?.endsWith('/generalauratarget.mdx')))
    return { passive: true, friendly: true, self: false, aura: true }
  if (['AOww', 'Awar', 'ANca', 'AHbh', 'AEim'].includes(skill.code))
    return { passive: false, friendly: false, self: false, close: true }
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
export async function buildDemo(spec, db, scene, load, settings = {}) {
  const { source, summon, plan, spin, level, skill, flight, release, lightning, blink } = spec
  const { reaction, barrage, material, weapon } = spec
  const impact = barrage?.first ?? reaction?.hit ?? release + flight
  const mode = demoTarget(skill, level)
  const selfOnly = !weapon && (material?.self ?? (!lightning && !summon && !flight && !plan && mode.self))
  let x0 = -180
  if (barrage?.volcano) x0 = -352
  else if (weapon) x0 = weapon.x0
  else if (selfOnly || barrage?.fan) x0 = 0
  else if (mode.close) x0 = -70
  else if (['AOws', 'AHtc'].includes(skill.code)) x0 = -80
  else if (plan) x0 = -235
  else if (skill.code === 'ANfl') x0 = -175
  else if (lightning) x0 = lightning.bolts.length > 1 ? -225 : -195
  const x1 = weapon
    ? weapon.positions[0][0]
    : selfOnly
      ? 0
      : plan || barrage
        ? 145
        : mode.close
          ? 70
          : ['AOws', 'AHtc'].includes(skill.code)
            ? 85
            : 180
  const actors = []
  const fetchModel = async (file) => {
    const row = resolveModel(db.modelIndex, file)
    return row ? load(row.file) : null
  }
  const targetUnit = spec.targetUnit || db.unit.get(lightning?.target || 'hfoo')
  const art =
    spec.art ||
    lightning?.effects ||
    level.effects.filter((e) => skill.code !== 'Asph' || e.role !== '投射物')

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

  let frameStep = 0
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
    let index = model.sequences.indexOf(patterns)
    if (index < 0 && Array.isArray(patterns))
      for (const re of patterns) {
        index = model.sequences.findIndex((seq) => re.test(seq.name))
        if (index !== -1) break
      }
    if (index < 0 && model.sequences.length) index = 0
    if (!item.visible || item.index !== index || age < item.age) {
      obj.show()
      obj.setSequence(index)
      obj.clearEmittedObjects()
      for (const e of obj.particleEmitters2 || []) e.lastEmissionKey = -1
      item.index = index
      item.visible = true
    }
    item.age = age
    const seq = model.sequences[index]
    if (seq) {
      const [start, end] = seq.interval,
        len = Math.max(1, end - start)
      obj.setSequenceLoopMode(loop ? 2 : 1)
      // The viewer adds this step before sampling bones. Adding it twice
      // makes a shorter frame look like a loop to the sound event tracker.
      obj.frame = start + (loop ? (age * 1000) % len : Math.min(len, age * 1000)) - frameStep
    }
  }
  const stand = [/^stand$/i, /^stand( -)?( ?\d+)?$/i, /^stand/i]
  const berserk = skill.code === 'Absk'
  const dual = berserk && source.animProps?.includes('alternate')
  if (dual) stand.unshift(/^stand alternate/i)
  const anim = skill.anim?.filter((w) => /^[a-z0-9]+$/i.test(w))
  const cast = [
    ...(barrage?.heal ? [/spell channel/i] : []),
    ...(skill.code === 'AHbh' ? [/attack/i] : []),
    ...(spin ? [/spin/i] : []),
    ...(lightning?.channel ? [/channel/i] : []),
    ...(skill.code === 'Alit' ? [/attack/i] : []),
    ...(anim?.length ? [new RegExp(anim.join('.*'), 'i')] : []),
    /^spell$/i,
    /spell/i,
    ...(spec.growth > 1 ? [] : [/attack/i]),
    ...stand,
  ]
  function setColors(color) {
    for (const a of actors) a.obj.setTeamColor(a.enemy ? (color === 0 ? 1 : 0) : color)
  }
  const bursts = (targets) => createBursts(spec, targets, { db, fetchModel, actor, pose, settings })
  if (spec.action || spec.swarm || spec.process || spec.buff) {
    const build = spec.process ? buildProcess : spec.buff ? buildBuff : spec.swarm ? buildSwarm : buildAction
    const animate = await build(spec, {
      bursts,
      actor,
      pose,
      fetchModel,
      stand,
      cast,
      attachment,
      db,
      load,
      step: () => frameStep,
    })
    const terrain =
      spec.process && ['Abds', 'Abdl', 'Abgs', 'Abgl'].includes(skill.id) && scene.viewer
        ? await blightRenderer(scene, load, level)
        : null
    return {
      terrain,
      cues: spec.process?.cues,
      update(t, color, lift, step = 0) {
        frameStep = step
        setColors(color)
        animate(t)
      },
    }
  }
  const [casterModel, targetModel, models] = await Promise.all([
    fetchModel(source?.model),
    selfOnly || blink ? null : fetchModel(targetUnit?.model),
    Promise.all(art.map((x) => fetchModel(x.file))),
  ])
  const caster = actor(casterModel, x0, barrage?.herd ? 158 : 0, source?.stats.moveheight || 0)
  let attackPose
  if (weapon) {
    caster.obj.setUniformScale(source.scale || 1)
    const building = source.building && buildingAnimations(casterModel, source)
    const strike = building ? building.attack : weaponAnimation(casterModel, source, weapon, true)
    const idle = building ? building.stand : weaponAnimation(casterModel, source, weapon, false)
    const match = (seq) => ({ test: (name) => name === seq?.name })
    const attack = [match(strike), match(idle), ...stand]
    const rest = [match(idle), ...stand]
    const length = strike ? (strike.interval[1] - strike.interval[0]) / 1000 : 0
    attackPose = (t) => {
      const age = t - weapon.windup
      if (!strike) pose(caster, t, rest)
      else if (age >= 0 && age < length) pose(caster, age, attack, false)
      else pose(caster, age < 0 ? t : age - length, rest)
    }
  }
  const group = level.summonGroup?.map((id) => db.unit.get(id))
  const groupModels = group && (await Promise.all(group.map((u) => fetchModel(u.model))))
  const count = group?.length || 1
  const positions = barrage?.volcano
    ? barrage.positions
    : weapon
      ? weapon.positions
      : reaction?.kind === 'fire'
        ? [[x1 - 108, -55]]
        : barrage?.fan
          ? barrage.shots.map((s) => s.to.slice(0, 2))
          : barrage?.heal
            ? [
                [95, -68],
                [180, 65],
              ]
            : lightning
              ? targetPositions(lightning.bolts.length, skill.code === 'ANfl')
              : count > 1
                ? targetPositions(count, false)
                : [[x1, 0]]
  const friendly = lightning?.friendly ?? mode.friendly
  const targets =
    selfOnly || blink
      ? []
      : positions.map(([x, y], i) =>
          actor(
            groupModels?.[i] || targetModel,
            x,
            y,
            (group?.[i] || targetUnit)?.stats.moveheight || 0,
            !summon && !friendly
          )
        )
  const target = selfOnly ? caster : targets[0]
  if (weapon?.type === 'tree') {
    const skin = await load('replaceabletextures/lordaerontree/lordaeronsummertree.dds')
    if (skin) for (const tree of targets) tree.obj.setTexture(0, skin)
  }
  if (weapon?.rocket) for (const unit of targets) unit.obj.setUniformScale(0.68)
  const origins = targets.map((t) => Array.from(t.obj.localLocation))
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
  const channel =
    !!plan || spin || lightning?.channel || anim?.includes('channel') || anim?.includes('looping')
  const effects = []
  const injury = await bursts(targets)
  if (injury) effects.push(injury)
  const cues = []
  if (skill.code === 'Apts') {
    const cloud = actor(await fetchModel(db.unit.get(level.summons[0])?.model), x1, 0, 0)
    effects.push((t) => pose(cloud, t - impact, stand))
  }
  // Birth tracks can be shorter than a single render frame. The flight
  // animation uses Stand, but its launch sound belongs to Birth.
  function launch(model, start) {
    const birth = model.sequences.find((s) => /^birth/i.test(s.name))
    if (!birth || !lengthOf(model, /^stand/i)) return
    for (const event of model.eventObjects) {
      if (event.type !== 'SND') continue
      const key = db.mechanics.sounds.events[event.id.trim().toUpperCase()]
      for (const t of event.tracks)
        if (key && t >= birth.interval[0] && t <= birth.interval[1])
          cues.push({ key, start: start + (t - birth.interval[0]) / 1000 })
    }
  }
  art.forEach((e, i) => {
    const model = models[i]
    if (!model) return
    if (material?.ward && e.role === '目标') return
    if (
      material?.kind === 'poison' &&
      art.findIndex((item) => item.file === e.file && item.attach === e.attach) < i
    )
      return
    const birth = lengthOf(model, /^birth/i),
      death = lengthOf(model, /^death/i)
    if (e.well) {
      const surface = actor(model, 0, 0, wellHeight(level))
      surface.obj.setParent(caster.obj)
      effects.push((t) => {
        surface.obj.setLocation([0, 0, wellHeight(level, 1 - 0.32 * ease((t - release) / 0.65))])
        pose(surface, t, stand)
      })
      return
    }
    if (lightning) {
      const life = lengthOf(model, /^stand/i) || birth
      if (e.role === '投射物') {
        launch(model, release)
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
    if (e.role === '投射物') {
      const shots = weapon?.shots || barrage?.shots || [{ ...spec.path, start: release, impact }]
      for (const [index, shot] of shots.entries()) {
        if (!index || weapon?.slot.kind !== 'mbounce') launch(model, shot.start)
        const fx = actor(model, ...shot.from)
        const flying = [/^stand/i, new RegExp('^birth - ' + ((index % 10) + 1) + '$', 'i'), /^birth/i]
        const life = barrage?.herd || shot.last === false ? 0 : death
        effects.push((t, lift) => {
          if (t < shot.start || t >= shot.impact + life) return pose(fx, -1)
          const r = Math.min(1, (t - shot.start) / (shot.impact - shot.start))
          const { pos, rotation } = flightPose(shot, r, shot.ground ? 0 : lift)
          fx.obj.setLocation(pos)
          fx.obj.setRotation(r >= 1 ? [0, 0, 0, 1] : rotation)
          if (t >= shot.impact) return pose(fx, t - shot.impact, [/^death/i], false)
          pose(fx, t - shot.start, flying, !!lengthOf(model, /^stand/i))
        })
      }
      return
    }
    if (weapon && (e.role === '命中' || ['Aflk', 'Afsh'].includes(skill.code))) {
      if (art.findIndex((item) => item.file === e.file) !== i) return
      for (const [k, unit] of targets.entries()) {
        if (k && e.role === '命中') continue
        const fx = actor(model, ...origins[k])
        // Instant weapons make a single burst at the victim's impact
        // height. Keep it in world space even while the target animates.
        if (e.role === '命中') {
          const [x, y, z] = origins[k]
          fx.obj.setLocation([x, y, z + targetUnit.impactZ])
          effects.push((t) => pose(fx, t - reaction.hits[k], [/^birth/i, /^stand/i], false))
          continue
        }
        const node = attachment(unit, e.attach || 'chest')
        fx.obj.setParent(node || unit.obj)
        fx.obj.setLocation([0, 0, node ? 0 : targetUnit.impactZ])
        effects.push((t) => pose(fx, t - reaction.hits[k], [/^birth/i, /^stand/i], false))
      }
      return
    }
    if (barrage?.volcano) {
      if (e.role === '目标') {
        for (const [k, unit] of targets.entries()) {
          const overhead = attachment(unit, 'overhead')
          const fx = actor(model, 0, 0, overhead ? 0 : 120)
          fx.obj.setParent(overhead || unit.obj)
          effects.push((t) => {
            const age = t - reaction.waves[k].findLast((hit) => hit <= t)
            if (!(age >= 0 && age < reaction.stun)) return pose(fx, -1)
            pose(fx, age, stand)
          })
        }
      } else {
        const [x, y] = barrage.crater
        const fx = actor(model, x, y, 0)
        effects.push((t) => {
          if (e.role === '特殊') return pose(fx, t - barrage.end, [/^birth/i], false)
          if (t >= barrage.end) return pose(fx, t - barrage.end, [/^death/i], false)
          if (t < release + birth) return pose(fx, t - release, [/^birth/i], false)
          pose(fx, t - release - birth, stand)
        })
      }
      return
    }
    if (barrage && e.role === '特殊') {
      if (barrage.heal) {
        for (const unit of targets) {
          const fx = actor(model, ...unit.obj.localLocation)
          const hits = barrage.shots.filter((_, i) => i % barrage.count === 0).map((shot) => shot.impact)
          effects.push((t) => {
            const start = hits.findLast((v) => v <= t)
            pose(fx, start === undefined || t >= start + birth ? -1 : t - start, [/^birth/i], false)
          })
        }
      } else
        for (const shot of barrage.shots) {
          const fx = actor(model, ...shot.to)
          effects.push((t) => pose(fx, t >= shot.impact + birth ? -1 : t - shot.impact, [/^birth/i], false))
        }
      return
    }
    if (reaction?.kind === 'impale' && e.role !== '目标') {
      const count = e.role === '特殊' ? 5 : 1
      for (let k = 1; k <= count; k++) {
        const ratio = count === 1 ? 1 : k / (count + 1)
        const fx = actor(model, x0 + (x1 - x0) * ratio, 0, 0)
        const start = release + (impact - release) * ratio
        effects.push((t) => pose(fx, t >= start + birth ? -1 : t - start, [/^birth/i], false))
      }
      return
    }
    if (reaction?.kind === 'cyclone') {
      if (e.source === 'Bcy2') return
      const fx = actor(model, x1, 0, 0)
      effects.push((t) => {
        if (t >= reaction.end) return pose(fx, t - reaction.end, [/^death/i], false)
        if (t < release + birth) return pose(fx, t - release, [/^birth/i], false)
        pose(fx, t - release - birth, stand)
      })
      return
    }
    if (reaction?.kind === 'snare' && e.role === '目标') {
      const airborne = ['Bwea', 'Bena'].includes(e.source)
      const fx = actor(model, x1, 0, 0)
      // The airborne net follows the mount. The ground mesh is based at
      // terrain level, even when the buff has no attachment (Beng).
      if (airborne) {
        fx.obj.setParent(attachment(target, e.attach) || target.obj)
        fx.obj.setLocation([0, 0, 0])
      }
      const start = airborne ? impact : reaction.land
      const end = airborne ? reaction.land : reaction.end
      const size = model.sequences.some((s) => /^stand large/i.test(s.name)) ? ' large' : ''
      const clip = (name) => [new RegExp('^' + name + size, 'i'), new RegExp('^' + name, 'i')]
      const opening = clip('birth'),
        hold = clip('stand'),
        closing = clip('death')
      const openTime = lengthOf(model, opening[0]) || birth
      const fadeTime = airborne ? 0 : lengthOf(model, closing[0]) || death
      effects.push((t) => {
        if (t < start || t >= end + fadeTime) return pose(fx, -1)
        if (!airborne) {
          const [x, y] = target.obj.localLocation
          fx.obj.setLocation([x, y, 0])
        }
        if (t >= end) return pose(fx, t - end, closing, false)
        if (t < start + openTime) return pose(fx, t - start, opening, false)
        pose(fx, t - start - openTime, hold)
      })
      return
    }
    if (reaction?.kind === 'fire' && e.role === '特殊' && e !== art.find((item) => item.role === '特殊'))
      return
    if (mode.aura && e.role === '特殊') return
    if (group && !e.attach && ['目标', '效果', '特殊'].includes(e.role)) {
      if (art.findIndex((item) => item.file === e.file) !== i) return
      for (const unit of targets) {
        const fx = actor(model, ...unit.obj.localLocation)
        effects.push((t) => pose(fx, t - impact, [/^birth/i, /^stand/i], false))
      }
      return
    }
    const thrower =
      (material && e.role === '目标' && e.attach === 'weapon') ||
      (mode.aura && e.source === skill.id) ||
      (skill.code === 'AEim' && e.role === '目标') ||
      e.role === '施法者' ||
      (blink && e.role === '特殊') ||
      (e.role === '效果' && ['AEsf', 'AEtq', 'AEfk'].includes(skill.code))
    const anchor = thrower ? caster : target
    const attach = e.attach?.split(',')[0].toLowerCase()
    const node = attachment(
      anchor,
      dual && e.attach?.startsWith('weapon,') ? e.attach + ',alternate' : e.attach
    )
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
    if (summon && e.role === '特殊' && !node) {
      for (const item of targets) {
        const fx = actor(model, ...item.obj.localLocation)
        effects.push((t) => pose(fx, t - impact, [/^birth/i, /^stand/i], false))
      }
      return
    }
    if (skill.code === 'AOsf' && e.role === '效果') return
    const fx = actor(model, thrower ? x0 : x1, 0, z + (anchor?.obj.localLocation[2] || 0))
    if ((reaction?.kind === 'fire' || material) && e.role === '目标' && !node && !thrower) {
      fx.obj.setParent(target.obj)
      fx.obj.setLocation([0, 0, 0])
    }
    if (node) {
      fx.obj.setParent(node)
      fx.obj.setLocation([0, 0, 0])
    }
    let start = impact
    if (thrower || mode.passive) start = 0
    else if (plan) start = level.cast + 0.8
    if (blink) start = release + (thrower ? 0 : level.dur)
    if (material?.kind === 'phase' && e.source !== skill.id) start += material.hold
    const loop = model.sequences.some((s) => /^stand/i.test(s.name) && !s.nonLooping)
    if (reaction?.kind === 'impale') start = reaction.land
    if (reaction?.kind === 'fire' && e.source === 'XHfs') start = reaction.end
    effects.push((t) => {
      const age = t - start
      if (material?.kind === 'phase' && age >= Math.max(birth, 0.55)) return pose(fx, -1)
      if (material?.restore && e.role === '目标' && !thrower && age >= material.hold) {
        const tail = age - material.hold
        return pose(fx, tail < death ? tail : -1, [/^death/i], false)
      }
      if (reaction?.kind === 'fire' && e.source === skill.id && e.role === '效果' && t >= reaction.end)
        return pose(fx, t - reaction.end, [/^death/i], false)
      if (['impale', 'stun'].includes(reaction?.kind) && e.role === '目标' && t >= reaction.end)
        return pose(fx, -1)
      if (skill.code === 'AEim' && !thrower && age >= 0)
        return pose(fx, age % (level.dur || 1), [/^birth/i, /^stand/i], false)
      if (skill.code === 'AEsf' && e.role === '目标' && age >= 0 && level.data.datab > 0)
        return pose(fx, age % level.data.datab, [/birth/i], false)
      if (birth) {
        if (age < birth) return pose(fx, age, [/^birth/i], false)
        return pose(
          fx,
          model.sequences.some((s) => /^stand/i.test(s.name)) ? age - birth : -1,
          [/^stand/i],
          loop
        )
      }
      pose(fx, age, [/^stand/i, /birth/i], loop)
    })
  })
  function update(time, color, lift, step = 0) {
    frameStep = step
    setColors(color)
    if (spec.growth > 1) {
      const amount = ease((time - impact) / 0.36) * (berserk ? ease((spec.duration - time) / 0.36) : 1)
      target.obj.setUniformScale(1 + (spec.growth - 1) * amount)
    }
    const amount = material ? materialAt(material, time - impact) : 0
    if (material) applyMaterial(target, material.kind, amount)
    const castEnd = barrage
      ? barrage.shots.at(-1).start + 0.55
      : reaction?.kind === 'fire'
        ? impact + 0.3
        : channel
          ? lightning
            ? release + level.dur
            : Infinity
          : release + 0.65
    const casting =
      !mode.passive && !material?.self && time < castEnd && (skill.owners.length || source.id !== 'hfoo')
    if (blink) caster.obj.setLocation([time < release + level.dur ? x0 : x1, 0, 0])
    const vanishing = blink && time >= release && time < release + level.dur
    const age = casting || mode.passive || time < castEnd ? time : time - castEnd
    if (attackPose) attackPose(time)
    else if (skill.code === 'AOwk') {
      const move = Math.min(1, Math.max(0, (time - impact) / material.hold))
      caster.obj.setLocation([-148 + 296 * move, 0, source.stats.moveheight])
      pose(caster, time * (1 + level.data.datab), move > 0 && move < 1 ? [/^walk/i, ...stand] : stand)
    } else pose(caster, vanishing ? -1 : age, casting ? cast : stand, !casting || !!channel)
    for (const [i, target] of targets.entries()) {
      if (skill.code === 'Amfl' && time >= release && time < release + 1.3) {
        pose(target, time - release, [/spell/i, /attack/i], false)
        continue
      }
      if (weapon?.missing || ['structure', 'tree'].includes(weapon?.type)) {
        pose(target, time, stand)
        continue
      }
      if (material?.kind === 'frozen' && amount > 0) {
        pose(target, impact, stand, false)
        continue
      }
      if (reaction) {
        reactTarget(target, origins[i], reaction, time, i, pose, stand)
        continue
      }
      const birth = summon ? lengthOf(target.model, /^birth/i) : 0
      const age = summon ? time - impact : time
      if (age < birth) pose(target, age, [/^birth/i], false)
      else pose(target, age - birth, stand)
    }
    for (const animate of effects) animate(time, lift)
  }
  return { update, draw, cues }
}
