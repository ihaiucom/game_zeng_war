import fs from 'node:fs'
import path from 'node:path'
import viewer from 'mdx-m3-viewer'
import { read, root, slash, json, save, parseModel } from './assets.js'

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
export function profiles(type) {
  if (type === 'doodad')
    return readProfiles(['doodads/doodadskins.txt', locale + 'doodads/doodadskinstrings.txt'])
  const paths = []
  for (const [dir, suffix] of [
    ['units/', 'func.txt'],
    [locale + 'units/', 'strings.txt'],
    ['units/', 'skin.txt'],
  ]) {
    for (const f of fs.readdirSync(path.join(root, dir)))
      if (f.toLowerCase().endsWith(type + suffix)) paths.push(dir + f)
  }
  return readProfiles(paths)
}
function readProfiles(paths) {
  const result = new Map()
  for (const file of paths) {
    let entry
    for (const line of text(file).split(/\r?\n/)) {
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

// Sound tables contain both skill labels and four-character MDX event IDs.
// Keep only existing local effect files. A few SLK paths lost a separator.
function soundBank() {
  const clips = {},
    events = {}
  const dialogue = new Map()
  for (const race of ['human', 'orc', 'undead', 'nightelf', 'naga', 'demon', 'creeps']) {
    for (const [key, row] of slk('dialogue' + race + 'base', 'ui/soundinfo'))
      dialogue.set(key.toLowerCase(), row.filepath)
  }
  const placeholders = {
    'buildings/orc/pigfarm/_': 'buildings/other/pigfarm/pigfarmwhat1.flac',
    'buildings/other/draeneihut0/_': 'buildings/other/draneihut0/draeneihutwhat1.flac',
    'abilities/spells/other/creepsleep/_': 'abilities/spells/other/creepsleep/creepsleepwhat1.flac',
    'buildings/nightelf/ancientofthemoon/_': 'buildings/nightelf/ancientofwar/ancientofthemoonattack1.flac',
    'units/creeps/heroflamelord/firelordmissiledeath1.flac':
      'abilities/weapons/lordofflamemissile/firelordmissiledeath1.flac',
    'abilities/weapons/lordofflamemissile/_':
      'abilities/weapons/lordofflamemissile/firelordmissiledeath1.flac',
  }
  const find = (name) => {
    const key = slash(name)
    const file = slash(dialogue.get(key) || placeholders[key] || key)
    if (
      !/^(abilities|units|buildings|doodads|objects|sound|ui|sharedmodels)\/[\w /.'()-]+\.(flac|wav|mp3)$/.test(
        file
      ) ||
      file.includes('..') ||
      file.includes('/music/')
    )
      return
    for (const candidate of [
      file,
      file.replace(/(blizzard|gate)\1/, '$1/$1'),
      file.replace(/aiamtomes/, 'aiam/tomes'),
      file.replace(/blizzardtarget\.flac$/, 'blizzardtarget1.flac'),
      file.replace(/nagabuildingloop\.flac$/, 'nagabuildingloop1.flac'),
      file.replace(/(restore|unsummon)cityscape/, '$1/cityscape'),
      file.replace('units/nightelf/ancientprotector/', 'buildings/nightelf/ancientprotector/'),
      file.replace('/ancientoftheearth/', '/ancientoflore/').replace('/ancientofthewild/', '/ancientofwind/'),
    ]) {
      for (const prefix of [locale, '']) {
        if (fs.existsSync(path.join(root, prefix + candidate))) return prefix + candidate
      }
    }
  }
  for (const table of [
    'unitacksounds',
    'uisounds',
    'ambiencesounds',
    'unitcombatsounds',
    'abilitysounds',
    'animsounds',
  ]) {
    for (const [name, row] of slk(table, 'ui/soundinfo')) {
      if (
        table === 'ambiencesounds' &&
        !/^(CreepSleepSnoreLoop|VolcanoLoop|NightElfGrowingLoop|\w*ConstructionLoop|CrystalLampLoop|CrystalShieldLoop)$/i.test(
          name
        ) &&
        !/DoodadEffects/i.test(row.filenames)
      )
        continue
      if (
        table === 'uisounds' &&
        !/^(JobDoneSound|UpgradeComplete|ResearchComplete|PlaceBuilding|ConstructingBuilding)/i.test(name)
      )
        continue
      const files = unique(ids(row.filenames).map(find).filter(Boolean))
      if (!files.length) continue
      const key = name.toLowerCase()
      clips[key] = {
        name,
        files,
        volume: row.volume ? number(row.volume) / 127 : 1,
        pitch: number(row.pitch) || 1,
      }
      if (row.animationeventcode) events[row.animationeventcode.toUpperCase()] = key
    }
  }
  // Older SD models still use these event names for the same clips.
  for (const [code, alias] of Object.entries({ DBSP01: 'DBSP', AHTI: 'SHTM', AHTT: 'SHTA' }))
    if (events[alias]) events[code] ??= events[alias]
  return { clips, events }
}

export function mechanics() {
  const misc = strings('units/miscgame.txt')
  const constants = {
    previewVersion: 6,
    sounds: soundBank(),
    relativeUpgradeCost: !!number(misc.RelativeUpgradeCost),
    pawnItemRate: number(misc.PawnItemRate),
    revival: Object.fromEntries(
      Object.entries(misc)
        .filter(([key]) => /^(Hero(Max)?Revive|Revive)/.test(key))
        .map(([key, value]) => [key, parseFloat(value)])
    ),
  }
  for (const key of [
    'MaxHeroLevel',
    'HeroAbilityLevelSkip',
    'CallForHelp',
    'CreepCallForHelp',
    'GuardDistance',
    'MaxGuardDistance',
    'GuardReturnTime',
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

// Supplemental Chinese labels only for editor keys missing in zhCN.
// Keep the original English comment available as a search alias.
const objectLabels = {
  BRrc: '岩柱群（电影）',
  YOmb: '阿隆索斯礼拜堂',
  YOms: '钟楼',
  YOm1: '小型市集摊位',
  YOm2: '市集饰品',
  YOm3: '市集饰品（变体）',
  YOm4: '市集果蔬',
  YOm5: '市集果蔬（变体）',
  YOm6: '市集布料',
  YOm7: '市集布料（变体）',
  YOgr: '墓碑',
  YOss: '泰瑞纳斯国王雕像',
  YPtp: '树池',
  YSa2: '拱门入口',
  YSa3: '斜向拱门入口',
  YSw4: '城墙转角',
  YSw5: '城墙端部',
  YSw6: '直城墙',
  YSw7: '城墙转角',
  YSw8: '长直城墙',
  YSw9: '短直城墙',
  YSwA: '丁字城墙',
  YSwB: '丁字城墙（变体）',
  YSwC: '城墙入口',
  YSwD: '城墙门',
  YSwE: '城墙门（短）',
  LCc0: '洞穴 0',
  LCc2: '洞穴 2',
  YSbr: '城镇联排建筑',
  YSb1: '城镇联排建筑 1',
  YSb2: '城镇联排建筑 2',
  SCt0: '斯坦恩布莱德钟楼',
  SLt0: '斯坦恩布莱德大树',
  BCt0: '布瑞尔钟楼',
  ACt0: '安多哈尔钟楼',
  ACtd: '安多哈尔钟楼（已摧毁）',
  HA00: '壁炉谷修道院',
  PVct: '焚木村钟楼（已摧毁）',
  HEcs: '高等精灵徽记立旗',
  HEch: '高等精灵徽记挂旗',
  SRbc: '银月城民居（斜向一）',
  SRbe: '银月城民居（斜向二）',
  SRbv: '银月城民居（垂直）',
  SRbh: '银月城民居（水平）',
  SSmt: '日怒之塔主塔',
  SSst: '日怒之塔侧塔',
  STdl: '银月城塔楼（大）',
  STdm: '银月城塔楼（中）',
  STds: '银月城塔楼（小）',
  SWss: '银月城短直墙',
  SWs0: '银月城直墙',
  SWsl: '银月城长直墙',
  SWt0: '银月城丁字墙',
  SWsd: '银月城城墙门',
  SWse: '银月城短墙门',
  SWc0: '银月城墙转角',
  SWe0: '银月城墙端部',
  SAe0: '银月城拱门入口',
  SAe1: '银月城拱门入口 45°',
  SA00: '银月城拱门',
  SA01: '银月城拱门 45°',
  LSt0: '银月城大型塔楼',
  EMt0: '外城主塔',
  ET00: '外城塔楼',
  EW00: '外城墙',
  EG00: '外城大门',
  ASd0: '拱门（标准尺寸）',
  CGd0: '古尔丹的遗骸',
  VHms: '紫罗兰监狱主楼',
  VHs0: '紫罗兰监狱尖塔',
  VHss: '紫罗兰监狱小尖塔',
  VHae: '紫罗兰监狱拱门端部',
  MT00: '法师塔楼',
  MH00: '法师高楼',
  MC00: '法师温室',
  SA03: '夺日者拱门',
  SD00: '夺日者穹顶',
  SDs0: '夺日者小穹顶',
  SS00: '夺日者尖塔',
  EMs0: '飞地主楼',
  ES00: '飞地尖塔',
  EH00: '飞地民居',
  EHb0: '飞地民居 B',
  ET01: '飞地塔楼',
  RSf0: '织符者广场喷泉',
  BA00: '建筑 A',
  BB00: '建筑 B',
  BC00: '建筑 C',
  WSs0: '短直墙',
  WS00: '直墙',
  WSl0: '长直墙',
  WT00: '丁字墙',
  WTa0: '丁字墙（变体）',
  WS01: '城墙尖塔',
  WSa0: '城墙尖塔（变体）',
  WD00: '直角城墙',
  WE00: '城墙端部',
  XOkt: '国王的宝座',
  XOk1: '国王的宝座 45°',
  XOk2: '国王的宝座 135°',
}
function objectLabel(id, comment) {
  if (/^YY\d\d$/.test(id) && comment.includes('Bridge'))
    return (
      '斯坦索姆' + (comment.startsWith('Small') ? '短桥' : comment.startsWith('Extra') ? '特长桥' : '长桥')
    )
  return objectLabels[id] || comment || id
}
// The editor stores placement data and visual definitions in separate files.
function saveObjects({ items, itemText, units, destructables, render, editor }) {
  const types = {
    Artifact: '神器',
    Charged: '可充能',
    Permanent: '永久',
    PowerUp: '强化',
    Purchasable: '可购买',
    Miscellaneous: '其他',
    Campaign: '战役',
  }
  const tint = (p, key, index = 0) =>
    ['r', 'g', 'b'].map((c) => {
      const values = ids(p[key + c])
      return Number(values[index] ?? values[0] ?? 255)
    })
  const records = []
  for (const [id, r] of items) {
    const p = itemText.get(id) || {}
    records.push({
      id,
      name: render(p.name || r.comment || id),
      alias: r.comment,
      icon: art(p.art, 'dds'),
      model: art(p.file, 'mdx'),
      tint: tint(p, 'color'),
      type: types[r.class] || r.class,
      pickRandom: r.pickrandom === '1',
      description: render(p.ubertip || p.description),
      level: number(r.level),
      hp: number(r.hp),
      gold: number(r.goldcost),
      wood: number(r.lumbercost),
      uses: number(r.uses),
      usable: r.usable === '1',
      powerup: r.powerup === '1',
      stock: number(r.stockmax),
      restock: number(r.stockregen),
      start: number(r.stockstart),
      sellable: r.sellable === '1',
      droppable: r.droppable === '1',
      abilities: ids(r.abillist),
      requires: ids(p.requires).map((code) => render(itemText.get(code)?.name || code)),
      requirementIds: ids(p.requires),
      sellers: units.filter((u) => u.building?.shop.includes(id)).map((u) => u.id),
    })
  }
  save('items.json', json(records))
  const terrain = { '*': editor.WESTRING_LOCALE_ALL },
    category = {}
  for (const [, key, label, icon] of text('ui/worldeditdata.txt').matchAll(
    /^([A-Z])=(WESTRING_(?:LOCALE|DTYPE)_\w+),([^,\r\n]+)/gm
  )) {
    if (label.includes('_LOCALE_')) terrain[key] = render(label)
    else category[key] = { type: render(label), icon: art(icon, 'dds') }
  }
  const variant = (name, n, count, prefix = '') => {
    const file = art(name, 'mdx')
      ?.replace(/\/+/g, '/')
      .replace('outland_rockarch45xxx.mdx', 'outland_rockarch45.mdx')
    if (!file) return
    const numbered = file.replace(/\.mdx$/, n + '.mdx')
    if (
      count > 1 ||
      (fs.existsSync(path.join(root, prefix + numbered)) && !fs.existsSync(path.join(root, prefix + file)))
    )
      return numbered
    return file
  }
  for (const [table, rows, skins] of [
    ['destructibles', slk('destructabledata'), destructables],
    ['doodads', slk('doodads', 'doodads'), profiles('doodad')],
  ]) {
    const destructible = table === 'destructibles',
      objects = []
    for (const [id, r] of rows) {
      const p = skins.get(id) || {}
      const count = number(p.numvar) || 1,
        hdCount = number(p['numvar:hd']) || count
      let variants = Array.from({ length: Math.max(count, hdCount) }, (_, i) => ({
        model: i < count ? variant(p.file, i, count) : undefined,
        hdModel: i < hdCount ? variant(p['file:hd'] || p.file, i, hdCount, '_hd.w3mod/') : undefined,
        tint: tint(p, destructible ? 'color' : 'vert', i),
      }))
      // Several legacy profiles reference non-existent numbered files.
      // Only expose variants present in at least one installed resolution.
      if (id === 'Yts3')
        variants.forEach((v, i) => (v.model = 'doodads/terrain/cityscapetree/cityscapetree' + i + 'd.mdx'))
      if (id === 'WD00') variants = [{ hdModel: art(p['file:hd'], 'mdx'), tint: variants[0].tint }]
      if (id === 'YPtp')
        variants.forEach(
          (v, i) =>
            (v.hdModel = v.hdModel.replace(/\d\.mdx$/, Math.floor(i / 3) + ['', 'd', 's'][i % 3] + '.mdx'))
        )
      if (id === 'Yts2') variants = variants.filter((v) => fs.existsSync(path.join(root, v.model)))
      const name = render(p.name || r.name)
      const tiles = ids(r.tilesets).map((key) => terrain[key] || key)
      objects.push({
        id,
        name: !name || name.startsWith('WESTRING_') ? objectLabel(id, r.comment) : name,
        alias: r.comment,
        ...category[r.category],
        tiles,
        variants,
        model: variants[0].model,
        texture: art(p.texfile, 'dds'),
        hdTexture: art(p['texfile:hd'], 'dds'),
        textureId: number(p.texid),
        hdTextureId: number(p['texid:hd']),
        suffix: render(p.editorsuffix || r.editorsuffix),
        minScale: number(p.minscale),
        maxScale: number(p.maxscale),
        scale: number(p.defscale) || 1,
        rotation: number(p.fixedrot),
        walkable: r.walkable === '1',
        water: r.onwater === '1',
        cliffs: r.oncliffs === '1',
        pathing: r.pathtex,
        hp: destructible ? number(r.hp) : undefined,
        armor: p.armor,
        deathSound: p.deathsnd?.toLowerCase(),
        ambient: p.soundloop?.toLowerCase(),
        repairTime: number(r.repairtime),
        repairGold: number(r.goldrep),
        repairWood: number(r.lumberrep),
      })
    }
    save(table + '.json', json(objects))
  }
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
    destructables = profiles('destructable'),
    weapons = profiles('unitweapons'),
    skillText = profiles('ability')
  for (const table of ['unitbalance', 'unitui', 'unitweapons', 'unitabilities']) {
    for (const [id, row] of slk(table)) if (unitRows.has(id)) Object.assign(unitRows.get(id), row)
  }
  const items = slk('itemdata'),
    itemText = profiles('item')
  const techRows = slk('upgradedata'),
    techText = profiles('upgrade')
  const tables = new Map([...unitRows, ...skillRows, ...items, ...techRows])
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
  const tech = (constants.tech = {})
  for (const [id, r] of techRows) {
    const p = techText.get(id) || {}
    const names = ids(p.name),
      icons = ids(p.art),
      tips = splitLevels(p.ubertip)
    const effects = [1, 2, 3, 4]
      .filter((i) => r['effect' + i])
      .map((i) => ({
        kind: r['effect' + i],
        code: r['code' + i],
        base: number(r['base' + i]),
        mod: number(r['mod' + i]),
      }))
    tech[id] = {
      id,
      producers: [],
      affected: [],
      effects,
      levels: Array.from({ length: Math.max(1, number(r.maxlevel)) }, (_, i) => ({
        name: render(names[i] || names[0] || r.comments || id),
        icon: art(icons[i] || icons[0], 'dds'),
        description: render(tips[i] || tips[0]),
        seconds: number(r.timebase) + i * number(r.timemod),
        gold: number(r.goldbase) + i * number(r.goldmod),
        wood: number(r.lumberbase) + i * number(r.lumbermod),
        requires: ids(p['requires' + (i ? i + 1 : '')]),
      })),
    }
  }
  const units = [],
    skills = [],
    owners = new Map()
  // SPN events may also trigger rubble, bones or unrelated debris. Only keep
  // dedicated blood emitters for the optional non-lethal hit preview.
  const spawn = slk('spawndata', 'splats'),
    bloodByModel = new Map()
  function bloodEffect(model) {
    if (!model || !fs.existsSync(path.join(root, model))) return
    if (!bloodByModel.has(model)) {
      const effects = parseModel(read(model))
        .eventObjects.filter((e) => /^spn/i.test(e.name))
        .map((e) => art(spawn.get(e.name.slice(4).trim().toUpperCase())?.model, 'mdx'))
      bloodByModel.set(
        model,
        effects.find(
          (pathname) =>
            pathname && /\/[^/]*blood[^/]*\.mdx$/i.test(pathname) && fs.existsSync(path.join(root, pathname))
        )
      )
    }
    return bloodByModel.get(model)
  }
  for (const [id, row] of unitRows) {
    const p = unitText.get(id) || {}
    const weapon = weapons.get(id)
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
      'mana0',
      'def',
      'defup',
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
    // Keep slots separate from active attacks. Upgrades such as Flying
    // Machine Bombs enable a normally disabled second weapon.
    const weaponSlots = []
    const slot = (value, i) => {
      const parts = (value || '').split(',')
      return clean(parts.length === 1 ? parts[0] : parts[i - 1])
    }
    for (const i of [1, 2]) {
      const kind = row['weaptp' + i]
      if (!kind) continue
      const dice = number(row['dice' + i]),
        sides = number(row['sides' + i]),
        base = number(row['dmgplus' + i])
      weaponSlots.push({
        index: i,
        enabled: !!(number(row.weapson) & i),
        kind,
        sound: weapon?.['weaptype' + i],
        min: base + dice,
        max: base + dice * sides,
        dice,
        sides,
        type: row['atktype' + i],
        range: number(row['rangen' + i]),
        cooldown: number(row['cool' + i]),
        model: art(slot(p.missileart, i), 'mdx'),
        speed: number(slot(p.missilespeed, i)),
        arc: number(slot(p.missilearc, i)),
        point: number(row['dmgpt' + i]),
        count: number(row['targcount' + i]),
        targets: row['targs' + i],
      })
    }
    const attacks = weaponSlots.filter((slot) => slot.enabled)
    const researches = ids(p.researches).filter((code) => tech[code])
    const technologies = ids(row.upgrades).filter((code) => tech[code])
    for (const code of researches) tech[code].producers.push(id)
    for (const code of technologies) tech[code].affected.push(id)
    let model = art(p.file, 'mdx')
    // The expansion model includes the berserker morph and alternate form.
    if (['ohun', 'otbk'].includes(id) && model) {
      const version = model.replace(/\.mdx$/, '_v1.mdx')
      if (fs.existsSync(path.join(root, version))) model = version
    }
    let building
    if (row.isbldg === '1') {
      const names =
        model && fs.existsSync(path.join(root, model))
          ? parseModel(read(model)).sequences.map((s) => s.name)
          : []
      building = {
        upgrades: ids(p.upgrade),
        from: [],
        sells: ids(p.sellunits),
        shop: unique([...ids(p.makeitems), ...ids(p.sellitems)]).filter((id) => items.has(id)),
        birth: names.some((n) => /^birth\b/i.test(n)),
        work: names.some((n) => /\bwork\b/i.test(n)),
        variants: names
          .filter((n) => /^birth upgrade (first|second|third)$/i.test(n))
          .map((n) => n.split(' ').at(-1).toLowerCase()),
        loop: p.buildingsoundlabel?.toLowerCase(),
        size: p.attachmentanimprops?.split(',').at(-1)?.toLowerCase(),
      }
    }
    units.push({
      id,
      name: render(p.name) || row.name || row['comment(s)'] || id,
      alias: row['comment(s)'],
      race: row.race,
      type: hero ? '英雄' : row.isbldg === '1' ? '建筑' : row.special === '1' ? '特殊' : '单位',
      campaign: row.campaign === '1',
      icon: art(p.art, 'dds'),
      model,
      building,
      blood: building || /mechanical|ward/i.test(row.type) ? undefined : bloodEffect(model),
      technologies,
      researches,
      hdModel: art(p['file:hd'], 'mdx'),
      description: render(p.ubertip || p.tip),
      level: number(row.level),
      hotkey: p.hotkey,
      primary: row.primary?.toLowerCase(),
      armor: row.deftype,
      stats,
      voice: p.unitsound?.toLowerCase() || (id === 'ndch' ? 'draeneichieftainhut' : undefined),
      material: p.armor,
      weaponSound: weapon?.weaptype1,
      weaponSlots,
      animProps: ids(p.animprops || p.boneprops).map((x) =>
        x.toLowerCase().replace('alternateex', 'alternate')
      ),
      scale: number(p.modelscale) || 1,
      launch: [number(weapon?.launchx), number(weapon?.launchy), number(weapon?.launchz)],
      impactZ: number(weapon?.impactz),
      attacks,
      abilities,
      learn,
      auto,
      train: ids(p.trains),
      revives: number(p.revive) === 1,
      build: ids(p.builds),
      requires: ids(p.requires),
    })
  }
  const byUnit = new Map(units.map((u) => [u.id, u]))
  for (const u of units)
    for (const next of u.building?.upgrades || []) byUnit.get(next)?.building?.from.push(u.id)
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
  // Some entries only exist in the text profiles. Reconcile known spelling
  // differences across tables without lowercasing unrelated rawcodes.
  const buffRows = slk('abilitybuffdata')
  const aliases = { XEsn: 'Xesn', Bust: 'BUst', BUhf: 'Buhf', Boac: 'BOac', Bnss: 'BNss' }
  const canonical = (id) => (!buffRows.has(id) && buffRows.has(aliases[id]) ? aliases[id] : id)
  for (const [code, p] of skillText) {
    if (!/^[BX]\w{3}$/.test(code) && !['buff', 'effect'].includes(p.skintype)) continue
    const id = canonical(code)
    if (id !== code) skillText.set(id, { ...p, ...skillText.get(id) })
    if (!buffRows.has(id)) buffRows.set(id, { iseffect: id.startsWith('X') ? '1' : '0' })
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
      const status = unique([...ids(row['buffid' + n]), ...ids(row['efctid' + n])].map(canonical))
      for (const code of status) {
        if (!buffRows.has(code))
          buffRows.set(code, { race: row.race, iseffect: code.startsWith('X') ? '1' : '0' })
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
      const sounds = []
      for (const source of [id, ...status]) {
        const profile = skillText.get(source)
        for (const [field, loop] of [
          ['effectsound', false],
          ['effectsoundlooped', true],
        ]) {
          for (const label of ids(profile?.[field])) {
            const key = label.toLowerCase()
            if (!sounds.some((s) => s.key === key && s.loop === loop)) sounds.push({ key, loop, source })
          }
        }
      }
      if (sounds.length) level.sounds = sounds
      level.effects = [...direct, ...status.flatMap((code) => effects(skillText.get(code), code))]
      // UnitID may reference a destructible. Some summoning abilities store
      // the unit types in numbered Data fields instead of UnitID.
      if (row.code === 'ANvc') {
        const source = level.summons[0]
        const file = art(destructables.get(source)?.file, 'mdx')
        if (file) {
          level.effects.unshift({ role: '火山', source, file })
          level.summons = []
        }
      }
      const { dataa, datab, datac, datad } = level.data
      const groups = ['Arai', 'AIrd', 'AUcb', 'Avng', 'AIfs'].includes(row.code)
        ? [
            [datac, dataa],
            [datad, datab],
          ]
        : ['Asod', 'Assp', 'Aspd'].includes(row.code)
          ? [[datab, dataa]]
          : [[level.summons[0], level.data[Object.keys(fields).find((k) => fields[k] === '召唤单位数量')]]]
      const group = groups.flatMap(([type, count]) =>
        unitRows.has(type) && Number.isInteger(count) && count > 0 ? Array(count).fill(type) : []
      )
      if (group.length) {
        level.summons = unique(group)
        if (group.length > 1) level.summonGroup = group
      }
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
  const buffs = []
  for (const [id, row] of buffRows) {
    const p = skillText.get(id) || {}
    const linked = skills.filter((s) => s.levels.some((l) => l.status.includes(id)))
    const first = linked[0]
    const label = { Bps1: '小精灵相位变换', BNch: '蛊惑', XNto: '龙卷风', BUdp: '天灾契约' }
    const name = render(p.bufftip || p.name || p.editorname || first?.name || label[id] || row.comments || id)
    const artList = effects(p, id)
    const aura =
      /aura/i.test(row.comments) ||
      name.includes('光环') ||
      first?.name.includes('光环') ||
      artList.some((e) => e.file.includes('generalauratarget'))
    const sources = linked.map((s) => s.id)
    const sounds = unique([...ids(p.effectsound), ...ids(p.effectsoundlooped)])
      .map((name) => ({ key: name.toLowerCase(), loop: ids(p.effectsoundlooped).includes(name), source: id }))
      .filter((s) => constants.sounds.clips[s.key])
    buffs.push({
      id,
      name,
      race: row.race || first?.race || 'other',
      alias: row.comments,
      aliases: Object.keys(aliases).filter((a) => canonical(a) === id && a !== id),
      type: aura ? '光环' : row.iseffect === '1' ? '持续效果' : 'Buff',
      description: render(p.buffubertip),
      icon: art(p.buffart, 'dds') || first?.icon,
      effects: artList,
      sources,
      sounds,
      lightning: p.lightningeffect,
    })
  }
  buffs.sort((a, b) => Number(b.type === '光环') - Number(a.type === '光环'))
  save('buffs.json', json(buffs))
  saveObjects({ items, itemText, units, destructables, render, editor })
  save('units.json', json(units))
  save('skills.json', json(skills))
  save('mechanics.json', json(constants, true))
  console.log('units', units.length, 'abilities', skills.length)
}
