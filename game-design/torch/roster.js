'use strict'
// 战役与图鉴共用基础属性和装备数据。
// 两军各占三排，格号从各自区域的左上角开始。坐标为战场宽高的百分比。
const board = { columns: 6, rows: 3, left: 4.4, top: 8.2, stepX: 15.2, stepY: 14.8 }
const halfSize = board.columns * board.rows
function cellCenter(index) {
  return {
    x: board.left + ((index % board.columns) + 0.5) * board.stepX,
    y: board.top + (Math.floor(index / board.columns) + 0.5) * board.stepY,
  }
}
function point(u) {
  return cellCenter(u.pos + (u.enemy ? 0 : halfSize))
}
function cellDistance(a, b) {
  return Math.hypot((a.x - b.x) / board.stepX, (a.y - b.y) / board.stepY)
}
function attackRange(unit, attacks = 0) {
  return unit.key === 'hkni' && attacks === 0 ? 2 : unit.range
}
// 图鉴和战场按同一个命中时刻采样。水平位移按格，离地高度按近处屏宽。
const meleeHit = 0.38
const whirlwind = { interval: 0.36, hits: 3, duration: 1.1 }
const venomSeconds = 3
const springWaves = [0, 0.65, 1.3]
const stoneSeconds = 2.4
function stonePose(age) {
  const edge = Math.max(0, Math.min(age, stoneSeconds - age))
  return { progress: Math.min(1, edge / 0.44), stone: Math.min(1, Math.max(0, (edge - 0.3) / 0.22)) }
}
function spinPhase(age, clip) {
  // 高清动作包含两段旋转，经典模型为一段。
  return age / (whirlwind.interval * Math.max(1, Math.round(clip.duration / 433)))
}
const knockups = {
  hkni: { air: 0.64, height: 0.12, push: 0.48, tilt: 0.51, stun: 1, icon: 'Ahsb', art: 'daze' },
  Hmkg: { air: 0.52, height: 0.103, push: 0, tilt: 0.26, stun: 0.6, icon: 'AHtc', art: 'clapTarget' },
  Ucrl: {
    air: 1,
    height: 0.145,
    push: 0,
    tilt: 0.37,
    stun: 1.1,
    icon: 'AUim',
    art: 'impaleStun',
    delay: 0.13,
  },
}
const stunArt = new Set(['daze', 'clapTarget', 'impaleStun'])
function flightPose(skill, age) {
  const p = Math.min(1, Math.max(0, age / skill.air))
  const up = 4 * p * (1 - p)
  return { lift: skill.height * up, push: skill.push * p * (2 - p), lean: skill.tilt * up, p }
}
function inReach(a, b, range) {
  // 百分比坐标转回格距时容忍相邻格的浮点误差。
  return cellDistance(a, b) <= range + 1e-8
}

