import fs from 'node:fs'
import path from 'node:path'
import { out, json, save, parseModel } from './assets.js'
import { png } from './models.js'
import { base, HD, indexFiles, norm, resolveTexture, resolveModel } from '../shared/catalog.js'
import { demoFor, statusDemo } from '../web/demo.js'
import { buffArt, glowModels } from '../web/buffs.js'
import { buildingSounds } from '../web/production.js'
import { weaponTargets } from '../web/weapons.js'

export async function audit() {
  const load = (name) => JSON.parse(fs.readFileSync(path.join(out, name + '.json'), 'utf8'))
  const units = load('units'),
    mechanics = load('mechanics'),
    { lightning, sounds } = mechanics,
    buffs = load('buffs'),
    items = load('items'),
    destructibles = load('destructibles'),
    doodads = load('doodads'),
    skills = load('skills'),
    models = load('models'),
    textures = load('textures'),
    maps = load('maps')
  const unit = new Map(units.map((x) => [x.id, x])),
    skill = new Map(skills.map((x) => [x.id, x]))
  const modelIndex = indexFiles(models),
    textureIndex = indexFiles(textures)
  const icons = new Set(),
    issues = {
      unitModels: [],
      objectModels: [],
      missingBuffs: [],
      missingItemAbilities: [],
      weaponModels: [],
      noAttackAnimation: [],
      unknownSkills: {},
      effects: [],
      lightning: [],
      missingSounds: [],
      unmappedSoundEvents: [],
      unmappedUnitEvents: {},
      unmappedWeaponEvents: {},
      icons: [],
      textures: {},
      brokenPNG: [],
    }
  const weapons = units.flatMap((u) => u.weaponSlots)
  const active = weapons.filter((slot) => slot.enabled)
  const demos = skills.flatMap((s) =>
    s.levels.map((l) => demoFor({ unit, skill, modelIndex }, s, l)).filter(Boolean)
  )
  const materials = {}
  const buildings = units.filter((r) => r.building)
  const db = { unit, skill, mechanics, modelIndex }
  const allBuffs = new Set(buffs.map((b) => b.id))
  for (const row of [...items, ...destructibles, ...doodads]) {
    for (const v of row.variants || [row]) {
      const model = resolveModel(modelIndex, v.model) || resolveModel(modelIndex, v.hdModel, true)
      if (!model || model.error) issues.objectModels.push([row.id, v.model || v.hdModel])
    }
    for (const id of row.abilities || []) if (!skill.has(id)) issues.missingItemAbilities.push([row.id, id])
    for (const key of [row.ambient, row.deathSound])
      if (key && !sounds.clips[key]) issues.missingSounds.push([row.id, key])
  }
  for (const { skill, action, material } of demos) {
    const kind =
      material?.kind ||
      (action?.kind === 'split' && !action.split
        ? 'illusion'
        : ['Aetf', 'Acpf'].includes(skill.code)
          ? 'ethereal'
          : skill.code === 'Astn'
            ? 'stone'
            : null)
    if (kind) (materials[kind] ??= new Set()).add(skill.id)
  }
  const summary = {
    units: units.length,
    buildings: buildings.length,
    construction: buildings.filter((u) => u.building.birth).length,
    buildingUpgrades: buildings.flatMap((u) => u.building.upgrades).length,
    buildingSelectionSounds: buildings.filter((u) => buildingSounds(sounds, u).selection).length,
    training: buildings.flatMap((u) => u.train).length,
    hiredUnits: buildings.flatMap((u) => u.building.sells).length,
    research: Object.values(mechanics.tech).filter((t) => t.producers.length).length,
    buffs: buffs.length,
    aura: buffs.filter((b) => b.type === '光环').length,
    glow: glowModels(models).length,
    buffDemos: buffs.filter((b) => statusDemo(db, b, buffArt(db, b))).length,
    items: items.length,
    destructibles: destructibles.length,
    doodads: doodads.length,
    variants: [...destructibles, ...doodads].flatMap((r) => r.variants).length,
    unitsWithAttacks: units.filter((u) => u.attacks.length).length,
    unitsWithTwoAttacks: units.filter((u) => u.attacks.length === 2).length,
    activeWeaponSlots: active.length,
    reserveWeaponSlots: weapons.length - active.length,
    weaponTargets: weapons.reduce((n, s) => n + weaponTargets(s).length, 0),
    skills: skills.length,
    levels: skills.reduce((n, s) => n + s.levels.length, 0),
    models: models.length,
    failedModels: models.filter((r) => r.error).length,
    clips: models.reduce((n, m) => n + (m.clips || 0), 0),
    textures: textures.length,
    maps: maps.length,
    failedMaps: load('map-errors').length,
    skillsWithEffects: skills.filter((s) => s.levels.some((l) => l.effects.length)).length,
    skillsWithLightning: skills.filter((s) => s.lightning || s.levels.some((l) => l.lightning)).length,
    skillsWithDemo: new Set(demos.map((d) => d.skill.id)).size,
    levelsWithDemo: demos.length,
    skillsWithMaterial: Object.values(materials).reduce((n, ids) => n + ids.size, 0),
    unitsWithSelectionVoice: units.filter((u) => u.voice && sounds?.clips[u.voice + 'what']).length,
    skillsWithSoundLabels: skills.filter((s) => s.levels.some((l) => l.sounds?.length)).length,
  }
  for (const row of units) {
    const model = resolveModel(modelIndex, row.model)
    if (!model) issues.unitModels.push([row.id, row.model])
    else if (
      row.attacks.length &&
      !load('models/' + model.file).sequences.some((s) => /attack/i.test(s.name))
    )
      issues.noAttackAnimation.push(row.id)
    for (const a of row.attacks) {
      if (a.kind !== 'normal' && !resolveModel(modelIndex, a.model))
        issues.weaponModels.push([row.id, a.index, a.model])
    }
    for (const id of new Set([...row.abilities, ...row.learn, ...row.auto])) {
      if (!skill.has(id)) (issues.unknownSkills[id] ??= []).push(row.id)
      else if (!skill.get(id).owners.includes(row.id)) throw Error('Missing owner ' + row.id + '/' + id)
    }
  }
  const effects = new Set()
  for (const b of [...buffs, ...glowModels(models)]) for (const e of b.effects) effects.add(e.file)
  for (const s of skills) {
    for (const level of s.levels) {
      for (const id of level.status) if (!allBuffs.has(id)) issues.missingBuffs.push([s.id, id])
      for (const { key } of level.sounds || [])
        if (!sounds?.clips[key]) issues.missingSounds.push([s.id, key])
      for (const e of level.effects) effects.add(e.file)
      const ids = s.lightning || level.lightning
      if (!ids) continue
      for (const id of ids.split(',')) {
        if (!resolveTexture(textureIndex, lightning?.[id]?.texture)) issues.lightning.push([s.id, id])
      }
    }
  }
  const audible = new Set()
  const inspectSoundEvents = (file, missing) => {
    const { eventObjects } = parseModel(fs.readFileSync(path.join(out, 'models', file)))
    for (const event of eventObjects) {
      if (!event.name.startsWith('SND') || !event.tracks.length) continue
      const code = event.name.slice(4).trim().toUpperCase()
      if (!sounds?.events[code]) missing(code)
      else audible.add(file)
    }
  }
  for (const [rows, missing] of [
    [units, issues.unmappedUnitEvents],
    [weapons.filter((w) => w.kind !== 'normal'), issues.unmappedWeaponEvents],
  ]) {
    const files = new Set(rows.map((row) => resolveModel(modelIndex, row.model)?.file).filter(Boolean))
    for (const file of files) inspectSoundEvents(file, (code) => (missing[code] ??= []).push(file))
  }
  for (const file of effects) {
    const model = resolveModel(modelIndex, file)
    if (!model || model.error) {
      issues.effects.push(file)
      continue
    }
    inspectSoundEvents(model.file, (code) => issues.unmappedSoundEvents.push([file, code]))
    if (audible.has(model.file)) audible.add(file)
  }
  summary.skillsWithSoundReferences = skills.filter((s) =>
    s.levels.some((l) => l.sounds?.length || l.effects.some((e) => audible.has(e.file)))
  ).length
  summary.effectReferences = effects.size
  summary.effectModels = models.filter(
    (m) => /^(abilities|objects\/spawnmodels)\//.test(base(m.file)) || effects.has(base(m.file))
  ).length
  for (const row of [...units, ...skills, ...buffs, ...items, ...destructibles, ...doodads]) {
    for (const ref of [
      row.icon,
      ...(row.items || []).map((i) => i.icon),
      ...Object.values(row.buffs || {}).map((b) => b.icon),
    ]) {
      if (!ref) continue
      const found = resolveTexture(textureIndex, ref, true)
      if (!found) issues.icons.push([row.id, ref])
      else icons.add(found.file)
    }
  }
  for (const file of icons) {
    try {
      await png(file)
    } catch (e) {
      issues.brokenPNG.push([file, e.message])
    }
  }
  summary.generatedIcons = icons.size - issues.brokenPNG.length
  for (const model of models) {
    if (model.error) continue
    const meta = load('models/' + model.file)
    const missing = meta.textures.filter(
      (ref) =>
        !ref.startsWith('#') &&
        !resolveTexture(textureIndex, ref, norm(model.file).startsWith(HD), model.file)
    )
    if (missing.length) issues.textures[model.file] = missing
  }
  const absent = (rows) => ({
    noIcon: rows.filter((x) => !x.icon).map((x) => x.id),
    noDescription: rows.filter((x) => !x.description).map((x) => x.id),
  })
  const missingFields = {
    units: absent(units),
    skills: absent(skills),
    buffs: absent(buffs),
    items: absent(items),
  }
  summary.modelsWithUnresolvedTextures = Object.keys(issues.textures).length
  const materialSkills = Object.fromEntries(Object.entries(materials).map(([k, ids]) => [k, [...ids]]))
  save('coverage.json', json({ summary, materialSkills, missingFields, issues }, true))
  console.log(summary)
}
