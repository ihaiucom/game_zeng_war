import { applyMaterial } from './materials.js'

// Some "missiles" are the art for a split, and some summoned units are
// alternate forms. Classify these before inferring behavior from art slots.
export function actionPlan(db, skill, level, source, release) {
  const code = skill.code
  const { dataa, datab, datad } = level.data
  const units = (ids) =>
    String(ids)
      .split(',')
      .map((id) => db.unit.get(id))
      .filter((u) => u?.model)
  const footman = db.unit.get('hfoo')
  const end = release + 3.6
  if (code === 'AOmi' || code === 'AIil' || code === 'ANef') {
    const split = code === 'ANef'
    const original = code === 'AIil' ? footman : source
    const copies = split ? units(dataa) : Array(code === 'AIil' ? 1 : Number(dataa)).fill(original)
    if (!original || !copies.length) return
    return {
      kind: 'split',
      original,
      copies,
      split,
      delay: split ? 0.65 : datad || 0.5,
      end,
      duration: end + 1.25,
      note:
        (split ? copies.map((u) => u.name).join('、') : '本体 + ' + copies.length + ' 个幻象') +
        ' · 缩短持续时间',
    }
  }
  if (code === 'AOhx' || code === 'Aply') {
    const forms = units(datab)
    if (forms.length && footman)
      return {
        kind: 'hex',
        forms,
        target: footman,
        end,
        duration: end + 1.35,
        note: '变成' + (forms.length === 1 ? forms[0].name : '小动物') + '后复原 · 缩短持续时间',
      }
  }
  if (code === 'Adev' || code === 'ACdv') {
    return { kind: 'devour', target: footman, duration: release + 3.6, note: '吞入后目标消失' }
  }
  if (code === 'AOre') {
    return {
      kind: 'rebirth',
      delay: dataa,
      duration: release + dataa + 2.5,
      note: '倒下 ' + dataa + ' 秒后在原地重生',
    }
  }
  const normal = db.unit.get(dataa)
  const alternate = db.unit.get(level.summons[0])
  const avatar = code === 'AHav'
  if (avatar || (normal?.model && normal.model === alternate?.model)) {
    return {
      kind: 'morph',
      normal: avatar ? source : normal,
      alternate: avatar ? source : alternate,
      avatar,
      duration: release + Math.max(1.6, avatar ? 0 : level.dur) + 2.5,
      note: avatar ? '天神下凡 · 体型为演示值' : normal.name + ' → ' + alternate.name,
    }
  }
}

export function growthFactor(skill, level) {
  if (['Ablo', 'Afzy'].includes(skill.code)) return 1 + Number(level.data.datac || 0)
  // Berserk's DataC is damage taken, not model scaling.
  if (skill.code === 'Absk') return 1.15
  return 1
}

export function ease(t) {
  const x = Math.max(0, Math.min(1, t))
  return x * x * (3 - 2 * x)
}

export function lengthOf(model, pattern) {
  const seq = model?.sequences.find((s) => pattern.test(s.name))
  return seq ? (seq.interval[1] - seq.interval[0]) / 1000 : 0
}