// 敌军编队依次填写兵种、列、排。0 为最后排，2 为面向我方的前排。
const chapters = [
  {
    id: 'forest',
    title: '翡翠王庭',
    place: '石阶伏击',
    num: '一',
    modifier: '狼群突袭',
    desc: '豺狼弩手会穿透护甲。前排先接敌，后排集中火力。',
    units: [
      ['nogr', 3, 1],
      ['nwld', 1, 2],
      ['nwld', 4, 2],
    ],
  },
  {
    id: 'moon',
    title: '月汐神殿',
    place: '银潮祭坛',
    num: '二',
    modifier: '月泉回响',
    desc: '每 3 秒，双方生命低于 70% 的单位回复 3% 最大生命。',
    units: [
      ['ohun', 1, 1],
      ['ohun', 4, 1],
      ['nogr', 3, 2],
      ['nwld', 0, 2],
      ['nwld', 5, 2],
    ],
  },
  {
    id: 'lava',
    title: '烬铁要塞',
    place: '熔心之门',
    num: '三',
    modifier: '熔火脉冲',
    desc: '每 3 秒灼烧我方全体 38 点。熔心巨像半血后改为每 2 秒 58 点。',
    units: [
      ['nggr', 2, 1],
      ['ohun', 0, 1],
      ['ohun', 5, 1],
      ['nogr', 1, 2],
      ['nogr', 4, 2],
    ],
  },
  {
    id: 'frost',
    title: '霜脊圣堂',
    place: '霜冠之门',
    num: '四',
    modifier: '极寒侵袭',
    counter: '给高攻单位配护盾',
    desc: '每 5 秒寒潮袭击攻击最高的 2 人，造成 65 点法术伤害，攻速降低 35% 持续 2.5 秒。护盾可完全抵挡。',
    units: [['ufro', 2, 0], ['hsor', 4, 1], ['nnsw', 1, 1], ['uske', 1, 2], ['ntrg', 4, 2]],
  },
  {
    id: 'storm',
    title: '雷暴天穹',
    place: '天穹星盘',
    num: '五',
    modifier: '连锁落雷',
    counter: '高魔法单位分散站位',
    desc: '每 5 秒落雷锁定当前魔法最高者，向 1.6 格内跳跃，最多击中 3 人，每人受到 100 点法术伤害。分散站位可截断闪电。',
    units: [['Ofar', 2, 0], ['hgry', 4, 1], ['oshm', 1, 1], ['hspt', 1, 2], ['hkni', 4, 2]],
  },
]
const types = {
  // 名称、定位、生命、攻击、护甲、魔抗、射程、技能图标、技能名、技能效果、升星分支
  hfoo: ['盾卫', '先锋', 550, 42, 18, 8, 1, 12, '坚盾', '首次接敌时，获得 140 点护盾。', ['hkni', 'hsor']],
  hkni: [
    '白银重骑',
    '先锋',
    960,
    81,
    32,
    16,
    1,
    9,
    '破阵冲锋',
    '冲锋射程 2 格。首击对最近的敌人造成 3 倍伤害并撞飞，落地后眩晕 1 秒。',
  ],
  hsor: [
    '寒霜女巫',
    '远攻',
    620,
    106,
    10,
    28,
    3,
    5,
    '霜雪风暴',
    '每第 3 次攻击冰封全体敌人 1 秒，造成 1.6 倍法术伤害。',
  ],
  hrif: [
    '火枪手',
    '远攻',
    390,
    73,
    8,
    6,
    3,
    16,
    '穿甲弹',
    '每第 3 发子弹无视护甲，造成 2 倍伤害。',
    ['nhea', 'nhrw'],
  ],
  nhea: [
    '逐风游侠',
    '远攻',
    605,
    112,
    15,
    14,
    4,
    45,
    '逐风箭',
    '每次攻击向射程内的另一名敌人补射一箭，造成 65% 伤害。',
  ],
  nhrw: [
    '风翼女妖',
    '远攻',
    679,
    92,
    14,
    24,
    3,
    6,
    '雷鸣',
    '每第 2 次攻击释放闪电，对所有敌人造成等同攻击力的法术伤害。',
  ],
  hmpr: [
    '晨光祭司',
    '支援',
    415,
    46,
    6,
    19,
    3,
    14,
    '晨光',
    '每第 2 次攻击为生命比例最低的队友恢复 125 点生命。',
    ['nfsp', 'hsor'],
  ],
  nfsp: ['林地贤者', '支援', 750, 78, 18, 30, 3, 8, '繁花', '每第 2 次攻击为我方全体恢复 105 点生命。'],
  nwld: ['暮狼', '突袭', 310, 46, 5, 5, 1, 30, '裂爪', '首次扑击造成 1.5 倍物理伤害。'],
  nogr: ['食人魔', '重甲', 860, 66, 21, 7, 1, 10, '碎岩', '每第 3 次挥棒对近处敌人造成 1.5 倍伤害。'],
  ohun: ['投矛手', '远攻', 405, 60, 7, 10, 3, 31, '毒矛', '每第 3 支长矛附加 45 点法术伤害。'],
  nggr: [
    '熔心巨像',
    '首领',
    1470,
    82,
    32,
    22,
    1,
    42,
    '烈焰震地',
    '每第 3 次攻击对所有敌人额外造成 65 点法术伤害。',
  ],
}
const roster = Object.fromEntries(
  Object.entries(types).map(([key, [name, role, hp, atk, armor, res, range, icon, skill, text, next]]) => [
    key,
    { key, name, role, hp, atk, armor, res, range, icon, skill, text, next, stars: next ? 1 : 2 },
  ])
)
const gear = [
  {
    name: '远征火炬',
    icon: 4,
    quality: 'legend',
    hp: 80,
    text: '开战时根据持有者的职责点燃火炬。放在候补或背包时不生效。',
  },
  {
    name: '铁壁圆盾',
    icon: 22,
    quality: 'rare',
    armor: 14,
    hp: 120,
    text: '物理伤害会被护甲抵消一部分。适合放在最前排的单位。',
  },
  {
    name: '逐风长靴',
    icon: 28,
    quality: 'epic',
    atk: 18,
    res: 12,
    text: '提升攻击和魔法抗性。适合需要持续输出的远程单位。',
  },
  {
    name: '月泉法杖',
    icon: 18,
    quality: 'rare',
    mana: 16,
    regen: 4,
    hp: 45,
    text: '让施法单位更早释放技能，持续恢复魔法。普攻被动不耗蓝。',
  },
  {
    name: '烈阳之刃',
    icon: 32,
    quality: 'legend',
    atk: 42,
    text: '大幅提升攻击。对攻击倍率高的单位尤其有效。',
  },
  {
    name: '紫晶指环',
    icon: 25,
    quality: 'epic',
    hp: 160,
    res: 15,
    text: '增加生命和魔抗，适合抵挡敌方法术。',
  },
  {
    name: '守夜战盔',
    icon: 34,
    quality: 'rare',
    hp: 110,
    armor: 10,
    text: '增加生命和护甲，适合承担近战伤害。',
  },
  {
    name: '星辉魔杖',
    icon: 19,
    quality: 'epic',
    power: 32,
    regen: 3,
    res: 14,
    text: '提高耗蓝技能的伤害、治疗与护盾，固定控制时间不变。',
  },
  {
    name: '霜心宝石',
    icon: 38,
    quality: 'rare',
    hp: 130,
    mana: 32,
    text: '提高生命和初始魔法，适合需要抢先施法的单位。',
  },
  {
    name: '裂山战锤',
    icon: 41,
    quality: 'rare',
    atk: 15,
    text: '每次挥击的基础攻击提高，重击也会变得更强。',
  },
  { name: '荒狼利爪', icon: 30, quality: 'rare', atk: 8, text: '增强扑击伤害。护甲可以减轻爪击。' },
  { name: '兽骨坠饰', icon: 26, quality: 'epic', hp: 100, res: 8, text: '额外生命与魔抗可抵挡法术攻击。' },
  { name: '铁棘长矛', icon: 31, quality: 'epic', atk: 13, text: '提高攻击，投矛的毒伤保持不变。' },
  {
    name: '熔岩拳套',
    icon: 40,
    quality: 'legend',
    atk: 21,
    armor: 12,
    text: '巨像的铁拳能承受更多物理伤害。',
  },
  { name: '红玉束带', icon: 33, quality: 'epic', hp: 180, text: '强化首领的生命上限。' },
]
// 第四列是常驻属性和触发参数。面板与实战从同一条配置读取。
const relics = [
  ['寒狱长剑', 46, 'legend', { atk: 32, slow: 0.85 }, '每第三击冰封目标 0.85 秒。'],
  ['逐月长弓', 47, 'epic', { atk: 22, opening: 95 }, '首击额外造成 95 点物理伤害。'],
  ['破阵巨锤', 48, 'epic', { atk: 28, shred: 8 }, '每次命中降低目标 8 点护甲。'],
  ['回旋月刃', 49, 'rare', { atk: 16, splash: 35 }, '每第三击对目标周围 1.5 格造成 35 点物理伤害。'],
  ['淬毒宝珠', 50, 'rare', { atk: 13, arcane: 22 }, '每次命中附加 22 点法术伤害。'],
  ['炎爆宝珠', 51, 'epic', { atk: 18, splash: 95 }, '每第三击对目标周围 1.5 格造成 95 点物理伤害。'],
  ['霜缚宝珠', 52, 'epic', { res: 22, slow: 1.15 }, '每第三击冰封目标 1.15 秒。'],
  ['雷霆宝珠', 53, 'legend', { atk: 22, arcane: 45 }, '每次命中附加 45 点法术伤害。'],
  ['蚀甲宝珠', 54, 'epic', { hp: 105, shred: 14 }, '每次命中降低目标 14 点护甲。'],
  ['新芽法杖', 55, 'epic', { hp: 95, power: 18, mend: 125 }, '每第三击治疗生命比例最低的友军 125 点。'],
  ['天穹权杖', 56, 'legend', { power: 36, mana: 20, mend: 185 }, '每第三击治疗生命比例最低的友军 185 点。'],
  ['余烬斗篷', 57, 'rare', { res: 18, barrier: 120 }, '开战时自身获得 120 点护盾。'],
  ['荆棘壁盾', 58, 'epic', { armor: 21, barrier: 150 }, '开战时自身获得 150 点护盾。'],
  ['禁咒护符', 59, 'rare', { hp: 130, res: 24 }, '以生命和魔抗抵御法术爆发。'],
  ['狮心号角', 60, 'legend', { hp: 135, aura: 78 }, '开战时所有友军各获得 78 点护盾。'],
  ['风歌长笛', 61, 'epic', { atk: 16, aura: 52 }, '开战时所有友军各获得 52 点护盾。'],
  ['暗影颅骨', 62, 'legend', { atk: 27, leech: 41 }, '每次命中回复自身 41 点生命。'],
  [
    '回声面具',
    63,
    'rare',
    { res: 13, regen: 7 },
    '每秒额外恢复 7 点魔法。施法单位可缩短两次施法之间的等待。',
  ],
  ['钢铁胸甲', 21, 'rare', { armor: 18, hp: 95 }, '抵挡物理攻击，增加生命。'],
  ['翡翠戒指', 24, 'rare', { hp: 115, mend: 74 }, '每第三击治疗生命比例最低的友军 74 点。'],
  ['斥候轻靴', 27, 'rare', { atk: 12, armor: 8, res: 8 }, '小幅增强攻击与双防。'],
  ['决斗手套', 39, 'epic', { atk: 20, leech: 26 }, '每次命中回复自身 26 点生命。'],
  ['掠夺指环', 17, 'rare', { atk: 8, opening: 42 }, '首击额外造成 42 点物理伤害。'],
  ['唤潮节杖', 20, 'epic', { res: 14, mend: 82 }, '每第三击治疗生命比例最低的友军 82 点。'],
  ['魔铸重铠', 23, 'epic', { armor: 14, barrier: 115 }, '开战时自身获得 115 点护盾。'],
  ['噬血面具', 35, 'legend', { atk: 13, leech: 32 }, '每次命中回复自身 32 点生命。'],
  ['深渊吊坠', 37, 'epic', { hp: 86, arcane: 21 }, '每次命中附加 21 点法术伤害。'],
]
for (const [name, icon, quality, stats, text] of relics) gear.push({ name, icon, quality, ...stats, text })
const enemyItem = (i) => (i >= 9 && i <= 14) || i >= 37
const lootPool = gear.map((_, i) => i).filter((i) => i > 0 && !enemyItem(i))
const torch = { 先锋: '全队获得 95 点护盾', 远攻: '全队首击连射两次', 支援: '第 3 秒全队回复 95 点生命' }
const statNames = {
  hp: '生命',
  atk: '攻击',
  armor: '护甲',
  res: '魔抗',
  mana: '初始魔法',
  regen: '回蓝/秒',
  power: '法强%',
}
function remaining(u, max = stats(u).hp) {
  return Math.max(1, Math.round(max * (u.life ?? 1)))
}
// 伤势按生命比例记录，换装不能刷血。升星取所有合成单位的平均生命比例。
function settleWounds(team, report) {
  const fought = new Map(report.units.map((x) => [x.id, x]))
  return team.filter((u) => {
    const row = fought.get(u.id)
    if (!row) return true
    if (row.left <= 0) return false
    u.life = Math.min(1, row.left / row.max)
    if (!Adventure.modern?.() && roster[u.key].stars === 2 && report.victory) u.merit = (u.merit || 0) + 1
    return true
  })
}
function restoreLife(u, amount) {
  u.life = Math.min(1, (u.life ?? 1) + amount)
}
function triageCost(u) {
  return [0, 35, 50, 70][Adventure.modern?.() ? Training.rank(u) : roster[u.key].stars]
}
function eligibleHero(u, key) {
  if (Adventure.modern?.()) return Training.canLead(u, key)
  return roster[u.key].hero === key && (!Adventure.enabled || Road.canPromote(u))
}
const bonuses = (i) =>
  Object.keys(statNames)
    .filter((k) => gear[i][k])
    .map((k) => statNames[k] + ' +' + gear[i][k])
    .join('　')
