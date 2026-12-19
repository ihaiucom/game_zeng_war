import { enemies } from '../core/rules.js'
import { biomes, sitesFor, reinforcement } from './biomes.js'
import { route } from '../core/path.js'
import { frontiers } from './frontiers.js'
export const regions = ['霜环山脉', '远海群岛', '天穹遗迹']

// Routes, build slots and raid timings belong to the chapter, not the combat system.
const chapters = [
  {
    id: 'valley-v1',
    name: '翡翠谷',
    title: '林海初哨',
    desc: '守住林间四道弯。先守住两翼交汇的路口，再把炮火向外推进。',
    trail: [
      [496, 204],
      [383, 213],
      [325, 175],
      [298, 91],
      [247, 59],
      [188, 64],
      [126, 131],
      [62, 113],
      [0, 0],
    ],
    outer: [
      [405, 118],
      [262, 208],
      [79, 213],
    ],
    inner: [352, 130],
    gold: 240,
    health: 1,
    threats: [
      '',
      'dash',
      'ward',
      'rally',
      'regen',
      'dash',
      'ward',
      'quake',
      'regen',
      'rush',
      'ward',
      'wrath',
    ],
    names: [
      '林间斥候',
      '狼群奔袭',
      '苍蓝重甲',
      '林地战酋',
      '荆棘复苏',
      '疾风双翼',
      '盾阵长廊',
      '撼地巨像',
      '不灭军团',
      '洪流突围',
      '最后壁垒',
      '山谷暴君',
    ],
  },
  {
    id: 'ember-v1',
    name: '余烬峡口',
    title: '赤焰夹击',
    desc: '敌人在外围分兵，随后沿中路夹击。峡口狭长，重甲和冲刺会轮番压境。',
    trail: [
      [496, 203],
      [449, 104],
      [336, 59],
      [258, 120],
      [227, 224],
      [136, 227],
      [102, 126],
      [123, 58],
      [0, 0],
    ],
    outer: [
      [380, 158],
      [297, 232],
      [177, 135],
    ],
    inner: [327, 144],
    gold: 270,
    health: 1.17,
    threats: [
      'dash',
      'ward',
      'rush',
      'quake',
      'dash',
      'regen',
      'rush',
      'wrath',
      'ward',
      'regen',
      'dash',
      'rally',
    ],
    names: [
      '灰烬先遣',
      '铁炉卫队',
      '熔岩涌流',
      '地火使者',
      '焰尾兽群',
      '回火阵列',
      '碎石洪流',
      '赤刃统领',
      '重铠封锁',
      '炉心再燃',
      '狭路闪击',
      '余烬军王',
    ],
  },
  {
    id: 'glacier-v1',
    name: '霜月回廊',
    title: '极夜决战',
    desc: '山道在两座内环之间折返。看清主攻方向，留好星陨击碎护盾，迎击霜月王。',
    trail: [
      [501, 164],
      [400, 221],
      [300, 188],
      [219, 76],
      [313, 47],
      [344, 110],
      [241, 179],
      [139, 181],
      [73, 116],
      [0, 0],
    ],
    outer: [
      [420, 114],
      [246, 251],
      [78, 202],
    ],
    inner: [357, 145],
    gold: 260,
    health: 1.48,
    threats: [
      'ward',
      'rush',
      'regen',
      'wrath',
      'dash',
      'ward',
      'rush',
      'rally',
      'regen',
      'dash',
      'ward',
      'quake',
    ],
    names: [
      '镜湖之盾',
      '雪崩',
      '冻土回生',
      '白狼之王',
      '凛冬疾行',
      '冰封卫队',
      '极夜狂潮',
      '唤灵祭司',
      '永恒冻原',
      '月下奇袭',
      '冰川防线',
      '霜月王',
    ],
  },
  ...frontiers,
]

