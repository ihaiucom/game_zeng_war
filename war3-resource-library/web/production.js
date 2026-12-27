import { ease, lengthOf } from './actions.js'
import { wellArt, wellHeight } from './moonwell.js'

export const modeLabels = {
  build: '建造',
  upgrade: '升级',
  produce: '生产',
  research: '研究',
  ability: '技能',
}
export function buildingSounds(bank, u) {
  const race = u.race
  const first = (...choices) => choices.find((key) => bank.clips[key])
  const loops = {
    undead: 'undeadbuildingconstructionloop',
    orc: 'orcbuildingconstructionloop',
    nightelf: 'nightelfgrowingloop',
    naga: 'nagaconstructionloop',
  }
  return {
    selection: first(u.voice + 'what'),
    place: first('placebuildingdefault'),
    constructing: first('constructingbuilding' + race, 'constructingbuildingdefault'),
    loop: first(u.building?.loop, loops[race], 'buildingconstructionloop'),
    done: first('jobdonesound' + race, 'upgradecompletegeneric'),
    upgrade: first('upgradecomplete' + race, 'upgradecompletegeneric'),
    research: first('researchcomplete' + race, 'researchcompletegeneric'),
  }
}
const ordinals = ['first', 'second', 'third', 'fourth', 'fifth']
const rooted = (u) => u?.abilities?.some((id) => id === 'Aro1' || id === 'Aro2')
const livingTree = (u) => u?.abilities?.includes('Atol')
const buildingActions = [
  'Abds',
  'Abdl',
  'Abgs',
  'Abgl',
  'Aro1',
  'Aro2',
  'Amic',
  'Abtl',
  'Sbtl',
  'Astd',
  'Slo2',
  'Adri',
  'Aenc',
  'Asac',
  'Argl',
  'Arlm',
  'Awrp',
  'Aosp',
  'Aorb',
  'Agld',
  'Aegm',
  'Abun',
]

// A tower may share one Birth Upgrade across three branches, but have
// separate Stand clips for each. Match tokens regardless of their order.
export function unitSequence(model, u, action = 'stand') {
  const tags = u?.animProps || []
  const alternate = tags.includes('alternate') || rooted(u)
  const buildingAttack = action === 'attack' && u?.building
  let best,
    top = -Infinity
  for (const s of model.sequences) {
    const name = s.name.trim().toLowerCase()
    const tokens = name.split(/[^a-z]+/)
    if (
      action === 'work'
        ? !tokens.includes('work')
        : action === 'stand'
          ? !tokens.includes('stand') || tokens.includes('work')
          : !name.startsWith(action) && !(buildingAttack && name.startsWith('alternate attack'))
    )
      continue
    if (/death|decay|cinematic|portrait|stand hit/.test(name)) continue
    // A shared tower model may only contain a firing clip for one upgrade.
    // "Stand ... Ready Attack" belongs to the idle loop of the other towers.
    if (buildingAttack) {
      if (tokens.includes('upgrade') && !tags.includes('upgrade')) continue
      const branches = ordinals.filter((tag) => tokens.includes(tag))
      if (branches.length && !branches.some((tag) => tags.includes(tag))) continue
    }
    let score = 0
    for (const t of ['upgrade', ...ordinals]) {
      const wanted = tags.includes(t)
      if (tokens.includes(t)) score += wanted ? 20 : -6
      else if (wanted) score -= 3
    }
    if (tokens.includes('alternate') === alternate) score += 8
    if (name === action) score += 2
    if (/ready|attack|victory|lumber|gold|defend|channel/.test(name)) score -= 1
    if (score > top) {
      top = score
      best = s
    }
  }
  return best
}

export function buildingAnimations(model, unit) {
  const stand = unitSequence(model, unit)
  return {
    stand,
    work: unitSequence(model, unit, 'work') || stand,
    attack: unitSequence(model, unit, 'attack'),
  }
}

function family(db, unit) {
  const path = [unit]
  while (path[0].building?.from.length) {
    const prev = db.unit.get(path[0].building.from[0])
    if (!prev || path.includes(prev)) break
    path.unshift(prev)
  }
  return path
}
function routes(db, path) {
  return (path.at(-1).building?.upgrades || []).flatMap((id) => {
    const next = db.unit.get(id)
    if (!next || path.includes(next)) return []
    const route = [...path, next]
    return [route, ...routes(db, route)]
  })
}

