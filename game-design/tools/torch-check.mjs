// 使用游戏自身的战斗时钟与伤害结算。无图形环境中只替换浏览器显示、音频和调度。
import fs from 'node:fs'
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
for (const script of ['roster', 'factions', 'road']) vm.runInContext(source(script), sim)
sim.WarFX.weapons = vm.runInContext('(()=>{' + source('warfx') + '\nreturn WarFX.weapons})()', sim)
vm.runInContext(
  `let party,foes,mode,pick,chapter,advance=false,runToken=0
const boon=()=>shield
const title=u=>roster[u.key].name
const deployed=()=>party.filter(u=>u.pos>=0)
const wearer=i=>party.find(u=>u.items.includes(i))
function cancelBattle(){runToken++;mode='prep'}
` + source('skirmish').split('Adventure.boot()')[0],
  sim
)
const { factions, Road, roster, gear, unit, lootPool } = vm.runInContext(
  '({factions,Road,roster,gear,unit,lootPool})',
  sim
)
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
const coverage = new Set(),
  players = new Set()
for (let c = 0; c < 3; c++) {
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
        assert(Number.isInteger(u.pos) && u.pos < 18)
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
for (const f of factions) {
  const slots = [3, 13, 16, 1, 10, 5]
  let totals = []
  for (const d of [0, 1, 2]) {
    const counts = [0, 0, 0],
      attempts = [0, 0, 0]
    for (let seed = 1; seed <= 4; seed++) {
      const squad = f.lines.map((row, i) =>
        unit(i + 1, i === 0 ? row[1] : row[0], slots[i], i === 0 ? [0, 1] : [i + 1])
      )
      let h = 0,
        a = 0,
        shield = 0,
        wins = 0
      const inventory = Road.shuffled(
        lootPool.filter((i) => i >= 4),
        Road.random(seed)
      )
      for (let chapter = 0; chapter < 3; chapter++) {
        const route = Road.build(seed, chapter)
        let n = route[0]
        while (n) {
          const enemy = Road.enemies(n, chapter, d)
          if (enemy.length) {
            const result = battle(chapter, squad, enemy, h, a, shield)
            attempts[chapter]++
            if (result.won) counts[chapter]++
            if (process.argv.includes('--detail') && d === 1 && !result.won)
              console.log(f.name, seed, n.name, n.kind, result.report.duration)
            shield = 0
            const choices = Road.offers(n, squad, f, chapter)
            assert.equal(new Set(choices).size, 3)
            const promotion = choices.find((k) => roster[k].stars === 3)
            const recruit = choices.find((k) => roster[k].stars === 2)
            const limit = 3 + [1, 4, 9].filter((milestone) => milestone <= ++wins).length
            const weak = squad.find((u) => roster[u.key].stars === 1)
            if (promotion) squad.find((u) => roster[u.key].hero === promotion).key = promotion
            else if (squad.length < limit)
              squad.push(unit(10 + wins, recruit || choices[0], slots[squad.length]))
            else if (weak && recruit) weak.key = recruit
            if (squad.length < limit) squad.push(unit(30 + wins, f.lines[1][0], slots[squad.length]))
          } else if (n.kind === 'camp') shield += 180
          else if (n.kind === 'event') {
            if (chapter === 1) h += 95
            else a += 10
          } else {
            const target = squad.find((u) => u.items.includes(null))
            if (target) target.items[target.items.indexOf(null)] = inventory.shift()
          }
          n = route[n.next[seed % n.next.length]]
        }
      }
    }
    totals.push(counts.map((v, i) => v + '/' + attempts[i]).join(' '))
  }
  console.log(f.name, '旅人 / 远征 / 炼狱 各章模拟胜场', totals)
}
