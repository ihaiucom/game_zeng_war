// Each row links a War Atlas unit and spell. Values are specific to this arena.
export const factions = ['王庭', '荒原', '幽冥', '森境']
export const jobs = ['铁卫', '射手', '法师', '突袭', '祭司']
export const traits = [
  ['全队开场护盾', '12%', '28%'],
  ['全队攻击力', '+12%', '+28%'],
  ['全队伤害吸血', '12%', '26%'],
  ['全队攻击速度', '+14%', '+32%'],
  ['铁卫伤害减免', '22%', '42%'],
  ['射手攻击力', '+25%', '+65%'],
  ['全队技能强度', '+24%', '+55%'],
  ['突袭暴击率', '35%', '75%'],
  ['全队初始能量', '+25', '+55'],
]
export const seals = [
  ['磐石', '全队生命 +18%', 21],
  ['锋芒', '全队攻击 +15%', 30],
  ['迅捷', '全队攻速 +18%', 28],
  ['灵泉', '初始能量 +28', 37],
  ['奥火', '技能强度 +30%', 33],
  ['血契', '伤害吸血 12%', 35],
]
export const odds = [
  [],
  [],
  [100, 0, 0, 0],
  [75, 25, 0, 0],
  [57, 33, 10, 0],
  [42, 35, 20, 3],
  [30, 35, 27, 8],
  [22, 30, 32, 16],
  [15, 25, 35, 25],
]
export const need = [0, 0, 2, 4, 6, 9, 13, 18]
export const stock = [0, 18, 14, 11, 8]
export const wild = [1, 5, 10, 15]
export const names = ['苍穹', '琥珀', '暮影', '流萤']
export const life = 36
export const limit = 18
export const roster = [
  // id, skill, title, cost, HP, attack, range, skill title, effect
  ['hfoo', 'Adef', '盾卫', 1, 660, 48, 1, '坚盾', '获得生命上限 32% 的护盾'],
  ['hrif', 'ANcs', '火枪手', 2, 435, 78, 5, '爆裂弹', '轰击目标及邻格，造成 2.4 倍伤害'],
  ['hsor', 'AHbz', '霜女巫', 3, 480, 70, 4, '暴风雪', '冰封目标及邻格 1 秒，造成 2.8 倍伤害'],
  ['hkni', 'AHtb', '雷骑士', 4, 930, 105, 1, '风暴之锤', '重击 4 倍伤害，击晕 2 秒'],
  ['hmpr', 'AHhb', '牧师', 1, 450, 43, 3, '圣光', '治疗最虚弱友军，恢复攻击力的 5 倍'],
  ['otau', 'AOws', '牛头卫', 4, 1160, 87, 1, '战争践踏', '震晕周围两格 1.5 秒，造成 2.5 倍伤害'],
  ['ohun', 'Aven', '猎头者', 1, 400, 63, 4, '毒矛', '造成 3 倍伤害，削减目标 40 能量'],
  ['oshm', 'AOcl', '萨满', 2, 455, 64, 3, '闪电链', '跳向最多 3 名敌人，各造成 2 倍伤害'],
  ['orai', 'Aens', '狼骑兵', 2, 630, 73, 1, '诱捕', '造成 2.6 倍伤害，束缚 1.8 秒'],
  ['odoc', 'AOhw', '巫医', 3, 575, 61, 4, '治疗波', '为最虚弱的 3 名友军各治疗攻击力的 3 倍'],
  ['uabo', 'AHtc', '缝合怪', 2, 810, 62, 1, '雷霆震击', '震击邻格 2 倍伤害，击晕 1 秒'],
  ['ucry', 'AUim', '穴蛛', 3, 610, 85, 4, '穿刺', '刺穿目标所在列，造成 3 倍伤害并晕眩 1 秒'],
  ['uban', 'ANsi', '女妖', 1, 410, 56, 3, '噤声', '目标及邻格损失 50 能量，受到 1.7 倍伤害'],
  ['ugho', 'AUav', '噬骨者', 1, 515, 62, 1, '汲血', '撕咬 3 倍伤害，吸取等量生命'],
  ['unec', 'Auhf', '通灵师', 4, 735, 79, 4, '狂热', '全队攻速提升 55%，持续 4 秒'],
  ['ngst', 'AOsh', '岩卫', 3, 960, 70, 1, '震荡波', '冲击目标及邻格，造成 3 倍伤害'],
  ['nhea', 'Amgl', '银弓', 4, 690, 117, 5, '月刃', '弹射至最多 4 名敌人，各造成 2 倍伤害'],
  ['nhrw', 'Afae', '风语者', 2, 470, 62, 4, '精灵之火', '造成 3 倍伤害，使目标后续受到伤害提高 35%'],
  ['nssn', 'AEsh', '巡林客', 3, 700, 91, 1, '暗影突袭', '造成 4 倍伤害，对半血以下的目标翻倍'],
  ['nfsp', 'Arej', '林地祭司', 2, 505, 52, 3, '回春', '为最虚弱的 2 名友军各治疗攻击力的 3.5 倍'],
  ['nwld', 'AOcr', '霜狼', 0, 255, 31, 1, '撕裂', '重击目标'],
  ['nogr', 'AOws', '山岭蛮兵', 0, 740, 60, 1, '地震', '震晕邻格'],
  ['nggr', 'AHtc', '星岩巨像', 0, 1800, 112, 1, '星陨', '震击周围两格'],
].map(([id, skill, name, cost, hp, atk, range, spell, desc], i) => ({
  id,
  skill,
  name,
  cost,
  hp,
  atk,
  range,
  spell,
  desc,
  faction: cost ? Math.floor(i / 5) : -1,
  job: cost ? i % 5 : -1,
}))
export const field = (p) => p.units.filter((u) => u.pos < 32)
export function bonds(units) {
  const counts = traits.map(() => 0)
  for (const k of new Set(units.map((u) => u.k))) {
    const { faction, job } = roster[k]
    if (faction >= 0) {
      counts[faction]++
      counts[job + 4]++
    }
  }
  return counts
}
export const tier = (n) => (n >= 4 ? 2 : n >= 2 ? 1 : 0)
export const copies = (u) => 3 ** (u.star - 1)
export const refund = (u) => roster[u.k].cost * copies(u) - (roster[u.k].cost > 1 ? u.star - 1 : 0)
export const scale = (star) => [0, 1, 1.77, 3.08][star]
export const interest = (gold) => Math.min(3, Math.floor(gold / 10))
export const wave = (round) => ['霜狼谷', '蛮兵营地', '巨像祭坛', '双星神殿'][wild.indexOf(round)]