export function unitOptions(db, u) {
  const result = {}
  const add = (mode, option) => (result[mode] ??= []).push({ mode, ...option })
  const { building: b } = u
  if (b) {
    const path = family(db, u)
    if (path[0].building.birth) add('build', { name: path.map((v) => v.name).join(' → '), path, target: u })
    const paths = routes(db, [u])
    if (path.length > 1) paths.push(path.slice(-2))
    if (path.length > 2) paths.push(path)
    for (const route of paths)
      add('upgrade', { name: route.map((v) => v.name).join(' → '), path: route, target: route.at(-1) })
    if (!paths.length)
      for (const [i, tag] of b.variants.entries()) {
        const variant = { ...u, animProps: ['upgrade', tag], name: '外观 ' + (i + 1) }
        add('upgrade', {
          name: '模型动画 · ' + variant.name,
          variant: true,
          path: [u, variant],
          target: variant,
        })
      }
  }
  if (u.type === '英雄') add('upgrade', { name: '英雄升级', hero: true, target: u })
  const tech = db.mechanics.tech
  const priority = (t) => (['Robk', 'Rhrt', 'Rosp', 'Rorb', 'Rhgb', 'Recb'].includes(t.id) ? 0 : 1)
  const list = (ids) =>
    ids
      .map((id) => tech[id])
      .filter((t) => t?.producers.length)
      .sort((a, b) => priority(a) - priority(b))
  for (const t of list(u.technologies))
    add('upgrade', { tech: t, name: t.levels[0].name, subject: u, producer: db.unit.get(t.producers[0]) })
  if (b) {
    for (const id of [...u.train, ...b.sells]) {
      const target = db.unit.get(id)
      if (!target) continue
      const hire = !u.train.includes(id)
      add('produce', {
        target,
        name: (hire ? '雇佣 · ' : '') + target.name + (id === 'hrtt' ? '（火箭弹幕）' : ''),
        hire,
      })
    }
    for (const t of list(u.researches)) {
      const subject = t.affected.map((id) => db.unit.get(id)).find((v) => v?.model)
      add('research', { tech: t, name: t.levels[0].name, producer: u, subject })
    }
    const passives = ['Abds', 'Abdl', 'Abgs', 'Abgl', 'Arlm', 'Argl', 'Avul']
    const ids = [...new Set([...u.abilities, ...u.auto])].sort(
      (a, b) => Number(passives.includes(a)) - Number(passives.includes(b))
    )
    for (const id of ids) {
      const skill = db.skill.get(id)
      if (skill)
        add('ability', {
          skill,
          name: skill.name,
          passive:
            !skill.levels.some((l) => l.effects.length || l.summons.length) && !buildingActions.includes(id),
        })
    }
  }
  return result
}

function construction(db, path, mode, realTime, variant) {
  let time = mode === 'build' ? 0 : 1
  const steps = []
  for (let i = mode === 'build' ? 0 : 1; i < path.length; i++) {
    const unit = path[i],
      previous = path[i - 1]
    const seconds = variant ? 0 : unit.stats.bldtm
    const span = realTime && seconds ? seconds : Math.min(8, Math.max(4, seconds / 19))
    const cost = (key) =>
      Math.max(0, unit.stats[key] - (previous && !db.mechanics.relativeUpgradeCost ? previous.stats[key] : 0))
    steps.push({
      unit,
      previous,
      start: time,
      end: time + span,
      seconds,
      gold: cost('goldcost'),
      wood: cost('lumbercost'),
      name: (previous ? '升级至' : '建造') + unit.name,
    })
    time += span + 1.55
  }
  return steps
}

