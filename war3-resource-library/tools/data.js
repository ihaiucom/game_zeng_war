import fs from 'node:fs'
import path from 'node:path'
import viewer from 'mdx-m3-viewer'
import { read, root, slash, json, save } from './assets.js'

const locale = '_locales/zhcn.w3mod/'
const text = (file) =>
  read(file)
    .toString('utf8')
    .replace(/^\ufeff/, '')
const clean = (value) => (/^[_-]?$/.test(value?.trim() ?? '') ? '' : value.trim())
const number = (value) => Number(value) || 0
const ids = (value) => clean(value).split(',').map(clean).filter(Boolean)
const unique = (a) => [...new Set(a)]

export function slk(name, directory = 'units') {
  const table = new viewer.parsers.slk.File()
  table.load(text(directory + '/' + name + '.slk'))
  const [keys, ...rows] = table.rows
  const result = new Map()
  for (const row of rows) {
    if (!row?.[0]) continue
    const fields = {}
    row.forEach((val, i) => {
      if (keys[i]) fields[keys[i].toLowerCase()] = clean(val)
    })
    result.set(row[0], fields)
  }
  return result
}

// Rawcodes are case sensitive. Field names are not.
function profiles(type) {
  const result = new Map()
  for (const [dir, suffix] of [
    ['units/', 'func.txt'],
    [locale + 'units/', 'strings.txt'],
    ['units/', 'skin.txt'],
  ]) {
    const files = fs.readdirSync(path.join(root, dir)).filter((f) => f.toLowerCase().endsWith(type + suffix))
    for (const file of files) {
      let entry
      for (const line of text(dir + file).split(/\r?\n/)) {
        const section = line.match(/^\s*\[(.+?)\]/)
        if (section) {
          const id = section[1]
          if (!result.has(id)) result.set(id, {})
          entry = result.get(id)
        } else if (entry) {
          const pair = line.match(/^\s*([\w:]+)\s*=(.*)$/)
          if (pair) entry[pair[1].toLowerCase()] = clean(pair[2])
        }
      }
    }
  }
  return result
}

export function splitLevels(value = '') {
  if (!value.startsWith('"')) return [value]
  return [...value.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1].replaceAll('""', '"'))
}

function strings(file) {
  const data = {}
  for (const line of text(file).split(/\r?\n/)) {
    const m = line.match(/^(\w+)\s*=(.*)$/)
    if (m) data[m[1]] = m[2].trim()
  }
  return data
}

export function mechanics() {
  const misc = strings('units/miscgame.txt')
  const constants = {}
  for (const key of [
    'MaxHeroLevel',
    'HeroAbilityLevelSkip',
    'DefenseArmor',
    'StrAttackBonus',
    'StrHitPointBonus',
    'StrRegenBonus',
    'IntManaBonus',
    'IntRegenBonus',
    'AgiDefenseBase',
    'AgiDefenseBonus',
    'AgiAttackSpeedBonus',
  ])
    constants[key] = Number(misc[key])
  constants.damage = Object.fromEntries(
    Object.entries(misc)
      .filter(([k]) => k.startsWith('DamageBonus'))
      .map(([k, v]) => [k.slice(11).toLowerCase(), v.split(',').map(Number)])
  )
  constants.lightning = {}
  for (const [id, row] of slk('lightningdata', 'splats')) {
    constants.lightning[id] = {
      texture: slash(row.dir + '/' + row.file),
      segment: number(row.avgseglen),
      width: number(row.width),
      noise: number(row.noisescale),
      scroll: number(row.texcoordscale),
      color: [row.r, row.g, row.b, row.a].map((v) => number(v) / 255),
    }
  }
  return constants
}

function labels(editor) {
  const names = {}
  for (const row of slk('abilitymetadata').values()) {
    if (row.field !== 'Data' || !row.data) continue
    for (const id of ids(row.usespecific)) {
      const key = 'data' + String.fromCharCode(96 + Number(row.data))
      ;(names[id] ??= {})[key] = editor[row.displayname] || key
    }
  }
  return names
}

