import fs from 'node:fs'
import path from 'node:path'
import { out, json, save } from './assets.js'
import { png } from './models.js'
import { base, HD, indexFiles, norm, resolveTexture, resolveModel } from '../shared/catalog.js'
import { demoFor } from '../web/demo.js'

export async function audit() {
  const load = (name) => JSON.parse(fs.readFileSync(path.join(out, name + '.json'), 'utf8'))
  const units = load('units'),
    lightning = load('mechanics').lightning,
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
      unknownSkills: {},
      effects: [],
      lightning: [],
      icons: [],
      textures: {},
      brokenPNG: [],
    }
  const summary = {
    units: units.length,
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
    skillsWithDemo: skills.filter((s) => s.levels.some((l) => demoFor({ unit, modelIndex }, s, l))).length,
  }
  for (const row of units) {
    if (!resolveModel(modelIndex, row.model)) issues.unitModels.push([row.id, row.model])
    for (const id of new Set([...row.abilities, ...row.learn, ...row.auto])) {
      if (!skill.has(id)) (issues.unknownSkills[id] ??= []).push(row.id)
      else if (!skill.get(id).owners.includes(row.id)) throw Error('Missing owner ' + row.id + '/' + id)
    }
  }
  const effects = new Set()
  for (const s of skills) {
    for (const level of s.levels) {
      for (const e of level.effects) effects.add(e.file)
      const ids = s.lightning || level.lightning
      if (!ids) continue
      for (const id of ids.split(',')) {
        if (!resolveTexture(textureIndex, lightning?.[id]?.texture)) issues.lightning.push([s.id, id])
      }
    }
  }
  for (const file of effects) if (!resolveModel(modelIndex, file)) issues.effects.push(file)
  summary.effectReferences = effects.size
  summary.effectModels = models.filter(
    (m) => /^(abilities|objects\/spawnmodels)\//.test(base(m.file)) || effects.has(base(m.file))
  ).length
  for (const row of [...units, ...skills]) {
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
  const missingFields = { units: absent(units), skills: absent(skills) }
  summary.modelsWithUnresolvedTextures = Object.keys(issues.textures).length
  save('coverage.json', json({ summary, missingFields, issues }, true))
  console.log(summary)
}