function baseStats(u) {
  const t = { mana: 0, regen: 0, power: 0, ...roster[u.key] }
  if (u.enemy) {
    t.hp = Math.round((t.hp + 35 * (u.level - 1)) * (u.lifeScale || 1))
    t.atk = Math.round((t.atk + 3 * (u.level - 1)) * (u.attackScale || 1))
  }
  if (Adventure.modern?.()) Training.adjust(t, u)
  if (!u.enemy) Adventure.addStats(t, u)
  return t
}
// 固定百分比的增减速、眩晕等不吃法强。法强只影响消耗魔法的数值型技能。
function boostsSpell(t) {
  return !!t.cost && !['hsor', 'nhrw', 'oshm', 'unec', 'uban', 'Udre', 'nnsw', 'nmsc', 'nsth'].includes(t.key)
}
function spellValue(t, n) {
  return Math.round(n * (1 + (t.power || 0) / 100))
}
function stats(u) {
  const t = baseStats(u)
  for (const i of u.items) if (i !== null) for (const s in statNames) t[s] += gear[i][s] || 0
  for (const i of u.items)
    if (i !== null)
      for (const k of ['aura', 'barrier', 'leech', 'shred', 'opening', 'arcane', 'splash', 'slow', 'mend'])
        if (gear[i][k]) t[k] = (t[k] || 0) + gear[i][k]
  if (t.mend && Adventure.modern?.()) t.mend = Math.max(...u.items.map((i) => Training.mend[i] || 0))
  if (!t.cost) t.regen = t.mana = 0
  else t.mana = Math.min(100, t.mana)
  if (!boostsSpell(t)) t.power = 0
  return t
}
function unit(id, key, pos, items = [], enemy = false) {
  return { id, key, pos, enemy, life: 1, merit: 0, items: [...items, ...Array(3 - items.length).fill(null)] }
}
function newParty(start) {
  return start
    ? [unit(1, 'hfoo', -1), unit(2, 'hfoo', -2), unit(3, 'hfoo', -3)]
    : [
        unit(1, 'hfoo', 3, [0, 1]),
        unit(2, 'hrif', 13, [2]),
        unit(3, 'hmpr', 16, [3]),
        unit(4, 'hfoo', -1),
        unit(5, 'hfoo', -2),
        unit(6, 'hrif', -3, [6]),
      ]
}
function garrison(n, intro) {
  const army = intro ? [['nwld', 3, 1]] : chapters[n].units
  const loadout = intro
    ? [[]]
    : [
        [[9], [10], []],
        [[12], [], [9, 11], [10], []],
        [[13, 14], [12], [], [9], [11]],
        [[39, 14], [38], [], [11], [9]],
        [[41, 14], [12], [], [39], [9]],
      ][n]
  return army.map(([key, col, row], i) => ({
    ...unit(50 + i, key, row * board.columns + col, loadout[i], true),
    level: intro ? 1 : 1 + n + (key === 'nogr' ? 1 : key === 'nggr' ? 2 : 0),
  }))
}