function art(value, ext) {
  const name = ids(value)[0]?.replaceAll('"', '')
  return name ? slash(name).replace(/\.(blp|dds|tga|tif|mdl|mdx)$/, '') + '.' + ext : null
}

const roles = {
  casterart: '施法者',
  targetart: '目标',
  missileart: '投射物',
  effectart: '效果',
  specialart: '特殊',
  areaeffectart: '区域',
}
function effects(profile, source) {
  const result = []
  if (!profile) return result
  for (const [key, role] of Object.entries(roles)) {
    const names = ids(profile[key])
    if (!names.length) continue
    const field = key.replace('art', 'attach')
    // A single model may be shared by several numbered attachment points.
    const count = Math.max(names.length, number(profile[field + 'count']))
    for (let i = 0; i < count; i++) {
      const file = art(names[i] || names.at(-1), 'mdx')
      const attach = (i && profile[field + i]) || profile[field]
      if (file) result.push({ role, source, file, attach })
    }
  }
  return result
}

export function convertData() {
  const editor = {
    ...strings(locale + 'ui/worldeditstrings.txt'),
    ...strings(locale + 'ui/worldeditgamestrings.txt'),
  }
  const names = labels(editor)
  const constants = mechanics()
  const unitRows = slk('unitdata'),
    skillRows = slk('abilitydata')
  const unitText = profiles('unit'),
    skillText = profiles('ability')
  for (const table of ['unitbalance', 'unitui', 'unitweapons', 'unitabilities']) {
    for (const [id, row] of slk(table)) if (unitRows.has(id)) Object.assign(unitRows.get(id), row)
  }
  const items = slk('itemdata'),
    itemText = profiles('item')
  const tables = new Map([...unitRows, ...skillRows, ...items, ...slk('upgradedata')])
  function render(s = '') {
    return (editor[s] ?? s)
      .replace(/\|c[\da-f]{8}|\|r/gi, '')
      .replace(/\|n/gi, '\n')
      .replace(/<([^,<>]+),([^,<>]+)(?:,([^>]+))?>/g, (token, id, key, mod) => {
        const v = tables.get(id.trim())?.[key.trim().toLowerCase()]
        if (v === undefined) return token
        return mod === '%' ? String(Math.round(number(v) * 100)) : v || '0'
      })
      .replace(/^"|"$/g, '')
      .trim()
  }
  const units = [],
    skills = [],
    owners = new Map()
  for (const [id, row] of unitRows) {
    const p = unitText.get(id) || {}
    const hero = /^[A-Z]/.test(id)
    const abilities = ids(row.abillist),
      learn = ids(row.heroabillist),
      auto = ids(row.auto)
    for (const skill of unique([...abilities, ...learn, ...auto])) {
      if (!owners.has(skill)) owners.set(skill, [])
      owners.get(skill).push(id)
    }
    const stats = {}
    for (const key of [
      'hp',
      'manan',
      'def',
      'regenhp',
      'regenmana',
      'spd',
      'sight',
      'nsight',
      'str',
      'agi',
      'int',
      'strplus',
      'agiplus',
      'intplus',
      'goldcost',
      'lumbercost',
      'fused',
      'fmade',
      'bldtm',
      'castpt',
      'castbsw',
      'moveheight',
    ])
      stats[key] = number(row[key])
    const attacks = []
    for (const i of [1, 2])
      if (number(row.weapson) & i) {
        const dice = number(row['dice' + i]),
          sides = number(row['sides' + i]),
          base = number(row['dmgplus' + i])
        attacks.push({
          min: base + dice,
          max: base + dice * sides,
          type: row['atktype' + i],
          range: number(row['rangen' + i]),
          cooldown: number(row['cool' + i]),
          targets: row['targs' + i],
        })
      }
    units.push({
      id,
      name: render(p.name) || row.name || row['comment(s)'] || id,
      alias: row['comment(s)'],
      race: row.race,
      type: hero ? '英雄' : row.isbldg === '1' ? '建筑' : row.special === '1' ? '特殊' : '单位',
      campaign: row.campaign === '1',
      icon: art(p.art, 'dds'),
      model: art(p.file, 'mdx'),
      hdModel: art(p['file:hd'], 'mdx'),
      description: render(p.ubertip || p.tip),
      level: number(row.level),
      hotkey: p.hotkey,
      primary: row.primary?.toLowerCase(),
      armor: row.deftype,
      stats,
      attacks,
      abilities,
      learn,
      auto,
      train: ids(p.trains),
      build: ids(p.builds),
      requires: ids(p.requires),
    })
  }
  const itemLinks = new Map()
  for (const [id, row] of items) {
    const p = itemText.get(id)
    if (!p) continue
    for (const skill of ids(row.abillist)) {
      if (!itemLinks.has(skill)) itemLinks.set(skill, [])
      itemLinks.get(skill).push({
        id,
        name: render(p.name),
        icon: art(p.art, 'dds'),
        description: render(p.ubertip || p.description),
      })
    }
  }
  for (const [id, row] of skillRows) {
    const p = skillText.get(id) || {}
    const levels = [],
      descriptions = splitLevels(p.ubertip)
    const fields = names[id] || names[row.code] || {}
    const direct = effects(p, id)
    const linkedItems = itemLinks.get(id)
    const buffs = {}
    for (let n = 1; n <= Math.max(1, number(row.levels)); n++) {
      const level = {
        description: render(descriptions[n - 1] || descriptions[0] || p.researchubertip || p.tip),
      }
      for (const key of ['cast', 'dur', 'herodur', 'cool', 'cost', 'area', 'rng'])
        level[key] = number(row[key + n])
      level.targets = row['targs' + n]
      level.summons = ids(row['unitid' + n])
      level.data = {}
      for (const letter of 'abcdefghij') {
        const key = 'data' + letter,
          val = row[key + n]
        if (val) level.data[key] = Number.isFinite(+val) ? +val : val
      }
      const status = unique([...ids(row['buffid' + n]), ...ids(row['efctid' + n])])
      for (const code of status) {
        const info = skillText.get(code) || {}
        // Mana Flare defines the beam on its active buff, not the ability.
        if (info.lightningeffect) level.lightning ??= info.lightningeffect
        buffs[code] = {
          name: render(info.bufftip || info.name),
          description: render(info.buffubertip),
          icon: art(info.buffart, 'dds'),
        }
      }
      level.status = status
      level.effects = [...direct, ...status.flatMap((code) => effects(skillText.get(code), code))]
      if (row.hero === '1')
        level.required =
          number(row.reqlevel) + (n - 1) * (number(row.levelskip) || constants.HeroAbilityLevelSkip)
      levels.push(level)
    }
    skills.push({
      id,
      name: render(p.name?.split(',')[0] || p.editorname || p.tip?.split(',')[0]) || row.comments || id,
      alias: row.comments,
      code: row.code,
      race: row.race,
      type: row.item === '1' ? '物品' : row.hero === '1' ? '英雄' : '普通',
      icon: art(p.art || p.researchart || p.unart, 'dds'),
      hotkey: p.hotkey || p.researchhotkey,
      description: render(p.researchubertip) || levels[0].description,
      levels,
      fields,
      buffs,
      items: linkedItems,
      owners: owners.get(id) || [],
      order: p.order,
      missileSpeed: number(p.missilespeed),
      missileArc: number(p.missilearc),
      anim: ids(p.animnames),
      lightning: p.lightningeffect,
    })
  }
  save('units.json', json(units))
  save('skills.json', json(skills))
  save('mechanics.json', json(constants, true))
  console.log('units', units.length, 'abilities', skills.length)
}