export const threats = {
  '': '四路试探，优先补齐左右两翼的火力。',
  dash: '迅足进入后半程会冲刺。用冰弓减速，或设为优先追击迅足。',
  ward: '铁卫带有额外护盾。用星陨破盾，或用重炮集火。',
  regen: '敌军每秒恢复生命。冻结能中断治疗，集中火力逐个击破。',
  rush: '短间隔密集进攻。炎炮溅射和雷法连锁能同时打击多只敌人。',
  rally: '领主每 4 秒治疗附近的友军。把高伤守卫设为优先攻击强敌。',
  quake: '领主每 5 秒震慑附近守卫 1.6 秒。冻结领主可打断当次震击。',
  wrath: '领主生命降至一半时加速并获得护盾。保留星陨到狂暴后再用。',
}
const groups = [
  [0, 1, 2, 3],
  [0, 3],
  [1, 2],
  [0, 1, 2, 3],
  [0, 1],
  [2, 3],
  [0, 2],
  [0, 1, 2, 3],
  [1, 3],
  [0, 3],
  [1, 2],
  [0, 1, 2, 3],
]
function waveFor(chapter, index, i) {
  const n = i + 1,
    boss = n % 4 === 0,
    trait = chapter.threats[i]
  const lanes = chapter.pressure?.[i] ?? groups[i].map((x) => x ^ (index % 4))
  const count = 4 + n * 2
  const gap = trait === 'rush' ? 5 : Math.max(6, 18 - n)
  const spawns = []
  for (let j = 0; j < count; j++) {
    for (let k = 0; k < 4; k++) {
      const lane =
        k < lanes.length
          ? lanes[k]
          : j % 3 === 0
            ? [0, 1, 2, 3].filter((v) => !lanes.includes(v))[k - 2]
            : lanes[k - 2]
      let kind = (n > 1 || index > 0) && (j + k) % 3 === 0 ? 1 : 0
      if (trait === 'dash' && j % 2 === 0) kind = 1
      if ((n >= 3 || trait === 'ward') && (j + k) % (trait === 'ward' ? 3 : 5) === 1) kind = 2
      if (boss && j === Math.floor(count * 0.47)) {
        const leaders = chapter.bossLanes?.[n / 4 - 1]
        kind = !leaders || leaders.includes(lane) ? 3 : 2
      }
      kind = reinforcement(index, n, j, k, kind)
      const cargo = chapter.condition === 'cargo' && j === 1
      if (cargo) kind = 1
      if (chapter.condition === 'split' && n < 3 && j === 2) kind = 2
      spawns.push({ at: j * gap + k, lane, kind, ...(cargo ? { cargo } : {}) })
    }
  }
  const counts = enemies.map(() => 0)
  for (const p of spawns) counts[p.kind]++
  return {
    name: chapter.names[i],
    trait,
    boss,
    lanes,
    counts,
    hp: Math.round(
      21 *
        chapter.health *
        Math.pow(1.223, i) *
        (1 + Math.max(0, i - 3) ** 1.38 * (chapter.growth ?? 0.075 + index * 0.03)) *
        (index === 2 ? 1 + (0.19 * i) / 11 : 1),
    ),
    speed: (chapter.speed ?? 1 + index * 0.025) + i * 0.024,
    bonus: 38 + 4 * n,
    spawns,
  }
}
export const missions = chapters.map((c, index) => {
  const lanes = [],
    pads = []
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      const trail = x !== y && c.alternate ? c.alternate : c.trail
      lanes.push(route(trail.map(([a, b]) => [x * a, y * b])))
      pads.push(...c.outer.map(([a, b]) => [x * a, y * b]))
    }
    for (const a of c.inner) pads.push([x * a, 0])
  }
  const waves = Array.from({ length: 12 }, (_, i) => waveFor(c, index, i))
  return {
    id: c.id,
    name: c.name,
    desc: c.desc,
    title: c.title,
    index,
    region: Math.floor(index / 3),
    condition: c.condition,
    biome: biomes[index].name,
    posts: sitesFor(index, pads),
    lanes,
    pads,
    waves,
    core: [0, 0],
    hp: 30,
    gold: c.gold,
    initial: [
      [7, 0],
      [15, 0],
    ],
    rewards: [1, 3, 5, 7, 9, 11],
    result(world) {
      if (world.hp <= 0) return 'lost'
      if (world.wave === waves.length && !world.count && world.spawned === waves.at(-1).spawns.length)
        return 'won'
      return null
    },
  }
})
export const valley = missions[0]