export function processDemo(db, unit, option, { rank = 0, level = 1, realTime = false } = {}) {
  const { mode, path, tech, hero, producer, subject, hire, skill: ability } = option
  const info = tech?.levels[rank]
  const source = producer || path?.[0] || unit
  let target = option.target || subject
  let steps = [],
    title = option.name,
    seconds = 0
  const cues = []
  function cue(key, start, end, speech = false) {
    if (key && db.mechanics.sounds.clips[key]) cues.push({ key, start, loop: end != null, end, speech })
  }
  const sounds = buildingSounds(db.mechanics.sounds, source)
  let start = 0.6,
    end = 1.1,
    duration = 4
  let after
  if (path) {
    steps = construction(db, path, mode, realTime, option.variant)
    start = steps[0].start
    end = steps.at(-1).end
    duration = end + 2.8
    for (const step of steps) {
      const fx = buildingSounds(db.mechanics.sounds, step.unit)
      const sameFile = db.mechanics.sounds.clips[fx.loop]?.files.includes(
        db.mechanics.sounds.clips[fx.constructing]?.files[0]
      )
      if (!step.previous) cue(fx.place, step.start)
      if (!sameFile) cue(fx.constructing, step.start + (step.previous ? 0 : 0.32))
      cue(fx.loop, step.start, step.end)
      if (!option.variant) cue(step.previous ? fx.upgrade : fx.done, step.end, undefined, true)
    }
  } else if (hero) {
    start = 0.55
    end = start
    title = '等级 ' + Math.max(1, level - 1) + ' → ' + Math.max(2, level)
    duration = 3.55
  } else if (tech) {
    seconds = info.seconds
    end = start + (realTime && seconds ? seconds : 4)
    duration = end + 3.2
    title = info.name
    const replacement = tech.effects.find((e) => e.kind === 'rtma' && e.base < 0)
    after = db.unit.get(replacement?.code)
    cue(sounds.research, end, undefined, true)
  } else if (mode === 'produce') {
    seconds = hire ? 0 : target.stats.bldtm
    end = hire ? start : start + (realTime && seconds ? seconds : Math.min(6, Math.max(3, seconds / 8)))
    duration = end + 3.3
    cue(target.voice + 'ready', end, undefined, true)
  } else if (ability) {
    end = start + 2.5
    duration = 5
    if (['Aro1', 'Aro2', 'Aeat', 'Aent', 'Asac', 'Abtl', 'Sbtl', 'Amic', 'Agyd'].includes(ability.id)) {
      duration = 7.6
      end = 5.5
    }
  }
  const id = [unit.id, mode, title, target?.id, ability?.id, tech?.id, rank, level, realTime].join('-')
  const l = ability?.levels[rank] || { effects: [], status: [], summons: [], data: {} }
  const skill = ability || { id, code: mode, owners: [source.id], levels: [l] }
  const process = {
    ...option,
    unit,
    source,
    target,
    after,
    cues,
    info,
    steps,
    title,
    start,
    end,
    seconds,
    rank,
    level,
  }
  return {
    key: id,
    process,
    source,
    targetUnit: target,
    anchor: source.model,
    level: l,
    skill,
    release: start,
    flight: 0,
    duration,
    unitPreview: true,
  }
}

// Show the difference for this research level in isolation. A dice
// upgrade adds one roll of the unit's own die, not a flat point of damage.
export function researchChanges(subject, tech, rank) {
  if (!subject) return []
  const stats = subject.stats,
    changes = []
  const fields = {
    rhpx: ['生命值', 'hp'],
    rmnx: ['魔法值', 'manan'],
    rmvx: ['移动速度', 'spd'],
    rarm: ['护甲', 'def'],
  }
  for (const e of tech.effects) {
    const amount = (level) =>
      !level ? 0 : e.kind === 'rarm' ? stats.defup * level : e.base + e.mod * (level - 1)
    const a = amount(rank),
      b = amount(rank + 1)
    if (a === b) continue
    if (fields[e.kind]) {
      const [name, key] = fields[e.kind]
      changes.push([name, stats[key] + a, stats[key] + b])
    } else if (['ratd', 'ratx', 'ratr'].includes(e.kind)) {
      for (const w of subject.attacks) {
        const ranged = e.kind === 'ratr'
        const label = (ranged ? '射程' : '攻击力') + (subject.attacks.length > 1 ? ' ' + w.index : '')
        const value = (n) =>
          ranged ? w.range + n : w.min + n + ' – ' + (w.max + n * (e.kind === 'ratd' ? w.sides : 1))
        changes.push([label, value(a), value(b)])
      }
    }
  }
  return changes
}

