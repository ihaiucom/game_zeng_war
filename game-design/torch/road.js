'use strict'
// 地图、驻军、招募分开取样。查看节点或退出游戏不会让奖励改变。
const Road = (() => {
  const levels = [
    { name: '旅人', hp: 0.75, atk: 0.79, loss: 12, note: '初次远征 · 敌人较弱，战败扣 12 生命' },
    { name: '远征', hp: 1, atk: 1, loss: 20, note: '标准挑战 · 战败扣 20 生命' },
    { name: '炼狱', hp: 1.23, atk: 1.19, loss: 28, note: '强敌与精锐 · 战败扣 28 生命' },
  ]
  const types = {
    fight: ['遭遇', 'sword'],
    elite: ['精锐', 'armor'],
    boss: ['首领', 'citadel'],
    camp: ['营地', 'camp'],
    cache: ['宝箱', 'chest'],
    shop: ['行商', 'bag'],
    event: ['奇遇', 'res'],
  }
  const names = [
    [
      '林径伏击',
      '藤桥风声',
      '兽人哨岗',
      '狩猎小径',
      '沉石回廊',
      '断斧营垒',
      '遗迹守卫',
      '长牙隘口',
      '荒林狼王',
      '撼地王座',
    ],
    [
      '月下渡口',
      '银叶密林',
      '潮汐暗礁',
      '水镜迷阵',
      '沉月回廊',
      '观星祭坛',
      '寒潭古道',
      '星井封印',
      '月影猎场',
      '唤潮圣所',
    ],
    [
      '余烬之桥',
      '灰烬军营',
      '灼热峡谷',
      '裂地熔炉',
      '赤铜矿坑',
      '焚铁城墙',
      '亡灵埋骨地',
      '硫火地道',
      '熔铸大厅',
      '熔心之门',
    ],
  ]
  const supplyNames = {
    camp: '篝火营地',
    cache: '封存宝箱',
    shop: '远行商队',
    event: ['林中的契约', '许愿月井', '铸火熔炉'],
  }
  const formations = [
    [
      ['ngnb', 'nwld', 'ngna'],
      ['ogru', 'nban', 'oshm'],
      ['nogr', 'ohun', 'nwld'],
      ['orai', 'ngnb', 'odoc'],
      ['nfrg', 'nwld', 'ngna'],
      ['ogru', 'oshm', 'ohun', 'nban'],
      ['orai', 'ngnb', 'nfrg', 'odoc'],
    ],
    [
      ['esen', 'nhea', 'edry', 'ncfs'],
      ['ntrg', 'esen', 'nnsw', 'nmsc'],
      ['emtg', 'ngna', 'nhea', 'ncfs'],
      ['ntrg', 'nssn', 'edot', 'oshm'],
      ['ncfs', 'nhrw', 'nnsw', 'edry'],
      ['emtg', 'edry', 'esen', 'nhea', 'ncfs'],
      ['nssn', 'ncfs', 'ehpr', 'nmsc', 'ohun'],
    ],
    [
      ['uabo', 'ugho', 'nsth', 'unec', 'nfel'],
      ['nogr', 'ucry', 'nfel', 'ndqn', 'oshm'],
      ['ugar', 'orai', 'uske', 'odoc', 'ugho'],
      ['uabo', 'ninf', 'umtw', 'unec', 'nfel'],
      ['otau', 'ugho', 'ndqn', 'uban', 'uske'],
      ['ninf', 'nsth', 'otau', 'ucry', 'ohun'],
      ['uabo', 'nfel', 'umtw', 'edot', 'oshm'],
    ],
  ]
  const bosses = [
    ['Otch', 'nfrg', 'oshm', 'ngna'],
    ['Ekee', 'nsgb', 'nssn', 'nhea', 'nnsw', 'ncfs'],
    ['nggr', 'Ulic', 'nba2', 'nfel', 'ndqn', 'nsth'],
  ]
  const leaders = [
    ['nowb', 'otau', 'otbk'],
    ['Ewar', 'Emoo', 'Edem'],
    ['Udre', 'Ucrl', 'Udea'],
  ]
  const coins = { fight: 45, elite: 90, boss: 115 }
  const shape = [
    ['fight'],
    ['camp', 'fight'],
    ['fight', 'elite'],
    ['cache', 'event', 'shop'],
    ['fight', 'elite'],
    ['fight'],
    ['shop', 'elite', 'camp'],
    ['elite', 'fight'],
    ['event', 'camp'],
    ['boss'],
  ]
  function random(seed) {
    let s = seed >>> 0
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0
      return s / 4294967296
    }
  }
  function shuffled(items, r) {
    const a = items.slice()
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }
  function build(seed, c) {
    const r = random(seed + 39713 * (c + 1)),
      nodes = []
    const queue = shuffled([0, 1, 2, 3, 4, 5, 6], r)
    let prev = []
    shape.forEach((kinds, row) => {
      const q = kinds.length
      const line = shuffled(kinds, r).map((kind, col) => {
        const x =
          (q === 1 ? 50 : q === 2 ? 24 + 52 * col : 16 + 34 * col) + (q === 1 ? 0 : Math.round(8 * r() - 4))
        const name = kind === 'event' ? supplyNames.event[c] : supplyNames[kind] || names[c][row]
        const formation = row === 0 && !c ? 0 : queue[(row + col) % queue.length]
        const n = {
          id: nodes.length,
          x,
          row,
          col,
          kind,
          name,
          formation,
          next: [],
          seed: Math.floor(r() * 4294967296),
        }
        nodes.push(n)
        return n
      })
      for (const a of prev)
        for (const b of line) if (prev.length === 1 || q === 1 || Math.abs(a.x - b.x) < 39) a.next.push(b.id)
      if (q === 2 && prev.length === 2) {
        const branch = r() < 0.5 ? 0 : 1
        prev[branch].next.push(line[1 - branch].id)
      }
      prev = line
    })
    return nodes
  }
  function enemies(node, c, difficulty) {
    const r = random(node.seed),
      { kind, row, formation } = node
    if (!coins[kind]) return []
    const boss = kind === 'boss',
      elite = kind === 'elite',
      d = levels[difficulty]
    const keys = (boss ? bosses[c] : formations[c][formation]).slice()
    if (elite) {
      const leader = leaders[c][Math.floor(r() * 3)]
      if (c === 0 && keys.length < 4 && row > 3) keys.unshift(leader)
      else keys[0] = leader
      if (c === 1 && keys.length === 4) keys.push(keys.includes('nmsc') ? 'nhea' : 'nmsc')
      if (c === 2 && row >= 6) keys.push(keys.includes('nfel') ? 'unec' : 'nfel')
    }
    const mirror = r() < 0.5
    const front = [15, 13, 17, 9, 11, 7],
      back = [7, 10, 5, 0, 3, 8]
    const taken = new Set()
    const inventory = shuffled(
      [
        [9, 10, 11, 12, 37],
        [9, 11, 12, 37, 38, 39],
        [9, 11, 12, 13, 38, 39, 40, 41],
      ][c],
      r
    )
    if (boss || elite) {
      const relic = [37, 38, 40][c]
      inventory.splice(inventory.indexOf(relic), 1)
      inventory.unshift(relic)
    }
    return keys.map((key, i) => {
      const ranged = roster[key].range > 1
      const cells = ranged ? back : front
      const p = cells.find((p) => !taken.has(p))
      taken.add(p)
      const pos = mirror ? p + 5 - 2 * (p % 6) : p
      const level = 1 + c * 2 + Math.floor(row / 4) + (!i && (elite || boss) ? 1 : 0)
      const items = i < 1 + c + Number(elite || boss) && inventory.length ? [inventory.shift()] : []
      if (!i && boss) items.push(14)
      const rising = [0, 0.23, 0.39][c] + (elite ? 0.21 : 0) + (boss && c === 1 ? 0.08 : 0)
      const pressure = (boss && c === 2 ? 1.01 : 1 + rising) * (difficulty === 2 && row > 1 ? 1.1 : 1)
      const factor = (1 + row * 0.026 + c * 0.08) * (i === 0 && boss ? 1.36 : 1) * pressure
      return {
        ...unit(100 + i, key, pos, items, true),
        level,
        lifeScale: factor * d.hp,
        attackScale: (1 + row * 0.012 + c * 0.045) * Math.sqrt(pressure) * d.atk,
        leader: i === 0 && (boss || elite),
      }
    })
  }
  function offers(node, team, army, c) {
    const r = random(node.seed ^ 0x7fa171),
      cards = []
    function pick(pool) {
      const keys = [...new Set(pool)].filter((k) => !cards.includes(k))
      if (keys.length) cards.push(keys[Math.floor(r() * keys.length)])
    }
    const owned = team.map((u) => u.key)
    const roots = army.lines.map((l) => l[0]),
      advanced = army.lines.flatMap((l) => l.slice(1, 3))
    const bases = owned.filter((k) => roster[k].next)
    const pairs = bases.filter((k) => owned.filter((t) => t === k).length === 2)
    pick(pairs.length ? pairs : bases.length ? bases : roots)
    const heroes = team
      .filter((u) => u.pos >= 0)
      .map((u) => roster[u.key].hero)
      .filter(Boolean)
    const fresh = heroes.filter((k) => !owned.includes(k))
    if (heroes.length) pick(fresh.length ? fresh : heroes)
    else {
      const paths = advanced.filter((k) => !owned.includes(roster[k].hero) && !owned.includes(k))
      pick(paths.length ? paths : advanced)
    }
    const rare = c === 2 || node.kind !== 'fight' || r() < 0.2 + c * 0.18
    const allies = shuffled(
      factions.filter((a) => a !== army),
      r
    )[0].lines
    const candidates = rare ? allies.flatMap((l) => l.slice(1, 3)) : [...roots, ...allies.map((l) => l[0])]
    const distinct = candidates.filter((k) => !owned.includes(k))
    pick(distinct.length ? distinct : candidates)
    if (cards.length < 3) pick([...roots, ...advanced])
    return shuffled(cards, r)
  }
  // 图鉴和地图预览复用战斗的阵型生成器，展示标准难度的实际配装样本。
  function catalog(c) {
    const units = [],
      seen = new Set()
    function group(kind, row, formation, seed) {
      for (const u of enemies({ kind, row, formation, seed }, c, 1)) {
        const label = u.key + '-' + (u.leader ? kind : 'fight')
        if (seen.has(label)) continue
        seen.add(label)
        units.push({ ...u, kind: u.leader ? kind : 'fight', row })
      }
    }
    group('boss', 9, 0, 9824)
    for (let i = 0; i < 3; i++) group('elite', 7, i, 100 + i * 850)
    for (let i = 0; i < formations[c].length; i++) group('fight', [0, 1, 2, 4, 5, 6, 7][i], i, 71 * i + 13)
    return units
  }
  return { catalog, build, enemies, offers, shuffled, random, types, coins, levels, floors: shape.length }
})()