export async function buildAction(spec, { actor, pose, fetchModel, stand, cast }) {
  const { action: a, source, release, level, skill } = spec
  const unit = async (u, x = 0, enemy = false) =>
    actor(await fetchModel(u.model), x, 0, u.stats.moveheight || 0, enemy)
  const once = async (art, x = 0, z = 0) => {
    const model = art && (await fetchModel(art.file))
    if (!model) return () => {}
    const fx = actor(model, x, 0, z)
    const length = lengthOf(model, /^birth/i) || lengthOf(model, /^stand/i) || 1
    return (age, location) => {
      if (location) fx.obj.setLocation(location)
      pose(fx, age >= length ? -1 : age, [/^birth/i, /^stand/i], false)
    }
  }
  const special = level.effects.find((e) => e.role === '特殊' && e.source === skill.id)
  const expiry = level.effects.find((e) => e.source !== skill.id)
  if (a.kind === 'rebirth') {
    const hero = await unit(source)
    const fx = actor(await fetchModel(level.effects[0].file), 0, 0, 0)
    const birth = lengthOf(fx.model, /^birth/i)
    return (t) => {
      const age = t - release
      const after = age - a.delay
      if (age < 0) pose(hero, t, stand)
      else if (after < 0) pose(hero, age, [/^death/i], false)
      else pose(hero, after, stand)
      if (age < birth) pose(fx, age, [/^birth/i], false)
      else if (after < 0) pose(fx, age - birth, stand)
      else pose(fx, after, [/^death/i], false)
    }
  }
  if (a.kind === 'split') {
    const original = await unit(a.original)
    const copies = await Promise.all(
      a.copies.map(async (u, i) => {
        const copy = await unit(u)
        if (!a.split) applyMaterial(copy, 'illusion', 1)
        const vanish = await once(expiry)
        const streak = await once(
          a.split
            ? level.effects.filter((e) => e.role === '投射物')[i]
            : level.effects.find((e) => e.role === '投射物')
        )
        return { copy, vanish, streak }
      })
    )
    const appear = await once(special || level.effects.find((e) => e.role === '目标'))
    const count = copies.length + Number(!a.split)
    const place = (i, r) => {
      const angle = (i * Math.PI * 2) / count + (count === 4 ? Math.PI / 4 : 0)
      return [Math.cos(angle) * 158 * r, Math.sin(angle) * 131 * r, 0]
    }
    return (t) => {
      const age = t - release
      const r = ease(age / a.delay)
      const finished = t >= a.end
      appear(age)
      original.obj.setLocation(place(copies.length, a.split || finished ? 0 : r))
      pose(
        original,
        a.split && age >= 0 && !finished ? -1 : t,
        t < release ? [/stand ready/i, ...stand] : stand
      )
      copies.forEach(({ copy, vanish, streak }, i) => {
        const pos = place(i, r)
        copy.obj.setLocation(pos)
        pose(copy, finished ? -1 : age - (a.split ? a.delay : 0), stand)
        streak(age < a.delay ? age : -1, [pos[0], pos[1], a.split ? 65 + 110 * 4 * r * (1 - r) : 0])
        vanish(t - a.end, pos)
      })
    }
  }
  if (a.kind === 'morph') {
    const hero = await unit(a.normal)
    const fx = await once(level.effects[0])
    const morph = [/^morph(?!.*alternate)/i, /spell morph/i]
    const duration = morph.map((re) => lengthOf(hero.model, re)).find(Boolean) || 0.35
    const alternate = [/^stand alternate$/i, /stand.*alternate|alternate.*stand/i, ...stand]
    const spirit = ['Acpf', 'Aetf'].includes(skill.code)
    return (t) => {
      const age = t - release
      const r = ease(age / duration)
      const z = a.normal.stats.moveheight * (1 - r) + a.alternate.stats.moveheight * r
      hero.obj.setLocation([0, 0, z])
      if (a.avatar) hero.obj.setUniformScale(1 + 0.3 * r)
      if (spirit) applyMaterial(hero, 'ethereal', skill.code === 'Acpf' ? 1 - r : r)
      fx(age)
      if (age < 0) pose(hero, t, stand)
      else if (age < duration) pose(hero, age, [...morph, ...stand], false)
      else pose(hero, age - duration, alternate)
    }
  }
  const devour = a.kind === 'devour'
  const x = devour ? 108 : 155
  const caster = await unit(source, devour ? -90 : -155)
  const target = await unit(a.target, x, true)
  const start = await once(special, x)
  if (devour) {
    const bite = [/spell devour/i, /spell slam/i, ...cast]
    const duration = lengthOf(caster.model, /spell (devour|slam)/i) || 1
    return (t) => {
      const age = t - release
      const r = ease((age + 0.16) / 0.34)
      pose(caster, t < duration ? t : t - duration, t < duration ? bite : stand, t >= duration)
      target.obj.setLocation([x - 98 * r, 0, (source.stats.moveheight + 66) * r])
      target.obj.setUniformScale(1 - 0.95 * r)
      pose(target, r === 1 ? -1 : t, stand)
      start(age, [x - 98, 0, source.stats.moveheight + 46])
    }
  }
  const end = await once(expiry, x)
  const animal = await unit(a.forms[0], x, true)
  return (t) => {
    const changed = t >= release && t < a.end
    const casting = t < release + 0.65
    pose(caster, casting ? t : t - release - 0.65, casting ? cast : stand, !casting)
    pose(target, changed ? -1 : t, stand)
    pose(animal, changed ? t - release : -1, stand)
    start(t - release)
    end(t - a.end)
  }
}