export function processStatus(p, time) {
  const step = p.steps.find((s) => time < s.end) || p.steps.at(-1) || p
  const { start, end, seconds } = step
  const progress = Math.min(1, Math.max(0, (time - start) / (end - start || 1)))
  if (time < start) return { text: p.steps.length ? step.previous.name : '准备', progress: 0 }
  if (time >= end)
    return {
      text: p.hero
        ? p.title
        : p.ability || p.skill
          ? p.title
          : (p.hire ? '雇佣' : modeLabels[p.mode]) +
            '完成 · ' +
            (p.target?.name && !p.tech ? p.target.name : p.title),
      progress: 1,
    }
  const label =
    step.name && p.steps.length
      ? step.name
      : p.tech
        ? '研究' + p.title
        : p.mode === 'produce'
          ? '训练' + p.title
          : p.title
  return { text: label, progress, seconds }
}

// Pick the appropriate stand, work and upgrade sequences once per model.
// All frame selection below depends on absolute time, also when dragging.
export async function buildProcess(spec, tools) {
  const { actor, pose, fetchModel, attachment, db } = tools
  const p = spec.process
  const { source, subject, producer, tech, target, after, start, end, steps } = p
  const pair = p.mode === 'produce' || (tech && subject && subject !== producer)
  const baseX = pair ? -114 : 0
  const make = async (u, x = 0, y = 0, enemy = false) => {
    const item = actor(await fetchModel(u.model), x, y, u.stats.moveheight || 0, enemy)
    item.obj.setUniformScale(u.scale || 1)
    return item
  }
  const center = await make(source, baseX)
  const idle = (item, u, t) => pose(item, t, unitSequence(item.model, u) || [/stand/i])
  const work = (item, u, t) =>
    pose(item, t, unitSequence(item.model, u, 'work') || unitSequence(item.model, u) || [/stand/i])
  const once = (item, t, seq) => {
    if (!item || !seq) return
    const duration = (seq.interval[1] - seq.interval[0]) / 1000
    pose(item, t < duration ? t : -1, seq, false)
  }
  async function artOn(item, art) {
    const model = await fetchModel(art.file)
    if (!model) return
    const fx = actor(model, 0, 0, 0)
    fx.obj.setParent(attachment(item, art.attach) || item.obj)
    return fx
  }
  const tree = async (item) => Promise.all(db.skill.get('Atol').levels[0].effects.map((e) => artOn(item, e)))
  if (p.hero) {
    const fx = await artOn(center, db.skill.get('AHer').levels[0].effects[0])
    return (t) => {
      idle(center, source, t)
      once(fx, t - start, fx.model.sequences[0])
    }
  }
  if (steps.length) {
    const isTree = livingTree(source)
    const branches = isTree ? await tree(center) : []
    const phases = steps.map((step) => {
      const { unit, previous } = step
      const birth = unitSequence(center.model, unit, 'birth')
      const growth = !!previous && isTree
      const seq = growth ? unitSequence(center.model, unit, 'work') : birth
      const len = (seq.interval[1] - seq.interval[0]) / 1000
      return { ...step, growth, seq, len }
    })
    return (t) => {
      const phase = phases.find((s) => t < s.end) || phases.at(-1)
      const { unit, previous, start, end, seq, growth, len } = phase
      const r = Math.max(0, Math.min(1, (t - start) / (end - start)))
      const from = previous?.scale || unit.scale
      center.obj.setUniformScale(from + (unit.scale - from) * ease(r))
      if (t < start) idle(center, previous, t)
      else if (t >= end) idle(center, unit, t - end)
      else pose(center, growth ? t - start : r * len, seq, growth)
      // The engine drives construction attachments (roots, summoning
      // circle, Naga water) from build progress, not elapsed wall time.
      for (const link of center.obj.attachments || []) {
        if (!/birth/i.test(link.attachment.name)) continue
        const child = link.internalInstance
        const interval = child.model.sequences[0]?.interval
        if (!interval) continue
        const update = link.update.bind(link)
        if (!link.followBuild) {
          link.followBuild = true
          link.update = () => {
            update()
            if (!child.hidden())
              child.frame = interval[0] + link.progress * (interval[1] - interval[0]) - tools.step()
          }
        }
        link.progress = r
      }
      for (const fx of branches) {
        if (!fx) continue
        const form = t < start ? previous : unit
        if (!form?.building.from.length || (growth && r === 0)) pose(fx, -1)
        else if (growth && t >= start && t < end) {
          const open = unitSequence(fx.model, unit, 'birth')
          const dur = (open.interval[1] - open.interval[0]) / 1000
          if (t - start < dur) pose(fx, t - start, open, false)
          else idle(fx, unit, t - start - dur)
        } else idle(fx, form, t)
      }
    }
  }
  if (p.mode === 'produce') {
    const out = await make(target, 70, -45)
    const walk = unitSequence(out.model, target, 'walk')
    return (t) => {
      if (t >= start && t < end) work(center, source, t - start)
      else idle(center, source, t)
      const age = t - end
      if (age < 0) return pose(out, -1)
      const rate = Math.min(1, age / 1.15)
      const height = target.stats.moveheight || 0
      out.obj.setLocation([60 + 155 * rate, -72 - 48 * rate, height * (0.65 + 0.35 * rate)])
      out.obj.setRotation([0, 0, Math.sin(-0.15), Math.cos(-0.15)])
      if (rate < 1 && walk) pose(out, age, walk)
      else idle(out, target, age)
    }
  }
  const addOn = async (item, unit, id) => {
    const effect = await artOn(item, db.skill.get(id).levels[0].effects[0])
    const suffix = id === 'Aspi' ? unit.building.size : unit.id === 'owtw' ? 'alternate' : ''
    const get = (type) =>
      effect.model.sequences.find((s) => suffix && s.name.toLowerCase().startsWith(type + ' ' + suffix)) ||
      effect.model.sequences.find((s) => s.name.toLowerCase().startsWith(type))
    const birth = get('birth'),
      stand = get('stand')
    const duration = birth ? (birth.interval[1] - birth.interval[0]) / 1000 : 0
    return (age) => {
      if (age < duration) pose(effect, age, birth, false)
      else pose(effect, age - duration, stand)
    }
  }
  if (tech) {
    const item = pair ? await make(subject, 185, -70) : center
    const morph = after && unitSequence(item.model, subject, 'morph')
    const length = morph ? (morph.interval[1] - morph.interval[0]) / 1000 : 0
    const visual = tech.id === 'Rosp' ? 'Aspi' : tech.id === 'Rorb' ? 'Arbr' : null
    const attachmentFx = visual && subject ? await addOn(item, subject, visual) : null
    return (t) => {
      if (t >= start && t < end) work(center, source, t - start)
      else idle(center, source, t)
      if (pair) {
        if (t < end) idle(item, subject, t)
        else if (t < end + length) pose(item, t - end, morph, false)
        else idle(item, after || subject, t - end - length)
      }
      if (attachmentFx) attachmentFx(t - end)
    }
  }
  return buildBuildingAbility(spec, { ...tools, center, make, idle, work, artOn, once, tree, addOn })
}

