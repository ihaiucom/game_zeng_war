'use strict'
// 地图、驻军、招募分开取样。查看节点或退出游戏不会让奖励改变。
const Road = (() => {
  const levels = [
    { name: '旅人', hp: 0.65, atk: 0.67, loss: 12, note: '初次远征 · 敌人较弱，战败扣 12 生命' },
    { name: '远征', hp: 0.76, atk: 0.77, loss: 20, note: '标准挑战 · 战败扣 20 生命' },
    { name: '炼狱', hp: 0.86, atk: 0.85, loss: 28, note: '强敌与精锐 · 战败扣 28 生命' },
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
    ['雪线哨岗', '断索冰桥', '冻湖栈道', '埋骨冰窟', '寒鸦长阶', '白霜回廊', '冰缚祭坛', '凛风圣所', '龙眠冰壁', '霜冠之门'],
    ['天际渡口', '浮岛长桥', '引雷尖塔', '群星廊桥', '落日祭场', '风眼高台', '云端舰港', '观星长阶', '日蚀之环', '天穹星盘'],
  ]
  const supplyNames = {
    camp: '篝火营地',
    cache: '封存宝箱',
    shop: '远行商队',
    event: ['林中的契约', '许愿月井', '铸火熔炉', '霜火余烬', '避雷星石'],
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
    [
      ['uske', 'ntrg', 'hsor', 'nnsw', 'ucry'],
      ['hkni', 'nfrg', 'ufro', 'nhea', 'hsor'],
      ['emtg', 'uske', 'nnsw', 'nhrw', 'hmtm'],
      ['nsgb', 'ogru', 'ucry', 'ufro', 'uban'],
      ['ntrg', 'hspt', 'ngna', 'nnsw', 'hsor'],
      ['hkni', 'uske', 'hsor', 'edry', 'ufro'],
      ['nowb', 'ncfs', 'nnsw', 'ucry', 'nhea', 'hmpr'],
    ],
    [
      ['hspt', 'esen', 'hgry', 'oshm', 'nhea'],
      ['hkni', 'ogru', 'hdhw', 'ehpr', 'edot'],
      ['otau', 'orai', 'hgry', 'owyv', 'oshm'],
      ['emtg', 'nssn', 'nhrw', 'hmtm', 'hdhw'],
      ['hspt', 'hkni', 'hgry', 'edry', 'ospw'],
      ['nba2', 'nfel', 'owyv', 'ndqn', 'ehpr'],
      ['orai', 'ntrg', 'hdhw', 'hgry', 'oshm', 'nhea'],
    ],
  ]
  const bosses = [
    ['Otch', 'nfrg', 'oshm', 'ngna'],
    ['Ekee', 'nsgb', 'nssn', 'nhea', 'nnsw', 'ncfs'],
    ['nggr', 'Ulic', 'nba2', 'nfel', 'ndqn', 'nsth'],
    ['ufro', 'Ulic', 'nsgb', 'nnsw', 'ucry', 'uske'],
    ['Ofar', 'Hmkg', 'hgry', 'hspt', 'oshm', 'hdhw'],
  ]
  const leaders = [
    ['nowb', 'otau', 'otbk'],
    ['Ewar', 'Emoo', 'Edem'],
    ['Udre', 'Ucrl', 'Udea'],
    ['Hamg', 'Ulic', 'Hmkg'],
    ['Emoo', 'Obla', 'Hblm'],
  ]
  const coins = { fight: 45, elite: 90, boss: 115 }
  // 只按本章胜场解锁，前两章首领各提供下一章的起始编制。
  const benchSize = 8
  const deployment = [
    { start: 3, wins: [1, 4] },
    { start: 6, wins: [4] },
    { start: 8, wins: [2, 4] },
    { start: 10, wins: [] },
    { start: 10, wins: [] },
  ]
  function deploymentLimit(c, wins, clearedBoss = false) {
    if (clearedBoss && deployment[c + 1]) return deployment[c + 1].start
    const rule = deployment[c]
    return rule.start + rule.wins.filter((n) => wins >= n).length
  }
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
  function legacy(seed, c) {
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
  // 三条纵向路线在岔口允许换道。营火、商队和精锐有独立的分布约束。
  const lanes = [
    { name: '守望道', note: '两处营地 · 每战护盾 +60', shield: 60 },
    { name: '商旅道', note: '行商与宝箱 · 胜利多得 20 金' },
    { name: '征伐道', note: '连战精锐 · 敌攻 +8% · 多得 35 金' },
  ]
  const bossTips = [
    '酋长半血咆哮，全军攻速提高 35%，持续 5 秒',
    '守护者半血为存活敌人施加 160 护盾',
    '巨像半血后，熔火脉冲改为每 2 秒灼烧 58 点',
    '冰霜巨龙半血后，寒潮每次锁定 4 人。护盾可挡住寒潮',
    '先知半血后，落雷最多连击 5 人。分散到 1.6 格外可截断闪电',
  ]
  function build(seed, c, old = false) {
    if (old) return legacy(seed, c)
    const rand = random(seed + 39713 * (c + 1))
    const paths = [
      { 2: 'camp', [rand() < 0.5 ? 4 : 5]: 'event', 8: 'camp' },
      { [rand() < 0.5 ? 2 : 3]: 'shop', 5: 'elite', 6: 'cache' },
      { [rand() < 0.5 ? 2 : 3]: 'elite', 4: rand() < 0.5 ? 'cache' : 'shop', 6: 'elite', 8: 'elite' },
    ]
    // 冰原提前开放营地，天穹把避雷星石放在第一处换道口，三条路都能抵达。
    if (c === 3) paths[0] = { 1: 'camp', 4: 'event', 8: 'camp' }
    if (c === 4) {
      paths[0] = { 2: 'camp', 8: 'camp' }
      paths[1][4] = 'event'
    }
    const nodes = [],
      order = shuffled([0, 1, 2, 3, 4, 5, 6], rand)
    let prev = []
    for (let row = 0; row < 10; row++) {
      const line = (row === 0 || row === 9 ? [-1] : [0, 1, 2]).map((col) => {
        const kind = row === 9 ? 'boss' : paths[col]?.[row] || 'fight'
        const n = {
          id: nodes.length,
          row,
          col,
          lane: col,
          kind,
          x: col < 0 ? 50 : 17 + 33 * col + Math.round(rand() * 5 - 2.5),
          name: kind === 'event' ? supplyNames.event[c] : supplyNames[kind] || names[c][row],
          formation: row === 0 ? (c ? order[0] : 0) : order[(row + col * 2) % order.length],
          next: [],
          seed: Math.floor(rand() * 4294967296),
        }
        nodes.push(n)
        return n
      })
      for (const a of prev)
        for (const b of line) {
          if (
            a.col < 0 ||
            b.col < 0 ||
            a.col === b.col ||
            (row === 4 && a.col !== 1 && b.col === 1) ||
            (row === 5 && a.col === 1) ||
            (row === 7 && a.col !== 1 && b.col === 1) ||
            (row === 8 && a.col === 1)
          )
            a.next.push(b.id)
        }
      prev = line
    }
    return nodes
  }
  function bounty(n) {
    return coins[n.kind] ? coins[n.kind] + (n.lane === 1 ? 20 : n.lane === 2 ? 35 : 0) : 0
  }
  // 护卫主要补足普通前排和远程输出，硬控、范围爆发、治疗仍由核心阵容承担。
  const guards = [
    ['ngnb', 'ngna', 'nwld', 'nban', 'ohun'],
    ['ncfs', 'nhea', 'esen', 'edry', 'ngna', 'ntrg', 'ohun'],
    ['uske', 'ugho', 'ugar', 'ohun', 'unec', 'edot', 'nfel', 'ogru'],
    ['uske', 'nwld', 'ngna', 'ncfs', 'ohun', 'ugho', 'esen', 'nhea', 'ogru', 'edry'],
    ['esen', 'ohun', 'nhea', 'edry', 'ogru', 'hfoo', 'ngna', 'edot', 'ugho', 'hrif', 'uske'],
  ]
  const bossGuards = [
    ['ngnb'],
    ['esen', 'edry'],
    ['uske', 'ugho', 'ugar', 'ohun', 'unec', 'uske'],
    ['ntrg', 'ngna', 'ogru', 'nhea', 'ncfs', 'ohun'],
    ['hkni', 'esen', 'nhea', 'ogru', 'edry', 'owyv'],
  ]
  // 各章第 1～10 层的驻军强度。生命按系数增长，攻击取平方根，避免多人集火瞬杀。
  // 第一战保留整队空间。第 10 层另有首领生命加成、专属装备和护卫。
  const wavePressure = [
    [0.9, 1.14, 1.24, 1.31, 1.36, 1.42, 1.46, 1.53, 1.58, 1.45],
    [1.09, 1.15, 1.19, 1.22, 1.27, 1.31, 1.35, 1.4, 1.42, 1.31],
    [1.22, 1.28, 1.34, 1.41, 1.44, 1.47, 1.49, 1.52, 1.57, 1.42],
    [1.29, 1.33, 1.37, 1.4, 1.44, 1.47, 1.5, 1.54, 1.58, 1.49],
    [1.31, 1.35, 1.4, 1.44, 1.48, 1.51, 1.55, 1.59, 1.64, 1.56],
  ]
  // 每行是一章，列为第 1～9 层。第 10 层使用独立的首领编队。
  const waveSize = {
    fight: [
      [3, 3, 3, 3, 4, 4, 4, 5, 5],
      [5, 5, 5, 6, 6, 6, 6, 7, 7],
      [7, 7, 7, 8, 8, 8, 9, 9, 9],
      [8, 8, 8, 9, 9, 9, 9, 10, 10],
      [9, 9, 9, 9, 10, 10, 10, 10, 11],
    ],
    elite: [
      [4, 4, 4, 4, 4, 4, 5, 5, 5],
      [6, 6, 6, 6, 6, 7, 7, 8, 8],
      [9, 9, 9, 9, 9, 9, 10, 10, 10],
      [9, 9, 9, 9, 10, 10, 10, 10, 11],
      [10, 10, 10, 10, 10, 10, 11, 11, 11],
    ],
  }
  function reinforce(keys, node, c, difficulty) {
    const { kind, row, formation } = node
    if (kind === 'boss') {
      const squad = bossGuards[c]
      keys.push(...(c >= 2 ? squad.slice(0, 4 + difficulty) : squad))
      return
    }
    const count = waveSize[kind][c][Math.min(row, 8)]
    const pool = guards[c]
    for (let i = 0; i < pool.length && keys.length < count; i++) {
      const key = pool[(formation + row + i) % pool.length]
      if (!keys.includes(key)) keys.push(key)
    }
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
    }
    if (c === 0 && !boss && !elite && row <= 3) keys.length = 3
    const coreSize = keys.length
    reinforce(keys, node, c, difficulty)
    const mirror = r() < 0.5
    // 两个优先队列都覆盖半场全部 18 格，远近战人数不均时可自然溢出到中排。
    const front = [15, 13, 17, 12, 8, 10, 9, 6, 16, 14, 7, 11, 3, 1, 5, 0, 4, 2],
      back = keys.length < 7
        ? [7, 10, 5, 0, 3, 8, 1, 4, 2, 6, 9, 11, 13, 16, 15, 12, 17, 14]
        : [6, 11, 1, 4, 3, 0, 7, 9, 2, 5, 8, 10, 13, 16, 15, 12, 17, 14]
    const taken = new Set()
    const inventory = shuffled(
      [
        [9, 10, 11, 12, 37],
        [9, 11, 12, 37, 38, 39],
        [9, 11, 12, 13, 38, 39, 40, 41],
        [9, 11, 12, 37, 38, 39, 41],
        [9, 10, 11, 12, 13, 37, 39, 40, 41],
      ][c],
      r
    )
    if (boss || elite) {
      const relic = [37, 38, 40, 39, 41][c]
      inventory.splice(inventory.indexOf(relic), 1)
      inventory.unshift(relic)
    }
    const pressure = wavePressure[c][row] * (elite ? (c === 0 && row >= 4 ? 1.17 : 1.12) : 1)
    const attackScale =
      (0.87 + row * 0.016 + c * 0.021) * Math.sqrt(pressure) * d.atk * (node.lane === 2 ? 1.08 : 1)
    return keys.map((key, i) => {
      const ranged = roster[key].range > 1
      const cells = ranged ? back : front
      const p = cells.find((p) => !taken.has(p))
      taken.add(p)
      const pos = mirror ? p + 5 - 2 * (p % 6) : p
      const level = Math.min(10, 1 + c * 2 + Math.floor(row / 4) + (!i && (elite || boss) ? 1 : 0))
      const items = i < 1 + c + Number(elite || boss) && inventory.length ? [inventory.shift()] : []
      if (!i && boss) items.push(14)
      const factor = pressure * (boss && i === 0 ? 1.4 : 1)
      return {
        ...unit(100 + i, key, pos, items, true),
        level,
        guard: i >= coreSize,
        lifeScale: factor * d.hp,
        attackScale,
        leader: i === 0 && (boss || elite),
        boss: i === 0 && boss,
      }
    })
  }
  function canPromote(u) {
    return u.pos >= 0 && !!roster[u.key].hero && (u.merit || 0) >= 4
  }
  function offers(node, team, army) {
    const r = random(node.seed ^ 0x7fa171),
      cards = []
    function pick(pool) {
      const keys = [...new Set(pool)].filter((k) => !cards.includes(k))
      if (keys.length) cards.push(keys[Math.floor(r() * keys.length)])
    }
    const owned = team.map((u) => u.key)
    const roots = army.lines.map((l) => l[0])
    const pool = factions.flatMap((f) => f.lines.map((l) => l[0]))
    const elite = node.kind === 'elite',
      boss = node.kind === 'boss'
    const heroes = team
      .filter((u) => canPromote(u) && !owned.includes(roster[u.key].hero))
      .map((u) => roster[u.key].hero)
    // 至少一个本族选项，其他位置从全族随机抽取。已有对子不改变抽取概率。
    pick(roots)
    pick(pool.filter((k) => !roots.includes(k)))
    if (heroes.length && (boss || (elite && r() < 0.4))) pick(heroes)
    if (cards.length < 3) pick(pool)
    return shuffled(cards, r)
  }
  // 图鉴和地图预览复用战斗的阵型生成器，展示标准难度的实际配装样本。
  function catalog(c, spawn = enemies) {
    const units = [],
      seen = new Set()
    function group(kind, row, formation, seed) {
      for (const u of spawn({ kind, row, formation, seed }, c, 1)) {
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
  return {
    benchSize,
    deploymentLimit,
    catalog,
    build,
    enemies,
    offers,
    bounty,
    canPromote,
    lanes,
    bossTips,
    shuffled,
    random,
    types,
    coins,
    levels,
    floors: shape.length,
  }
})()
