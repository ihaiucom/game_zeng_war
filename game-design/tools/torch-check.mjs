// 使用游戏自身的战斗时钟与伤害结算。无图形环境中只替换浏览器显示、音频和调度。
import fs from 'node:fs'
import { inflateSync } from 'node:zlib'
import vm from 'node:vm'
import assert from 'node:assert/strict'
const dir = new URL('../torch/', import.meta.url)
const source = (name) => fs.readFileSync(new URL(name + '.js', dir), 'utf8')
const silent = () => {}
const obj = new Proxy(
  {
    style: { setProperty: silent },
    classList: new Proxy({}, { get: () => silent }),
    querySelector: () => obj,
    offsetWidth: 400,
    offsetHeight: 570,
  },
  { get: (target, key) => target[key] ?? silent }
)
const sim = vm.createContext({
  URLSearchParams,
  location: { search: '' },
  assert,
  console,
  field: obj,
  document: { createElement: () => obj, querySelector: () => obj, hidden: false },
  camera: { update: silent, scale: () => 1, project: (v) => v },
  Sfx: obj,
  WarFX: { layer: () => obj, warm: silent },
  Torch3D: { tick: silent, supported: true },
  overlay: { hidden: true },
  $: () => obj,
  matchMedia: () => ({ matches: true }),
  icon: silent,
  selection: silent,
  dismiss: silent,
  notify: silent,
  render: silent,
  growth: () => 1,
  Adventure: {
    enabled: true,
    finish: (won, report) => {
      sim.result = { won, report }
    },
    addStats: (t, u) => {
      if (!u.enemy) {
        t.hp += sim.bonus
        t.atk += sim.plus
      }
    },
  },
  requestAnimationFrame: (f) => (sim.frame = f),
})
for (const script of ['roster', 'factions', 'road', 'training', 'tactics'])
  vm.runInContext(source(script), sim)