async function buildBuildingAbility(spec, tools) {
  const { actor, pose, fetchModel, center, make, idle, work, artOn, once, tree, addOn, db, load } = tools
  const { source, skill, level } = spec
  const { id } = skill
  const { start, end } = spec.process
  const active = (t) => t >= start && t < end
  const stay = (t) => idle(center, source, t)
  const action = (t) => (active(t) ? work(center, source, t - start) : stay(t))
  const unit = (id) => db.unit.get(id)
  if (['Aspi', 'Arbr', 'Aosp', 'Aorb'].includes(id)) {
    const effect = await addOn(center, source, { Aosp: 'Aspi', Aorb: 'Arbr' }[id] || id)
    return (t) => {
      stay(t)
      effect(t - start)
    }
  }
  if (id === 'Atol') {
    const effects = await tree(center)
    const u = source.building.upgrades.length ? unit(source.building.upgrades[0]) : source
    return (t) => {
      action(t)
      for (const fx of effects) {
        const seq = unitSequence(fx.model, u, 'birth')
        const len = (seq.interval[1] - seq.interval[0]) / 1000
        if (t < start + len) pose(fx, t - start, seq, false)
        else idle(fx, u, t - start - len)
      }
    }
  }
  if (skill.code === 'Aroo') {
    const free = { ...source, abilities: [], animProps: [] }
    const change = center.model.sequences.filter((s) => /^morph/i.test(s.name))
    const uproot = change.find((s) => /alternate/i.test(s.name)),
      root = change.find((s) => !/alternate/i.test(s.name))
    const len = (seq) => (seq ? (seq.interval[1] - seq.interval[0]) / 1000 : 0)
    return (t) => {
      if (t < start) stay(t)
      else if (t < start + len(uproot)) pose(center, t - start, uproot, false)
      else if (t < end) idle(center, free, t)
      else if (t < end + len(root)) pose(center, t - end, root, false)
      else stay(t)
    }
  }
  if (id === 'Aeat') {
    const wood = actor(await fetchModel('doodads/terrain/lordaerontree/lordaerontree0.mdx'), 170, 0, 0)
    const skin = await load('replaceabletextures/lordaerontree/lordaeronsummertree.dds')
    if (skin) wood.obj.setTexture(0, skin)
    const fx = await artOn(center, { ...level.effects[0], attach: 'sprite,eattree' })
    const seq = center.model.sequences.find((s) => /eat\s*tree/i.test(s.name))
    return (t) => {
      const age = t - start
      if (age >= 0 && age < 3 && seq) pose(center, age, seq, false)
      else stay(t)
      pose(wood, age < level.data.dataa ? t : -1, [/^stand/i])
      pose(fx, age > 3 ? -1 : age - level.data.dataa, [/^stand/i])
    }
  }
  if (
    [
      'Amic',
      'Abtl',
      'Sbtl',
      'Astd',
      'Slo2',
      'Adri',
      'Aenc',
      'Asac',
      'Argl',
      'Arlm',
      'Awrp',
      'Aegm',
      'Abun',
      'Agld',
    ].includes(id)
  ) {
    const exits = id === 'Astd' || id === 'Adri'
    const worker = unit(
      id === 'Asac'
        ? 'uaco'
        : id === 'Amic'
          ? 'hpea'
          : source.race === 'nightelf'
            ? 'ewsp'
            : source.race === 'orc'
              ? 'opeo'
              : level.summons[0] || 'hpea'
    )
    const convert = id === 'Amic' ? unit('hmil') : id === 'Asac' ? unit('ushd') : null
    const n = ['Abtl', 'Sbtl', 'Astd', 'Amic'].includes(id) ? 4 : 1
    const people = await Promise.all(Array.from({ length: n }, () => make(worker)))
    const results = await Promise.all(people.map(() => convert && make(convert)))
    return (t) => {
      action(t)
      people.forEach((person, i) => {
        const age = t - start - 0.24 * i
        const y = (i - (n - 1) / 2) * 58
        const back = exits || age >= 2.4
        const travel = ease((age - (exits ? 0 : back ? 2.4 : 0)) / 1.55)
        const x = back ? 98 + 168 * travel : 266 - 168 * travel
        const to = convert && back
        const item = to ? results[i] : person
        if (convert) pose(to ? person : results[i], -1)
        const hide = exits
          ? age < 0
          : age >= 1.55 && (!back || (!convert && !['Argl', 'Arlm', 'Awrp', 'Agld'].includes(id)))
        item.obj.setLocation([x, y, (to ? convert : worker).stats.moveheight])
        item.obj.setRotation(back ? [0, 0, 0, 1] : [0, 0, 1, 0])
        if (hide) pose(item, -1)
        else if (travel > 0 && travel < 1) pose(item, age, [/^walk/i, /^stand/i])
        else idle(item, to ? convert : worker, t)
      })
    }
  }
  if (id === 'Aent') {
    center.obj.setLocation([-166, 0, 0])
    const mine = await make(unit('ngol'), 162)
    const entangled = await make(unit('egol'), 162)
    const fx = await artOn(mine, level.effects[0])
    const birth = unitSequence(entangled.model, unit('egol'), 'birth')
    return (t) => {
      action(t)
      if (t < end) idle(mine, unit('ngol'), t)
      else pose(mine, -1)
      if (t < end)
        pose(entangled, ((t - start) / (end - start)) * lengthOf(entangled.model, /^birth/i), birth, false)
      else idle(entangled, unit('egol'), t)
      pose(fx, t < end ? t - start : -1, [/^birth/i, /stand/i], false)
    }
  }
  if (id === 'Agyd' || id === 'Abgm') {
    const markers = await Promise.all(
      Array.from({ length: 5 }, async (_, i) => {
        const a = (i * 2 * Math.PI) / 5
        const fx = actor(await fetchModel(level.effects[0].file), Math.cos(a) * 185, Math.sin(a) * 185, 0)
        const corpse = id === 'Agyd' ? await make(unit('ugho'), Math.cos(a) * 180, Math.sin(a) * 180) : null
        return { fx, corpse }
      })
    )
    return (t) => {
      stay(t)
      markers.forEach(({ fx, corpse }, i) => {
        const age = t - start - (corpse ? i * 0.68 : 0)
        pose(fx, age, [/^stand/i, /birth/i])
        if (corpse) pose(corpse, age, [/decay flesh/i, /death/i], false)
      })
    }
  }
  if (!level.effects.length) return stay
  const self = ['Adts', 'AHta', 'Andt'].includes(id)
  const friend = id === 'Aawa' ? unit('Hamg') : unit('hfoo')
  const guest = self ? null : await make(friend, 194, -32, true)
  center.obj.setLocation([self ? 0 : -110, 0, 0])
  const list = skill.code === 'Ambt' ? wellArt(source, level) : level.effects
  const art = await Promise.all(
    list.map(async (e) => {
      const anchor = e.role === '施法者' ? center : guest
      const fx = anchor ? await artOn(anchor, e) : actor(await fetchModel(e.file), 180, -105, 0)
      if (fx && e.well) fx.well = true
      return fx
    })
  )
  return (t) => {
    stay(t)
    if (guest) idle(guest, friend, id === 'Aawa' ? t - start : t)
    for (const item of art) {
      if (!item) continue
      if (item.well) {
        item.obj.setLocation([
          0,
          0,
          wellHeight(level, 1 - 0.32 * Math.max(0, Math.min(1, (t - start) / 0.65))),
        ])
        pose(item, t, [/^stand/i])
        continue
      }
      const age = t - start,
        birth = lengthOf(item.model, /^birth/i)
      if (age < birth) pose(item, age, [/^birth/i], false)
      else if (item.model.sequences.some((s) => /^stand/i.test(s.name))) pose(item, age - birth, [/^stand/i])
      else if (!birth) once(item, age, item.model.sequences[0])
      else pose(item, -1)
    }
  }
}

// Use the game's tiled terrain atlas for blight. The radius is compressed
// to fit a single building in the preview.
export async function blightRenderer(scene, load, level) {
  const texture = await load('terrainart/blight/lords_blight.dds')
  if (!texture) return
  const { gl, webgl } = scene.viewer
  const shader = webgl.createShader(
    'attribute vec2 xy;uniform mat4 vp;varying vec2 uv;void main(){uv=xy;gl_Position=vp*vec4(xy*350.,0.,1.);}',
    'precision mediump float;varying vec2 uv;uniform float radius;uniform sampler2D terrain;void main(){vec2 p=fract(uv*2.8);vec4 tile=texture2D(terrain,vec2(.75,.05)+p*.14);float d=length(uv)+.035*sin(uv.x*19.)*cos(uv.y*30.);gl_FragColor=vec4(tile.rgb,1.-smoothstep(radius-.12,radius,d));}'
  )
  const quad = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quad)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  return (t) => {
    const r = ease((t - 0.6) / 2.5)
    const spread = level.data.datab ? r : 1 - r
    shader.use()
    gl.uniformMatrix4fv(shader.uniforms.vp, false, scene.camera.viewProjectionMatrix)
    gl.uniform1f(shader.uniforms.radius, spread * Math.min(1, level.area / 960))
    gl.uniform1i(shader.uniforms.terrain, 0)
    webgl.bindTextureAndWrap(texture, 0, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE)
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.vertexAttribPointer(shader.attribs.xy, 2, gl.FLOAT, false, 0, 0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.disable(gl.CULL_FACE)
    gl.depthMask(false)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.depthMask(true)
  }
}