sim.WarFX.weapons = vm.runInContext('(()=>{' + source('warfx') + '\nreturn WarFX.weapons})()', sim)
vm.runInContext(
  `let party,foes,mode,pick,chapter,advance=false,runToken=0
const boon=()=>shield
const title=u=>roster[u.key].name
const deployed=()=>party.filter(u=>u.pos>=0)
const wearer=i=>party.find(u=>u.items.includes(i))
function cancelBattle(){runToken++;mode='prep'}
` + source('skirmish').split('TorchCache.restore.then(')[0],
  sim
)
const { factions, Road, roster, gear, unit, lootPool, campaignParty } = vm.runInContext(
  '({factions,Road,roster,gear,unit,lootPool,campaignParty})',
  sim
)
const chapterCount = vm.runInContext('chapters.length', sim)
assert.equal(chapterCount, 5)
const voices = vm.runInContext(source('art/audio/voices') + '\nunitVoices', sim)
const audioNames = new Set()
const checkSound = (name) => {
  if (name) audioNames.add(name)
}
for (const code of ['skirmish', 'warfx'])
  for (const match of source(code).matchAll(/Sfx\.play\('([a-z0-9]+)'/g)) checkSound(match[1])
for (const [key, info] of Object.entries(roster)) {
  assert(voices[key], key)
  for (const bank of ['what', 'cast'])
    for (let i = 0; i < voices[key][bank]; i++) checkSound(key + '-' + bank + i)
  checkSound(info.rule?.sound)
  const weapon = sim.WarFX.weapons[key]
  assert(weapon, key)
  checkSound(weapon[1])
  checkSound(weapon[3])
}
for (const name of audioNames) assert(fs.existsSync(new URL('art/audio/' + name + '.flac', dir)), name)
const fight = vm.runInContext(
  '(c,team,army)=>{chapter=c;party=team;foes=army;mode="prep";startBattle()}',
  sim
)
function battle(c, team, army, health, attack, shield) {
  Object.assign(sim, { result: null, bonus: health, plus: attack, shield })
  fight(c, team, army)
  for (let t = 1; !sim.result && t < 130000; t += 40) sim.frame(t)
  assert(sim.result)
  return sim.result
}
assert.equal(Road.benchSize, 8)
for (const [c, limits] of [
  [3, 4, 4, 4, 5, 5],
  [6, 6, 6, 6, 7, 7],
  [8, 8, 9, 9, 10, 10],
  [10, 10, 10, 10, 10, 10],
  [10, 10, 10, 10, 10, 10],
].entries()) {
  limits.forEach((value, wins) => assert.equal(Road.deploymentLimit(c, wins), value))
  assert.equal(Road.deploymentLimit(c, 10, true), [6, 8, 10, 10, 10][c])
  for (let d = 0; d < 3; d++) {
    const boss = Road.enemies({ row: 9, kind: 'boss', formation: 0, seed: 18 }, c, d)
    assert.equal(boss.length, [5, 8, 10 + d, 10 + d, 10 + d][c])
    assert.equal(boss.filter((u) => u.boss).length, 1)
    assert.equal(new Set(boss.map((u) => u.pos)).size, boss.length)
  }
}
const coverage = new Set(),
  players = new Set()
for (let c = 0; c < chapterCount; c++) {
  const enemies = Road.catalog(c)
  for (const u of enemies) coverage.add(u.key)
  for (let seed = 1; seed <= 128; seed++) {
    const route = Road.build(seed, c),
      reachable = new Set([0])
    for (const n of route) {
      assert(reachable.has(n.id))
      for (const i of n.next) {
        assert.equal(route[i].row, n.row + 1)
        reachable.add(i)
      }
      if (n.kind !== 'boss') assert(n.next.length)
      const enemy = Road.enemies(n, c, 1)
      assert.equal(new Set(enemy.map((u) => u.pos)).size, enemy.length)
      for (const u of enemy) {
        assert(coverage.has(u.key), u.key)
        assert(roster[u.key])
        assert(Number.isInteger(u.pos) && u.pos >= 0 && u.pos < 18)
      }
      if (n.kind === 'fight' || n.kind === 'elite') {
        const [min, max] = (n.kind === 'fight' ? [[3, 5], [5, 7], [7, 9], [8, 10], [9, 11]] : [[4, 5], [6, 8], [9, 10], [9, 11], [10, 11]])[c]
        assert(enemy.length >= min && enemy.length <= max, [n.kind, c, n.row, enemy.length].join('/'))
      }
      const items = enemy.flatMap((u) => u.items).filter((i) => i !== null)
      assert.equal(items.length, new Set(items).size)
    }
  }
}
for (const f of factions) for (const k of f.members) players.add(k)
for (const key of [...players, ...coverage]) {
  for (const type of ['classic', 'hd']) {
    for (const path of [
      'mesh/' + type + '/' + key + '.js',
      (type === 'hd' ? '' : 'classic/') + key + '.webp',
      'audio/' + key + '-death.flac',
    ])
      assert(fs.existsSync(new URL('art/' + path, dir)), path)
  }
}
console.log('玩家兵种', players.size, '敌方兵种', coverage.size, '装备', gear.length)
assert.equal(new Set(gear.map((g) => g.icon)).size, gear.length)
const formationBonds = vm.runInContext('formationBonds', sim)
for (const f of factions) {
  const team = f.lines.map(([key], i) => unit(i + 1, key, [3, 1, 13][i]))
  assert.equal(formationBonds(team.slice(0, 1)).find((b) => b.id === f.id).tier, 0)
  assert.equal(formationBonds(team).find((b) => b.id === f.id).tier, 1)
  assert.equal(formationBonds([...team, unit(4, f.heroes[0], 6)]).find((b) => b.id === f.id).tier, 2)
  const result = battle(
    0,
    team,
    Road.enemies(Road.build(223, 0).at(f.id === 'human' ? -1 : 0), 0, 1),
    0,
    0,
    0
  )
  assert(result.report.procs[f.bond.name] > 0, f.bond.name)
}
// 覆盖单兵进阶、全族英雄特技和所有可掉落装备，确保状态与伤害结算有限。
for (const f of factions) {
  const fighters = f.members
  for (let i = 0; i < fighters.length; i += 4) {
    const team = fighters
      .slice(i, i + 4)
      .map((k, j) => unit(j + 1, k, [1, 3, 13, 16][j], lootPool.slice((i + j) * 3, (i + j) * 3 + 3)))
    const result = battle(1, team, Road.enemies(Road.build(29, 1).at(-1), 1, 1), 0, 0, 0)
    for (const row of result.report.units)
      for (const key of ['damage', 'healed', 'taken']) assert(Number.isFinite(row[key]), row.key)
  }
}
// 在同一条路线保留伤亡、候补、装备和金币。固定策略只用于回归，不代表真人胜率。
const { settleWounds, restoreLife, triageCost } = vm.runInContext(
  '({settleWounds,restoreLife,triageCost})',
  sim
)
// 对照生成的技能资源。检查动画、骨骼挂点与技能配置，避免失配时静默降级。
const assets = JSON.parse(source('art/mesh/effects').split('const effectAssets=')[1])
const { castKeys, nativeSkills, spellIcons, stats, spellValue, remaining } = vm.runInContext(
  '({castKeys,nativeSkills,spellIcons,stats,spellValue,remaining})',
  sim
)
assert.equal(Object.keys(roster).length, 71)
assert.equal(Object.keys(nativeSkills).length, 61)
for (const [k, t] of Object.entries(roster)) {
  if (t.rule) assert(assets.fx[t.rule.effect], k + ' ' + t.rule.effect)
  if (t.passive) assert(assets.fx[t.passive.effect], k)
  for (const icon of [t.icon, t.passive?.image])
    if (typeof icon === 'string') assert(spellIcons.includes(icon), k + ' ' + icon)
  for (const v of ['classic', 'hd']) {
    const id = v + '/' + k
    const anchors = Buffer.from(assets.anchors[id], 'base64')
    assert(anchors.length > 0 && anchors.length % 15 === 0)
    if (!castKeys.has(k)) continue
    const raw = source('art/cast/' + id).trim()
    const clip = JSON.parse(raw.slice(1, -1))
    const frames = inflateSync(Buffer.from(clip.poses, 'base64'))
    assert.equal(frames.length, clip.count * clip.samples * 64, id)
    assert(clip.samples > 1)
  }
}
for (const fx of Object.values(assets.missiles)) assert(assets.fx[fx], fx)
for (const m of Object.values(assets.fx)) {
  if (!m.geo) continue
  assert(
    m.keys.every((k) => k.mats.length === m.keys[0].mats.length),
    m.file
  )
  assert(
    m.geo.every((g) => g.p.length % 3 === 0),
    m.file
  )
}
for (const [name, file] of Object.entries({
  bloodlust: 'bloodlusttarget',
  bloodR: 'bloodlustspecial',
  clap: 'thunderclapcaster',
  clapTarget: 'stasistotemtarget',
  daze: 'thunderclaptarget',
  venom: 'poisonstingtarget',
  spin: 'heroblademaster',
  coilHit: 'deathcoilspecialart',
  coilBurst: 'deathcoilmissile',
  burn: 'immolationdamage',
  calm: 'tranquilitytarget',
  web: 'webtarget',
  dust: 'impaletargetdust',
  impaleStun: 'stormbolttarget',
})) {
  assert(assets.fx[name].file.endsWith('/' + file + '.mdx'))
}
const fxAPI = vm.runInContext('(()=>{' + source('battlefx') + '\nreturn BattleFX})()', sim)
assert.equal(fxAPI.swell(0, 0.3), 1)
assert.equal(fxAPI.swell(0.36, 0.3), 1.3)
// 战败阵亡、伤势、待命单位和英雄资格。
{
  const a = unit(1, 'hkni', 3),
    b = unit(2, 'hmpr', 15, [3]),
    reserve = unit(3, 'hrif', -1)
  const survivors = settleWounds([a, b, reserve], {
    victory: true,
    units: [
      { id: 1, left: 25, max: 100 },
      { id: 2, left: 0, max: 100 },
    ],
  })
  assert(!survivors.includes(b))
  assert.equal(a.life, 0.25)
  assert.equal(a.merit, 1)
  assert.equal(reserve.life, 1)
  assert.equal(remaining(a, 600), 150)
  restoreLife(a, 0.4)
  assert.equal(remaining(a, 600), 390)
  restoreLife(a, 1)
  assert.equal(a.life, 1)
  a.merit = 3
  const hero = roster[a.key].hero
  const boss = Road.build(3, 0).at(-1)
  assert(!Road.offers(boss, survivors, factions[0]).includes(hero))
  a.merit = 4
  assert(Road.offers(boss, survivors, factions[0]).includes(hero))
  a.pos = -2
  assert(!Road.canPromote(a))
  const rates = []
  for (let c = 0; c < chapterCount; c++) {
    let matches = 0
    for (let i = 0; i < 1000; i++) {
      const route = Road.build(i, c)
      assert.equal(route.length, 26)
      const faction = factions[i % factions.length]
      const team = campaignParty(faction, i)
      const keys = team.map((u) => u.key)
      assert.equal(new Set(keys).size, 5)
      assert.equal(team.filter((u) => u.pos >= 0).length, 3)
      assert(keys.every((key) => roster[key].stars === 1))
      const n = route[1]
      const cards = Road.offers(n, team, faction)
      assert.equal(new Set(cards).size, 3)
      assert(cards.every((k) => roster[k].stars === 1))
      assert(cards.some((k) => roster[k].faction === faction.id))
      assert(cards.some((k) => roster[k].faction !== faction.id))
      // 增加一个对子，不能改变同种子的普通招募。
      team.push(unit(6, keys[0], -3))
      assert.deepEqual(Road.offers(n, team, faction), cards)
      if (cards.includes(keys[0])) matches++
      const veteran = unit(7, faction.lines[0][1], 1)
      veteran.merit = 4
      team.push(veteran)
      assert.deepEqual(Road.offers(n, team, faction), cards)
      for (const kind of ['elite', 'boss']) {
        const hand = Road.offers({ ...n, kind }, team, faction)
        assert.equal(new Set(hand).size, 3)
        const rare = hand.filter((k) => roster[k].stars > 1)
        assert(rare.length <= 1 && rare.every((k) => k === roster[veteran.key].hero))
        if (kind === 'boss') assert.equal(rare.length, 1)
      }
    }
    // 本族三选一和其余十种兵中抽一名，共约 40%。
    assert(Math.abs(matches - 400) < 60, matches)
    rates.push(matches)
  }
  console.log('每章普通战补齐指定本族对子 / 1000', rates.join('/'))
}
// 用真实战斗时钟验证魔法、光环移除、手部增益、范围震击和状态到期。
function dummy(id, pos) {
  return { ...unit(id, 'ngnb', pos, [], true), level: 1, lifeScale: 24, attackScale: 0.1 }
}
function probe(team, enemies, check, chapter = 0) {
  Object.assign(sim, { result: null, bonus: 0, plus: 0, shield: 0 })
  fight(chapter, team, enemies)
  for (let ms = 1; ms < 16500 && !sim.result; ms += 40) {
    sim.frame(ms)
    if (check()) return
  }
  assert.fail('未观察到技能状态 ' + team.map((o) => o.key))
}
// 轻伤不消耗治疗魔法，重伤后仍会得到救援。月泉不能将轻伤抹掉。
{
  const priest = unit(1, 'hmpr', 3)
  priest.life = 0.92
  let wounded = false
  probe(
    [priest],
    [dummy(101, 15)],
    () => {
      const f = priest.fight
      if (!wounded && f.now > 5) {
        assert.equal(f.spent, 0)
        assert(f.hp < f.max * 0.92)
        f.hp = Math.round(f.max * 0.55)
        wounded = true
      }
      if (!wounded || !f.healed) return false
      assert.equal(f.healed, 90)
      return true
    },
    1
  )
}
{
  const healer = unit(2, 'hmpr', 13, [3, 7]),
    hero = unit(1, 'Hamg', 3)
  hero.life = 0.001
  const values = stats(healer)
  assert.equal(values.mana, 40)
  assert.equal(values.regen, 17)
  assert.equal(spellValue(values, 135), 178)
  let applied = false
  probe([hero, healer], [{ ...dummy(101, 15), attackScale: 16 }], () => {
    if (hero.fight.hp > 0) {
      assert.equal(healer.fight.manaRegen, 21)
      applied = true
      return false
    }
    assert(applied)
    assert.equal(healer.fight.manaRegen, 17)
    return true
  })
  const a = unit(1, 'otau', 3),
    b = unit(2, 'oshm', 14)
  probe([a, b], [dummy(101, 15)], () => {
    const f = a.fight,
      e = f.effects.get('blood')
    if (!e) return false
    assert.equal(e.duration, 60)
    assert.equal(e.art, 'blood')
    assert.equal(f.haste, 1.4)
    assert.equal(f.move, 1.25)
    assert.equal(b.fight.spent, 35)
    return true
  })
  const king = unit(1, 'Hmkg', 3, [8]),
    foes = [dummy(101, 15), dummy(102, 14)]
  let struck = false,
    landed = false
  probe([king], foes, () => {
    const f = foes[0].fight
    if (!struck && f.effects.has('clapSlow')) {
      struck = true
      for (const { fight: g } of foes) {
        assert.equal(g.effects.get('control')?.label, '击飞')
        assert(!g.effects.get('control').art)
        assert(g.stun > g.now)
        assert.equal(g.haste, 0.5)
      }
    }
    if (struck && !landed && !f.airborne) {
      for (const { fight: g } of foes) assert.equal(g.effects.get('control')?.art, 'clapTarget')
      landed = true
    }
    if (struck && !f.effects.has('clapSlow')) {
      assert(landed)
      assert.equal(f.haste, 1)
      return true
    }
  })
}
// 空中不可出手，落地点和眩晕分别按技能判定。提前打开详情不会消耗控制时间。
for (const [key, air, duration, art] of [
  ['hkni', 0.64, 1, 'daze'],
  ['Hmkg', 0.52, 0.6, 'clapTarget'],
  ['Ucrl', 1, 1.1, 'impaleStun'],
]) {
  const foe = dummy(101, 15)
  let first,
    apex = 0,
    falling = false,
    landed = false
  probe([unit(1, key, 3)], [foe], () => {
    const g = foe.fight
    if (g.airborne) {
      if (!first) first = { time: g.now, num: g.num, x: g.x, y: g.y }
      assert.equal(g.num, first.num)
      assert(!g.effects.get('control')?.art)
      assert(g.stun > g.now)
      if (g.lift < apex) falling = true
      apex = Math.max(apex, g.lift || 0)
    } else if (first && !landed) {
      assert(falling && apex > 0.09, key)
      assert.equal(g.lift, 0)
      assert.equal(g.num, first.num)
      assert(Math.abs(g.now - first.time - air) < 0.043, key)
      assert(Math.abs(g.stun - g.now - duration) < 1e-6)
      assert.equal(g.effects.get('control')?.art, art)
      if (key === 'hkni') assert(g.y < first.y - 4)
      else assert.deepEqual([g.x, g.y], [first.x, first.y])
      landed = true
    } else if (landed) {
      if (g.now < g.stun) assert.equal(g.num, first.num)
      else {
        assert(!g.effects.has('control'))
        return true
      }
    }
  })
}
// 单独让图鉴中的每个兵种出手。核对真实施法、扣蓝、特效引用和部分目标状态。
const fired = new Set()
sim.effectAssets = assets
sim.Torch3D.active = true
sim.WarFX.layer = () => ({
  draw: silent,
  add: (t, key) => {
    assert(assets.fx[key], '未导出的战斗效果 ' + key)
    fired.add(key)
  },
})
const expected = {
  hkni: 'daze',
  owyv: 'venom',
  Obla: 'spin',
  Edem: 'burn',
  oshm: 'blood',
  nsth: 'blood',
  ninf: 'immolate',
  ntrg: 'spikes',
  Otch: 'command',
  Hamg: 'brilliance',
  Ekee: 'tranquility',
  Udea: 'unholyAura',
  Udre: 'sleep',
  Emoo: 'trueshot',
  Hpal: 'aura',
  Ucrl: 'impale',
  Hmkg: 'clapTarget',
  unec: 'unholy',
  uban: 'curse',
  edot: 'faerie',
  nhrw: 'faerie',
  edoc: 'renew',
  odoc: 'ward',
  ospw: 'link',
  ucry: 'web',
  orai: 'net',
  hdhw: 'shackle',
  Ewar: 'knives',
  nnsw: 'frostArmor',
  otbk: 'rage',
  hsor: 'slow',
  hmtm: 'shrapnel',
  nfel: 'manaBurn',
  hfoo: 'defend',
  hspt: 'feedback',
  ohun: 'rage',
  ugar: 'stone',
}
for (const key of Object.keys(roster)) {
  const u = unit(1, key, 3)
  u.life = key === 'ugar' ? 0.45 : 0.7
  const enemies = [dummy(102, 15), dummy(103, 14)]
  fired.clear()
  probe([u], enemies, () => {
    const f = u.fight
    for (const fighter of [u, ...enemies]) {
      const o = fighter.fight
      assert(o.mp >= 0 && o.mp <= 100 && Number.isFinite(o.hp) && Number.isFinite(o.atk), key)
      for (const [id, tag] of o.effects) {
        fired.add(id)
        if (tag.art) fired.add(tag.art)
      }
    }
    return f.now > 10
  })
  const { casts, spent, cost } = u.fight
  if (!['ogru', 'ninf', 'ntrg', 'ugar'].includes(key)) assert(casts > 0, '未施技 ' + key)
  assert.equal(spent, casts * (cost || 0), key)
  if (expected[key]) assert(fired.has(expected[key]), key + ' 缺少 ' + expected[key])
  if (key === 'Ekee') assert(fired.has('calm'))
  if (key === 'Udea') assert(fired.has('coilHit') && !fired.has('poison'))
  if (key === 'Ucrl') assert(fired.has('impaleStun'))
  if (key === 'Edem') assert(fired.has('immolate'))
}
sim.WarFX.layer = () => obj
console.log('单兵实战验证', Object.keys(roster).length, '个兵种通过')
console.log(
  '技能资源与战斗回归通过',
  castKeys.size,
  '组独立动作',
  Object.keys(assets.missiles).length,
  '组投射物映射'
)
// 以上用例覆盖旧档。以下切换到正式成长规则，直接调用游戏内招募、成长和选敌。
sim.Adventure.modern = () => true
const { Training, Tactics } = vm.runInContext('({Training,Tactics})', sim)
// 固定阵容、装备和路线，对比各层主力的实战属性。首领有独立编队，只比较难度档。
for (let c = 0; c < chapterCount; c++) {
  const previous = []
  for (let row = 0; row < Road.floors; row++) {
    const kind = row === Road.floors - 1 ? 'boss' : 'fight'
    const node = { kind, row, formation: 0, seed: 18 }
    let easier
    for (let d = 0; d < Road.levels.length; d++) {
      const { hp, atk } = stats(Training.enemies(node, c, d)[0])
      assert(hp > 0 && atk > 0)
      if (easier) assert(hp > easier.hp && atk > easier.atk)
      if (row && kind === 'fight') assert(hp > previous[d].hp && atk >= previous[d].atk)
      previous[d] = easier = { hp, atk }
    }
  }
}
{
  const healing = new Set(['hmpr', 'nfsp', 'odoc', 'edoc', 'Udea', 'Ekee', 'Oshd', 'Hpal'])
  for (const f of factions) {
    const initial = Training.start(f, 63)
    assert.equal(new Set(initial.map((o) => o.key)).size, 5)
    assert(!initial.some((o) => healing.has(o.key)))
    for (let i = 0; i < 200; i++) {
      const n = { kind: 'fight', seed: i * 13711 }
      const cards = Training.draw(n, initial, f, 0, 0)
      assert.equal(new Set(cards).size, 3)
      assert(cards.every((k) => Training.lines[k] && !healing.has(k)))
      for (const enemy of Training.enemies(
        { kind: 'fight', formation: i % 7, row: i % 9, seed: n.seed },
        0,
        1
      ))
        assert(!healing.has(enemy.key))
    }
  }
  // 同兵种一次胜利只计一次。单纯候补、阵亡和敌方都不能为兵种赚经验。
  const pool = {}
  const troops = Array.from({ length: 6 }, (_, i) =>
    Training.student(i + 1, 'hfoo', i < 2 ? i : -i, pool, [i])
  )
  const idle = Training.student(81, 'hrif', -1, pool)
  const dead = { ...Training.student(82, 'hrif', 3, pool), life: 0 }
  const enemy = { ...Training.student(83, 'hrif', 4, pool), enemy: true }
  const changes = Training.train([...troops, idle, dead, enemy], pool)
  assert.deepEqual([...changes], [roster.hfoo.name + ' Lv.2'])
  assert.deepEqual(pool, { hfoo: 10 })
  assert(troops.every((o) => o.xp === 10 && o.level === 2))
  assert.equal(idle.xp, 0)
  assert(!Training.canFuse(troops[0], troops))
  Training.train(troops, pool)
  assert(Training.canFuse(troops[0], troops))
  assert.equal(Training.student(50, 'hfoo', -1, pool).level, 3)
  assert.equal(Training.student(51, 'hrif', -1, pool).level, 1)
  // 失去所有该兵种后重招仍能恢复经验，新远征则重置。
  Training.train([idle], pool)
  assert.equal(Training.student(52, 'hfoo', -1, pool).xp, 20)
  assert.equal(Training.student(53, 'hfoo', -1).level, 1)
  Training.train(troops, pool)
  Training.train(troops, pool)
  assert(troops.every((o) => o.level === 4 && o.xp === 40))
  assert(!Training.merge(troops[0], [troops[0], troops[0]]))
  assert(!Training.merge(troops[0], [troops[0], { ...troops[1], key: 'hrif' }]))
  assert(!Training.merge(troops[0], [troops[0], { ...troops[1], rank: 2 }]))
  assert(!Training.merge(troops[2], troops.slice(2, 5)))
  troops[0].life = 0.6
  const stars = []
  for (let j = 0; j < 6; j += 2) {
    const set = troops.slice(j, j + 2)
    assert(Training.merge(set[0], set))
    assert.equal(set[0].rank, 2)
    stars.push(set[0])
  }
  const leader = stars[0]
  assert.equal(leader.life, 0.8)
  assert.equal(leader.xp, 40)
  assert.deepEqual([...leader.items], [0, 1, null])
  assert.deepEqual(stars.map((o) => o.rank), [2, 2, 2])
  assert.deepEqual(stars.map((o) => o.level), [4, 4, 4])
  assert.equal(Training.required(leader), 2)
  assert(Training.canFuse(leader, stars.slice(0, 2)))
  assert(!Training.merge(leader, stars))
  assert(!Training.merge(leader, [leader, { ...stars[1], key: 'hrif' }]))
  assert(!Training.merge(leader, [leader, { ...stars[1], rank: 1 }]))
  const two = { ...leader }
  assert(Training.merge(two, [two, stars[1]]))
  assert.equal(two.rank, 3)
  assert.equal(two.life, 0.9)
  assert.deepEqual([...two.items], [0, 1, 2])
  Training.threeStarCount = 3
  assert.equal(Training.required(leader), 3)
  assert.equal(Training.required(idle), 2)
  assert(!Training.canFuse(leader, stars.slice(0, 2)))
  assert(!Training.merge(leader, stars.slice(0, 2)))
  assert(!Training.merge(leader, [leader, stars[1], { ...stars[2], rank: 1 }]))
  assert(!Training.merge(leader, [leader, stars[1], { ...stars[2], key: 'hrif' }]))
  assert(Training.canFuse(leader, stars))
  // 升星不影响兵种共享进度。
  for (const main of stars) {
    assert(Training.canFuse(main, stars))
    const copy = { ...main }
    assert(
      Training.merge(
        copy,
        stars.map((o) => (o === main ? copy : o))
      )
    )
    assert.equal(copy.rank, 3)
    assert.equal(copy.level, main.level)
    assert.equal(copy.xp, main.xp)
  }
  assert(Training.merge(leader, stars))
  assert.equal(leader.rank, 3)
  assert.equal(leader.xp, 40)
  assert.equal(leader.level, 4)
  assert(!Training.canFuse(leader, stars))
  Training.threeStarCount = 2
  assert.equal(leader.rank, 3)
  assert.equal(Training.required(stars[1]), 2)
  assert(!Training.retrain(leader, 'hmpr'))
  assert(Training.retrain(leader, 'hkni'))
  assert(!Training.retrain(leader, 'hspt'))
  assert.equal(Training.keyOf(leader), 'hfoo')
  assert.equal(leader.xp, 40)
  const reserve = Training.student(91, 'hfoo', -1, pool)
  const promoted = { ...leader, id: 92, key: 'Hpal', pos: 4 }
  Training.train([leader, promoted, reserve], pool)
  assert.equal(pool.hfoo, 50)
  assert.equal(reserve.xp, 50)
  assert.equal(promoted.xp, 50)
  leader.pos = -2
  Training.train([leader, promoted, reserve], pool)
  assert.equal(leader.level, 5)
  assert.equal(reserve.level, 5)
  leader.pos = 0
  for (let i = 0; i < 15; i++) Training.train([leader], pool)
  assert.equal(leader.xp, 180)
  assert.equal(leader.level, 10)
  const hero = Training.draw({ kind: 'elite', seed: 6 }, [leader], factions[0], 2, 0).find((k) =>
    Training.heroes.has(k)
  )
  assert(Training.canLead(leader, hero))
  assert(
    !Training.draw({ kind: 'elite', seed: 6 }, [leader], factions[0], 2, 1).some((k) =>
      Training.heroes.has(k)
    )
  )
  assert(!gear.some((g, i) => (g.mend || g.leech) && Training.limitGear(i, 0)))
}
function trained(id, k, pos, lv = 8, rank = 3) {
  return { ...unit(id, k, pos), level: lv, rank }
}
// 基础回复量、战斗实际施放与面板保持一致。区域技能一次能照顾两名伤兵。
for (const [key, base, enemyBase] of [
  ['hmpr', 180, 90], ['nfsp', 158, 80], ['odoc', 68, 35], ['edoc', 68, 35],
  ['Ekee', 54, 28], ['Hpal', 263, 130], ['Oshd', 218, 110], ['Udea', 240, 120],
]) {
  const caster = trained(1, key, 14)
  const ally = stats(caster)
  assert.equal(ally.healBase, base)
  assert(ally.text.includes(base + ' 点'))
  assert.equal(stats({ ...caster, enemy: true }).healBase, enemyBase)
  const hurt = [8, 9].map((pos, i) => ({ ...trained(i + 2, 'ogru', pos), life: 0.26 }))
  probe([caster, ...hurt], [dummy(101, 15)], () => {
    caster.fight.mp = 100
    return caster.fight.healed > 0
  }, 3)
  assert.equal(caster.fight.healed, base * (['odoc', 'Ekee'].includes(key) ? 2 : 1), key)
}
for (const [id, value] of [[24, 90], [25, 165], [34, 83], [38, 60]]) {
  const bearer = { ...trained(1, 'hrif', 3), items: [id, null, null] }
  assert.equal(stats(bearer).mend, value)
  assert(Training.gearText(id).includes(value + '，'))
  const ally = { ...trained(2, 'ogru', 13), life: 0.52 }
  const target = dummy(101, 15)
  probe([bearer, ally], [target], () => {
    target.fight.stun = 30
    return bearer.fight.healed > 0
  }, 1)
  assert.equal(bearer.fight.healed, value)
}
assert.equal(stats(unit(1, 'hrif', 3, [24, 25, 34])).mend, 165)
// 固定站位，隔离章机制。前两名攻击最高，首名带盾；最后一位远离前三人。
for (const [c, sigil, hit] of [[3, null, 1], [3, 'ember', 0], [4, null, 3], [4, 'rod', 1]]) {
  sim.Adventure.sigil = () => sigil
  const team = [12, 13, 14, 17].map((pos, i) => trained(i + 1, 'hrif', pos))
  const target = dummy(101, 15)
  probe(team, [target], () => {
    target.fight.stun = 30
    for (const o of team) o.fight.stun = 30
    if (c === 3) team[0].fight.shield = 50
    return team[0].fight.now >= 5.9
  }, c)
  assert.equal(team.filter((o) => o.fight.hp < o.fight.max).length, hit)
  if (c === 3) assert.equal(team.filter((o) => o.fight.effects.has('coldFront')).length, hit)
  assert.equal(team.at(-1).fight.hp, team.at(-1).fight.max)
}
delete sim.Adventure.sigil
// 首领半血后，寒潮选四人，落雷沿相邻格命中五名不同的单位。
for (const c of [3, 4]) {
  const team = [12, 13, 14, 15, 16, 17].map((pos, i) => trained(i + 1, 'hrif', pos))
  const boss = { ...dummy(101, 15), boss: true }
  probe(team, [boss], () => {
    boss.fight.raged = true
    boss.fight.stun = 30
    for (const o of team) o.fight.stun = 30
    return team[0].fight.now >= 6.2
  }, c)
  assert.equal(team.filter((o) => o.fight.hp < o.fight.max).length, c === 3 ? 4 : 5)
}
console.log('8 种治疗技能、4 件治疗装备、寒潮护盾与落雷跳跃验证通过')
{
  const shield = trained(1, 'hfoo', 10),
    rifle = trained(2, 'hrif', 16)
  assert.equal(Tactics.guard(rifle, [shield, rifle]), shield)
  shield.pos = 0
  assert.equal(Tactics.guard(rifle, [shield, rifle]), undefined)
  const mage = trained(3, 'Hamg', 15),
    foe = { ...trained(102, 'ndqn', 15), enemy: true }
  assert.equal(Tactics.spell(foe, [shield, mage], [foe], 2, true).kind, '沉默')
  mage.pos = 17
  assert.notEqual(Tactics.spell(foe, [shield, mage], [foe], 2, true)?.o, mage)
  shield.pos = 3
  assert.equal(Tactics.spell(foe, [shield], [foe], 2).kind, '灼魂锁链')
  const scout = trained(4, 'nhea', 15, 3, 1)
  const thief = { ...dummy(103, 15), key: 'nban' }
  assert(Tactics.intent(thief, [scout, mage]).revealed)
  probe([scout, mage], [thief], () => thief.fight.revealed)
  assert(!thief.fight.effects.has('hide'))
  for (const level of [2, 3]) {
    const brute = trained(1, 'ogru', 3, level, 1)
    const victim = dummy(101, 15)
    probe([brute], [victim], () => victim.fight.taken > 0)
    assert.equal(victim.fight.effects.has('control'), level === 3)
  }
}
for (const key of Object.keys(roster)) {
  const u = trained(1, key, 3),
    a = trained(2, 'ogru', 2)
  u.life = 0.42
  a.life = 0.38
  const enemies = [dummy(101, 14), dummy(102, 15)]
  assert(Tactics.profile(u).tag, key)
  probe(
    [u, a],
    enemies,
    () => {
      for (const v of [u, a, ...enemies]) {
        const f = v.fight
        assert(Number.isFinite(f.hp + f.mp + f.atk + f.shield + f.spent) && f.mp >= 0 && f.mp <= 100, key)
      }
      return u.fight.now > 9
    },
    1
  )
}
{
  for (const protectedMage of [false, true]) {
    const a = trained(1, 'Hamg', 3)
    if (protectedMage) a.items[0] = 28
    const demon = { ...dummy(101, 15), key: 'ndqn' }
    let started = false
    probe([a], [demon], () => {
      if (!started) {
        started = true
        a.fight.mp = demon.fight.mp = 100
        a.fight.checkAt = demon.fight.checkAt = 0
      }
      return protectedMage ? !a.fight.ward : a.fight.effects.has('silence') && !a.fight.castingSpell
    })
    assert.equal(a.fight.effects.has('silence'), !protectedMage)
  }
}
console.log('成长、双向选敌、打断与护符回归通过 · 71 种实战')

function journey(f, seed, d, lane, trace = false) {
  const roots = Training.bases(f)
  const pool = {}
  let army = Training.start(f, seed)
  let serial = 10,
    gold = 60,
    attack = 0,
    health = 0,
    shield = 0,
    fallen = 0,
    heroes = 0
  const inventory = [0, 1, 2, 3]
  const rank = Training.rank
  const ranged = (o) => roster[o.key].range > 1
  const count = (k) => army.filter((o) => o.key === k && o.rank === 1).length
  for (let c = 0; c < chapterCount; c++) {
    let sigil
    sim.Adventure.sigil = () => sigil
    const route = Road.build(seed, c)
    let chapterWins = 0
    let n = route[0]
    while (n) {
      const enemy = Training.enemies(n, c, d)
      if (enemy.length) {
        for (let tier = 1; tier <= 2; tier++)
          for (const u of [...army].sort((a, b) => b.xp - a.xp)) {
            if (!army.includes(u) || rank(u) !== tier || !Training.canFuse(u, army)) continue
            const same = [
              u,
              ...army.filter((o) => o !== u && Training.matching(u, o)),
            ].slice(0, Training.required(u))
            assert(Training.merge(u, same))
            army = army.filter((o) => o === u || !same.includes(o))
          }
        army.sort((a, b) => rank(b) - rank(a) || b.life - a.life)
        const tanks = army.filter((o) => !ranged(o)),
          others = army.filter((o) => ranged(o))
        const limit = Road.deploymentLimit(c, chapterWins)
        const team = [...tanks.slice(0, 2), ...others, ...tanks.slice(2)].slice(0, limit)
        let i = 0,
          j = 0,
          reserve = 0
        const frontline = [3, 1, 4, 0, 5, 2, 9, 7, 10, 6],
          rear = [13, 16, 12, 15, 17, 14, 8, 10, 7, 11]
        for (const u of army) {
          u.pos = team.includes(u) ? (ranged(u) ? rear[j++] : frontline[i++]) : --reserve
          u.items = [null, null, null]
        }
        for (const o of team) {
          if (o.life < 0.68 && gold >= triageCost(o)) {
            gold -= triageCost(o)
            restoreLife(o, 0.4)
          }
        }
        for (const item of inventory) {
          const g = gear[item]
          const target = team
            .filter((o) => o.items.includes(null))
            .sort((a, b) => {
              const score = (u) =>
                (
                  item === 0
                    ? roster[u.key].role === '先锋'
                    : g.regen || g.power || g.mana
                      ? !!roster[u.key].cost
                      : g.armor || g.hp
                        ? !ranged(u)
                        : ranged(u)
                )
                  ? 1
                  : 0
              return score(b) - score(a)
            })[0]
          if (target) target.items[target.items.indexOf(null)] = item
        }
        const { won, report } = battle(
          c,
          team,
          enemy,
          health,
          attack,
          shield + (Road.lanes[n.lane]?.shield || 0)
        )
        if (trace)
          console.log(c + 1, n.row + 1, n.kind, report.units.map((o) => o.key + ' ' + o.left).join(' '), gold)
        const size = army.length
        report.victory = won
        if (c === 0) assert(report.units.every((o) => o.healed === 0))
        army = settleWounds(army, report)
        if (won) Training.train(army, pool)
        fallen += size - army.length
        if (!won) return { steps: c * 10 + n.row, fallen, heroes }
        gold += Road.bounty(n)
        shield = 0
        chapterWins++
        if (c === chapterCount - 1 && n.kind === 'boss') break
        const choices = Training.draw(n, army, f, c, heroes)
        const value = (k) =>
          (Training.heroes.has(k) ? 100 : 0) +
          (count(k) >= 2 ? 7 : count(k) === 1 ? 4 : 0) +
          (roots.includes(k) ? 0.5 : 0) +
          army.filter((o) => o.key === k && o.rank === 2).length * 2
        const k = choices.sort((a, b) => value(b) - value(a))[0]
        if (Training.heroes.has(k)) {
          const src = army.find((o) => Training.canLead(o, k))
          assert.ok(src)
          src.trainingKey = Training.keyOf(src)
          src.key = k
          heroes++
        } else {
          if (army.length >= team.length + Road.benchSize) army.pop()
          army.push(Training.student(serial++, k, -1, pool))
        }
      } else if (n.kind === 'camp') {
        if (army.some((o) => o.life < 0.65)) army.forEach((o) => restoreLife(o, 1))
        else if (n.lane === 0 && n.row <= 2)
          inventory.push(
            Road.shuffled(
              lootPool.filter((k) => !inventory.includes(k) && Training.limitGear(k, c)),
              Road.random(n.seed)
            )[0]
          )
        else shield += 180
      } else if (n.kind === 'event') {
        if (c === 0) attack += 10
        if (c === 1) {
          if (gold >= 115) {
            health += 95
            gold -= 115
          } else shield += 220
        }
        if (c === 3) sigil = 'ember'
        if (c === 4) sigil = 'rod'
        if (c === 2) {
          if (gold >= 165) {
            attack += 15
            gold -= 165
          } else health += 60
        }
      } else {
        const k = Road.shuffled(
          lootPool.filter((k) => !inventory.includes(k) && Training.limitGear(k, c)),
          Road.random(n.seed)
        )[0]
        const price = n.kind === 'cache' ? 0 : gear[k].quality === 'legend' ? 150 : 95
        if (gold >= price) {
          gold -= price
          inventory.push(k)
        } else gold += 35
      }
      n = route[n.next.find((i) => route[i].col === lane) ?? n.next[0]]
    }
  }
  return { steps: chapterCount * Road.floors, fallen, heroes }
}
const samples = Number(process.env.SAMPLES || 6)
const progress = new Map()
if (samples > 0)
  for (const f of factions) {
    for (const d of (process.env.LEVELS || '012').split('').map(Number)) {
      const result = Array.from({ length: samples }, (_, i) =>
        journey(f, i + 1, d, i % 3, process.argv.includes('--detail') && i === 0)
      )
      if (!progress.has(d)) progress.set(d, [])
      progress.get(d).push(...result)
      console.log(
        f.name,
        Road.levels[d].name,
        '到达层',
        result.map((x) => x.steps).join('/'),
        '阵亡',
        result.reduce((s, x) => s + x.fallen, 0),
        '晋升',
        result.reduce((s, x) => s + x.heroes, 0)
      )
    }
  }
for (const [level, results] of progress) {
  const reached = Array.from({ length: chapterCount }, (_, c) =>
    results.filter((o) => o.steps >= (c + 1) * Road.floors).length
  )
  console.log(Road.levels[level].name, results.length, '局，按章通过', reached.join(' / '))
}
