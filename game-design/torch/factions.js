'use strict'
// 每条路线由一个基础兵、两个进阶兵和各自的英雄构成。相同英雄可以来自两种进阶兵。
const factions = [
  {
    name: '人族',
    bond: {
      name: '圣盾援护',
      image: 12,
      values: [105, 180],
      tag: '危急时由同袍代为举盾',
      text: (n) => `人族首次将跌破半血时，另一名存活人族为其施加 ${n} 点护盾，先抵挡本次伤害。每人一次。`,
    },
    id: 'human',
    crest: 'armor',
    tag: '持盾反击 · 圣光续航',
    lines: [
      ['hfoo', 'hkni', 'hsor', 'Hpal', 'Hamg'],
      ['hrif', 'hmtm', 'hgry', 'Hmkg', 'Hmkg'],
      ['hmpr', 'hspt', 'hdhw', 'Hblm', 'Hamg'],
    ],
  },
  {
    name: '兽族',
    bond: {
      name: '血性狂热',
      image: 16,
      values: [55, 80],
      tag: '积攒怒气，全族同时追击',
      text: (n) => `兽族合计命中 5 次后，每名兽族的下一击追加一次 ${n}% 攻击力的物理追击。`,
    },
    id: 'orc',
    crest: 'atk',
    tag: '前排压制 · 连锁爆发',
    lines: [
      ['ogru', 'otau', 'orai', 'Otch', 'Obla'],
      ['oshm', 'owyv', 'ospw', 'Ofar', 'Ofar'],
      ['odoc', 'nfsp', 'otbk', 'Oshd', 'Oshd'],
    ],
  },
  {
    name: '不死族',
    bond: {
      name: '亡魂收割',
      image: 35,
      values: [100, 165],
      tag: '吸收战场亡魂，越战越强',
      text: (n) =>
        `每有单位阵亡，生命比例最低的不死族吸收亡魂，回复 ${n} 点生命，本场攻击 +9，最多叠加 4 次。`,
    },
    id: 'undead',
    crest: 'res',
    tag: '吸血缠斗 · 削甲围猎',
    lines: [
      ['ugho', 'uabo', 'ugar', 'Udre', 'Udre'],
      ['uske', 'ucry', 'umtw', 'Ucrl', 'Ucrl'],
      ['unec', 'uban', 'ufro', 'Udea', 'Ulic'],
    ],
  },
  {
    name: '暗夜精灵',
    bond: {
      name: '月痕引星',
      image: 44,
      values: [100, 155],
      tag: '集火同一目标，引落月光',
      text: (n) => `暗夜精灵普攻为目标叠加月痕，满 3 层落下月光，造成 ${n} 点法术伤害并冰冻 0.6 秒。`,
    },
    id: 'night',
    crest: 'star',
    tag: '机动远射 · 林地恢复',
    lines: [
      ['esen', 'nssn', 'emtg', 'Ewar', 'Edem'],
      ['nhea', 'ehpr', 'nhrw', 'Emoo', 'Emoo'],
      ['edry', 'edoc', 'edot', 'Ekee', 'Ekee'],
    ],
  },
]
const armyRules = {
  // 技能说明、技能图标、效果资源、音效
  guard: [(n) => `为自己增加 ${n} 点护盾`, 12, 'guard', 'defend'],
  oath: [(n) => `全队各获得 ${n} 点护盾`, 22, 'shield', 'divineshield'],
  smash: [(n) => `额外造成 ${n} 点物理伤害，并击晕目标 0.8 秒`, 9, 'charge', 'stormbolt'],
  crush: [(n) => `对自身 1.6 格内的敌人造成 ${n} 点物理伤害并眩晕 0.6 秒`, 10, 'stomp', 'warstomp'],
  cleave: [(n) => `对目标周围 1.45 格内的敌人额外造成 ${n} 点物理伤害`, 41, 'flak', 'metalmediumchopflesh'],
  pierce: [(n) => `追加 ${n} 点无视护甲的伤害`, 16, 'rifle', 'arrowhit'],
  drain: [(n) => `追加 ${n} 点法术伤害，自己回复等量生命`, 35, 'poison', 'poisonarrowhit'],
  weaken: [(n) => `降低目标 ${n} 点护甲，本场持续，最低为 0`, 30, 'cleave', 'metalmediumsliceflesh'],
  bolt: [(n) => `闪电击中目标和最近的另一名敌人，各造成 ${n} 点法术伤害`, 6, 'bolt', 'lightningbolt'],
  frost: [(n) => `追加 ${n} 点法术伤害，冻结目标 1.2 秒`, 1, 'frost', 'frostnova'],
  blaze: [(n) => `在目标脚下点燃烈焰，1.5 格内敌人受到 ${n} 点法术伤害`, 42, 'lava', 'flamestrike'],
  cure: [(n) => `为生命比例最低的友军回复 ${n} 点生命`, 14, 'heal', 'holybolt'],
  grove: [(n) => `全体友军各回复 ${n} 点生命`, 8, 'bloom', 'heal'],
  tide: [
    (n) => `汲取全体敌人各 ${n} 点法术伤害，治疗最虚弱的友军 ${n * 2} 点`,
    2,
    'burst',
    'priestmissilehit',
  ],
  volley: [(n) => `对全体敌人各造成 ${n} 点物理伤害`, 44, 'rifle', 'arrowlaunch'],
}
// 职业与属性、技能名、触发攻击次数（0 为首击）、效果类型和强度、武器模板
const reinforcements = {
  ngnb: ['豺狼人', '掠夺者', '先锋', 365, 40, 9, 5, 1, '撕咬', 2, 'weaken', 8, 'nwld'],
  ngna: ['豺狼弩手', '弩手', '远攻', 305, 44, 4, 3, 3, '穿刺矢', 3, 'pierce', 53, 'nhea'],
  nfrg: ['棘爪熊怪', '兽卫', '先锋', 678, 55, 17, 5, 1, '挥爪', 3, 'cleave', 75, 'nogr'],
  nban: ['山林盗匪', '游荡者', '先锋', 392, 50, 12, 8, 1, '伏击', 0, 'smash', 47, 'hfoo'],
  nowb: ['狂暴枭兽', '兽王', '先锋', 892, 67, 22, 14, 1, '震荡咆哮', 3, 'crush', 101, 'nogr'],
  ncfs: ['潮鳞战士', '潮卫', '先锋', 657, 68, 18, 16, 1, '潮甲', 3, 'guard', 122, 'hfoo'],
  nnsw: ['深海女妖', '冰术师', '远攻', 545, 71, 12, 26, 3, '冰缚', 3, 'frost', 92, 'hsor'],
  nmsc: ['暗鳞祭司', '唤潮师', '支援', 511, 55, 7, 23, 3, '潮涌', 3, 'tide', 51, 'hmpr'],
  nsgb: ['深渊巨人', '巨人', '先锋', 1100, 84, 24, 15, 1, '巨锚猛击', 3, 'crush', 123, 'nogr'],
  ntrg: ['玄甲海龟', '盾卫', '先锋', 870, 60, 38, 12, 1, '海礁壁垒', 3, 'oath', 56, 'nwld'],
  nfel: ['地狱猎犬', '魔兽', '先锋', 724, 76, 15, 23, 1, '噬魂', 2, 'drain', 76, 'nwld'],
  ndqn: ['魅魔', '咒术师', '远攻', 620, 79, 14, 31, 3, '灼魂锁链', 3, 'bolt', 139, 'nhrw'],
  nba2: ['末日守卫', '魔将', '先锋', 1290, 101, 32, 26, 1, '战争践踏', 3, 'crush', 165, 'nogr'],
  ninf: ['地狱火', '魔像', '先锋', 1150, 91, 27, 34, 1, '献祭烈焰', 2, 'blaze', 107, 'nggr'],
  nsth: ['萨特巫师', '邪术师', '远攻', 712, 77, 18, 29, 3, '腐蚀诅咒', 2, 'weaken', 17, 'hsor'],
  hmtm: ['迫击炮组', '炮兵', '远攻', 635, 94, 16, 8, 4, '开花弹', 3, 'cleave', 130, 'hrif'],
  hgry: ['狮鹫骑士', '空骑', '远攻', 712, 103, 21, 18, 3, '雷锤', 2, 'bolt', 76, 'nhrw'],
  hspt: ['破法者', '魔卫', '先锋', 842, 81, 25, 44, 1, '法力屏障', 3, 'oath', 72, 'hfoo'],
  hdhw: ['龙鹰骑士', '空骑', '支援', 679, 84, 14, 31, 3, '日辉祝福', 2, 'cure', 198, 'hmpr'],
  Hpal: [
    '圣骑士',
    '圣盾领主',
    '先锋',
    1290,
    115,
    41,
    39,
    1,
    '圣光誓约',
    3,
    'oath',
    95,
    'hkni',
    '每第 3 击为友军各施加 95 点护盾，生命比例最低的队友额外免疫伤害 1.6 秒。',
  ],
  Hamg: ['大法师', '奥术导师', '远攻', 876, 141, 17, 38, 3, '极寒星环', 2, 'frost', 156, 'hsor'],
  Hmkg: ['山丘之王', '山地重锤', '先锋', 1240, 125, 39, 21, 1, '雷霆重击', 3, 'crush', 212, 'hkni'],
  Hblm: [
    '血法师',
    '烈焰法师',
    '远攻',
    862,
    134,
    17,
    44,
    3,
    '烈焰风暴',
    3,
    'blaze',
    85,
    'nfsp',
    '每第 3 击引燃目标脚下 1.5 格区域，持续喷发 3 次，每次 85 点法术伤害。',
  ],
  ogru: ['兽人步兵', '斧兵', '先锋', 582, 48, 14, 6, 1, '怒斧', 3, 'smash', 50, 'hfoo'],
  otau: ['牛头人', '重装战士', '先锋', 1030, 78, 29, 14, 1, '震荡践踏', 3, 'crush', 96, 'nogr'],
  orai: ['狼骑兵', '突袭骑兵', '先锋', 910, 93, 24, 11, 1, '狼牙破阵', 2, 'weaken', 9, 'hkni'],
  oshm: ['萨满', '雷术师', '远攻', 407, 63, 7, 16, 3, '闪电跃迁', 3, 'bolt', 48, 'nhrw'],
  owyv: ['驭风者', '空中猎手', '远攻', 638, 106, 13, 15, 4, '剧毒穿刺', 3, 'pierce', 139, 'ohun'],
  ospw: ['灵魂行者', '灵魂祭司', '支援', 718, 75, 19, 33, 3, '灵魂纽带', 3, 'oath', 92, 'hmpr'],
  odoc: [
    '巫医',
    '图腾师',
    '支援',
    438,
    44,
    6,
    18,
    3,
    '疗愈图腾',
    2,
    'cure',
    40,
    'hmpr',
    '每第 2 击在最虚弱友军脚下立起图腾。范围 1.5 格，治疗两次，每次 40 点。',
  ],
  otbk: ['狂战士', '掷矛手', '远攻', 682, 113, 12, 15, 3, '贯甲飞矛', 2, 'pierce', 73, 'ohun'],
  Obla: [
    '剑圣',
    '疾风剑士',
    '先锋',
    1130,
    144,
    30,
    25,
    1,
    '剑刃风暴',
    2,
    'cleave',
    58,
    'hkni',
    '每第 2 击连续挥剑 3 次，对身边 1.6 格内的敌人每次造成 58 点物理伤害。',
  ],
  Otch: ['牛头人酋长', '战阵统帅', '先锋', 1490, 114, 35, 26, 1, '先祖震地', 3, 'crush', 169, 'nogr'],
  Ofar: [
    '先知',
    '风暴先知',
    '远攻',
    898,
    143,
    20,
    31,
    3,
    '连锁闪电',
    2,
    'bolt',
    153,
    'nhrw',
    '每第 2 击召唤闪电，依次弹向最多 3 名敌人。首击 153 点法术伤害，每次弹跳衰减 25%。',
  ],
  Oshd: ['暗影猎手', '巫毒祭司', '支援', 971, 114, 24, 34, 3, '巫毒之潮', 2, 'grove', 148, 'ohun'],
  ugho: ['食尸鬼', '撕咬者', '先锋', 502, 51, 9, 9, 1, '食腐', 2, 'drain', 45, 'nwld'],
  uabo: ['憎恶', '血肉壁垒', '先锋', 1115, 75, 20, 16, 1, '吞噬', 2, 'drain', 101, 'nogr'],
  ugar: ['石像鬼', '夜袭者', '远攻', 618, 102, 19, 18, 3, '暗夜俯击', 2, 'cleave', 74, 'hsor'],
  uske: ['骷髅战士', '白骨卫士', '先锋', 496, 47, 19, 5, 1, '骨甲', 0, 'guard', 161, 'hfoo'],
  ucry: ['地穴恶魔', '蛛网猎手', '远攻', 701, 104, 17, 16, 3, '腐蚀蛛网', 2, 'weaken', 10, 'ohun'],
  umtw: [
    '绞肉车',
    '攻城车',
    '远攻',
    705,
    96,
    23,
    6,
    4,
    '瘟疫投石',
    3,
    'cleave',
    46,
    'hrif',
    '每第 3 击散布瘟疫，目标 1.5 格内的敌人中毒 3 次，每次 46 点法术伤害。',
  ],
  unec: ['通灵师', '亡语祭司', '支援', 432, 52, 6, 21, 3, '汲取生命', 3, 'tide', 32, 'hsor'],
  uban: ['女妖', '诅咒师', '支援', 690, 77, 11, 39, 3, '幽魂哀歌', 3, 'tide', 69, 'hmpr'],
  ufro: ['冰霜巨龙', '冰龙', '远攻', 810, 91, 22, 26, 3, '冰封吐息', 3, 'frost', 138, 'nhrw'],
  Udre: ['恐惧魔王', '吸血领主', '先锋', 1190, 127, 31, 28, 1, '血之契约', 2, 'drain', 184, 'nwld'],
  Udea: [
    '死亡骑士',
    '亡灵统帅',
    '先锋',
    1350,
    116,
    38,
    23,
    1,
    '死亡缠绕',
    2,
    'cure',
    150,
    'hkni',
    '每第 2 击以亡魂治疗最虚弱友军 150 点。若全队生命都在七成以上，改为对目标造成 165 点法术伤害。',
  ],
  Ulic: [
    '巫妖',
    '寒冰领主',
    '远攻',
    887,
    143,
    17,
    42,
    3,
    '冰霜新星',
    2,
    'frost',
    128,
    'nhrw',
    '每第 2 击引爆冰环，主目标冻结 1.2 秒并承受 128 点法术伤害，周围 1.4 格敌人受到一半伤害。',
  ],
  Ucrl: ['地穴领主', '甲壳君王', '先锋', 1430, 105, 46, 22, 1, '穿刺地刺', 2, 'smash', 182, 'nogr'],
  esen: [
    '女猎手',
    '月刃卫士',
    '先锋',
    560,
    54,
    16,
    10,
    1,
    '弹射月刃',
    2,
    'cleave',
    63,
    'hkni',
    '每第 2 击将月刃弹向另外两名敌人，各造成 63 点物理伤害。敌人落单时不弹射。',
  ],
  nssn: ['月刃刺客', '暗影刺客', '先锋', 842, 114, 21, 20, 1, '月影穿心', 2, 'pierce', 108, 'hfoo'],
  emtg: ['山岭巨人', '巨石守卫', '先锋', 1100, 70, 36, 14, 1, '岩石外壳', 3, 'guard', 195, 'nogr'],
  ehpr: ['角鹰骑士', '空中射手', '远攻', 651, 116, 14, 17, 4, '落星齐射', 3, 'volley', 61, 'nhea'],
  edry: ['树妖', '林间医者', '支援', 419, 52, 7, 24, 3, '春芽', 3, 'grove', 65, 'ohun'],
  edoc: ['利爪德鲁伊', '守林者', '先锋', 933, 83, 25, 21, 1, '回春术', 3, 'cure', 219, 'hfoo'],
  edot: ['猛禽德鲁伊', '风语者', '支援', 688, 88, 14, 31, 3, '风之庇护', 2, 'oath', 71, 'hmpr'],
  Emoo: [
    '月之女祭司',
    '月弓统帅',
    '远攻',
    925,
    146,
    23,
    33,
    4,
    '群星坠落',
    3,
    'volley',
    168,
    'nhea',
    '每第 3 击引落星雨，依次打击所有敌人，造成 168 点法术伤害。',
  ],
  Ekee: [
    '丛林守护者',
    '自然贤者',
    '支援',
    987,
    105,
    28,
    36,
    3,
    '宁静',
    2,
    'grove',
    36,
    'hmpr',
    '每第 2 击召来 3 波月泉，每波为全体友军恢复 36 点生命。',
  ],
  Edem: ['恶魔猎手', '双刃猎手', '先锋', 1210, 141, 29, 39, 1, '献祭', 2, 'blaze', 146, 'hfoo'],
  Ewar: ['守望者', '暗影守卫', '先锋', 1100, 152, 33, 27, 1, '刀阵旋风', 2, 'cleave', 167, 'hfoo'],
}
// 阵营技能和兵种技能相互独立。混编时按开战阵容分别计算。
function formationBonds(units) {
  return factions.map((f) => {
    const members = units.filter((u) => f.members.includes(u.key))
    const tier = members.length >= 4 ? 2 : members.length >= 2 ? 1 : 0
    return {
      ...f.bond,
      id: f.id,
      race: f.name,
      crest: f.crest,
      members,
      tier,
      power: f.bond.values[tier - 1] || 0,
    }
  })
}
const abilitySounds = {
  Obla: 'whirlwind',
  Ekee: 'tranquilitytarget',
  Emoo: 'starfalltarget',
  Udea: 'deathcoil',
}
for (const [
  key,
  [name, job, role, hp, atk, armor, res, range, skill, every, kind, power, weapon, description],
] of Object.entries(reinforcements)) {
  const [describe, icon, effect, sound] = armyRules[kind]
  const text = description || (every ? '每第 ' + every + ' 次攻击，' : '首击时，') + describe(power) + '。'
  roster[key] = {
    key,
    name,
    role,
    hp,
    atk,
    armor,
    res,
    range,
    icon,
    skill,
    text,
    job,
    weapon,
    rule: { every, kind, power, effect, sound: abilitySounds[key] || sound },
  }
}
Object.assign(roster.nhea, { hp: 387, atk: 62, armor: 6, res: 8 })
// 原单位技能 ID 同时用于战场、状态条和图鉴。魔法按秒恢复，普攻命中额外回蓝。
const spellIcons =
  'Adef Aslo Ahea Afbk Amls Afsh Asth Aven Ablo Aens Aspl Ahwd Absk Acan Aap1 Aweb Apts Auhf Acrs Afrz Amgl Aspo Arej Afae Atau Awar AHbz AHab AHtc AHfs AHhb AHds AHad AOww AOcl AOhw AOae AOws AEim AEtq AEar AEsf AEfk AUim AUdc AUau AUav AUsl AUfn Augf Ahsb Ahri ACff Anh1 ACct ACtc Ashm ACfu ACcs Awrs ANth Ambb ANpi ACbl Aobs Astn Aemk AHtb'.split(
    ' '
  )
// 主动治疗以伤势为施放条件，技能说明和实战共用同一阈值。
const healTrigger = 0.75
const healingSkills = new Set(['hmpr', 'nfsp', 'Ekee', 'Oshd', 'edoc', 'odoc', 'Hpal'])
const healing = { hmpr: 90, nfsp: 115, Hpal: 155, immunity: 0.85, Oshd: 145, edoc: 48 }
const nativeSkills = {
  hkni: [
    'Ahsb',
    '裂甲之刃',
    '首击冲锋 2 格，造成 3 倍伤害并撞飞目标，落地后眩晕 1 秒。攻击护甲在 10 至 24 的目标时伤害提高 15%。',
  ],
  hrif: ['Ahri', '长管火枪', '射程提升至 3 格。每第 3 发穿甲弹无视护甲，造成 2 倍伤害。'],
  nhrw: ['ACff', '精灵之火', '目标护甲降低 18 点，持续 6 秒。'],
  nfsp: ['Anh1', '治疗术', `为生命比例最低的友军治疗 ${healing.nfsp} 点生命。`],
  nwld: ['ACct', '致命一击', '首次扑击造成 2 倍伤害，之后每第 5 击暴击。'],
  ohun: ['Absk', '狂暴', '每第 3 击进入狂暴 3 秒，体型增大 30%，攻速提高 50%，受到伤害提高 40%。'],
  nggr: ['ACtc', '砸击', '每第 3 击砸向地面，2 格内敌人受到 100 点伤害并减速 3 秒。'],
  nban: ['Ashm', '影遁伏击', '开场隐匿，首击现身，额外造成 47 点伤害并眩晕 0.8 秒。'],
  nnsw: [
    'ACfu',
    '霜甲术',
    '为护甲最低的友军增加 20 点护甲，持续 6 秒。攻击它的近战单位减速 3 秒。',
    'frostArmor',
    'frostnova',
  ],
  nmsc: ['ACcs', '诅咒', '诅咒目标，使其每 3 击有 1 击落空，持续 6 秒。', 'curse', 'deathcoil'],
  nsgb: ['Awrs', '战争践踏'],
  nba2: ['Awrs', '战争践踏'],
  ntrg: ['ANth', '尖刺外壳', '反弹所受近战普攻伤害的 30%。', 'thorns', 'rockheavybashmetal'],
  nfel: [
    'Ambb',
    '法力燃烧',
    '每第 2 击燃烧目标最多 100 魔法，造成等量法术伤害。',
    'manaBurn',
    'lightningbolt',
  ],
  ninf: ['ANpi', '永久献祭', '每秒灼烧附近 1.6 格内的敌人，造成 28 点法术伤害。', 'immolate', 'flamestrike'],
  nsth: [
    'ACbl',
    '嗜血术',
    '使友军攻速提高 40%，移速提高 25%，体型增大 30%，持续 40 秒。',
    'bloodlust',
    'bloodlust',
  ],
  ogru: ['Aobs', '野蛮之力', '被动提高 100 生命和 3 点攻击，已计入属性。'],
  ugar: [
    'Astn',
    '石像形态',
    '生命首次低于一半时化为石像 2.4 秒。无法攻击，免疫法术，增加 30 护甲，每秒恢复 80 生命。',
  ],
  ehpr: ['Aemk', '箭术', '攻击提高 4 点，已计入属性。每第 3 击向全体敌人齐射。'],

  hfoo: ['Adef', '举盾防御', '首次接敌获得 140 护盾，4 秒内受到的远程普攻伤害降低 40%。'],
  hsor: ['Aslo', '减速术', '使目标的攻击速度降低 25%，移动速度降低 60%，持续 6 秒。'],
  hmpr: ['Ahea', '治疗术', `治疗生命比例最低的友军 ${healing.hmpr} 点。`],
  hmtm: ['Afsh', '破片榴弹', null, 'shrapnel', 'fireball'],
  hgry: ['Asth', '风暴战锤', '每第 2 击战锤贯穿主目标与附近另一名敌人，各附加 76 点法术伤害。'],
  hspt: [
    'Afbk',
    '法力反噬',
    '每次攻击燃烧目标最多 20 魔法，造成等量法术伤害并为自己提供 35 护盾。',
    'feedback',
    'priestmissilehit',
  ],
  hdhw: [
    'Amls',
    '魔法枷锁',
    '锁住目标 1.8 秒，期间每 0.6 秒造成 68 点法术伤害。',
    'shackle',
    'lightningbolt',
  ],
  Hpal: [
    'AHhb',
    '圣光术',
    `治疗最虚弱友军 ${healing.Hpal} 点并赋予圣盾，${healing.immunity} 秒内免疫伤害。`,
    'heal',
    'holybolt',
  ],
  Hamg: [
    'AHbz',
    '暴风雪',
    '在目标周围 1.7 格落下 3 波冰雨，每波 68 点法术伤害，末波冻结 1 秒。',
    'blizzard',
    'blizzardwave',
  ],
  Hmkg: [
    'AHtc',
    '雷霆一击',
    '震飞 1.6 格内的敌人，造成 212 点伤害，落地后眩晕 0.6 秒。命中时攻速和移速降低 50%，持续 3 秒。',
    'clap',
    'warstomp',
  ],
  Hblm: ['AHfs', '烈焰风暴'],
  orai: [
    'Aens',
    '诱捕',
    '每第 2 击以网缠住目标 1.8 秒，使其无法移动或攻击，额外造成 80 点物理伤害。',
    'net',
    'huntermissilehit',
  ],
  otau: ['Awar', '粉碎'],
  oshm: [
    'Ablo',
    '嗜血术',
    '使一名友军攻速提高 40%，移速提高 25%，体型增大 30%，持续 60 秒。优先强化攻击最高的未受术友军。',
    'bloodlust',
    'bloodlust',
  ],
  owyv: ['Aven', '毒矛', '每第 3 击令目标中毒 3 秒，每秒受到 52 点法术伤害。', 'poison', 'poisonarrowhit'],
  ospw: ['Aspl', '灵魂链接', '全军获得 45 护盾。4 秒内所受伤害的 30% 由其他被链接的存活友军分摊。'],
  odoc: ['Ahwd', '治疗结界', null, 'ward', 'heal'],
  otbk: [
    'Absk',
    '狂暴',
    '每第 2 击进入狂暴 3 秒，体型增大 30%，攻速提高 50%，受到伤害提高 40%。',
    'rageL',
    'berserkerrage',
  ],
  Obla: [
    'AOww',
    '剑刃风暴',
    '旋转斩击 3 次，每次对周围 1.6 格的敌人造成 58 点物理伤害，旋转期间免疫法术。',
    'spin',
    'whirlwind',
  ],
  Otch: ['AOws', '战争践踏'],
  Ofar: ['AOcl', '闪电链'],
  Oshd: [
    'AOhw',
    '治疗波',
    `治疗伤势最重的队友 ${healing.Oshd} 点，依次弹向另两名受伤友军，每跳衰减 20%。`,
    'bloom',
    'heal',
  ],
  ugho: ['Augf', '食尸鬼狂热', '每第 2 击汲取 45 点生命，并提升 25% 攻速 2.6 秒。'],
  uabo: ['Aap1', '疾病之云', '每第 2 击使自身周围 1.6 格的敌人染疫 3 秒，每秒受到 44 点法术伤害。'],
  ucry: ['Aweb', '蛛网', '每第 2 击将目标缚住 1.4 秒，并使其本场护甲降低 10。', 'web', 'huntermissilehit'],
  umtw: ['Apts', '瘟疫投石'],
  unec: [
    'Auhf',
    '邪恶狂热',
    '使攻击最高的队友获得 60% 攻速，持续 5 秒。每秒消耗 9 生命，最低保留 1 点。',
    'unholy',
    'deathcoil',
  ],
  uban: ['Acrs', '诅咒', '诅咒目标，使其每 3 击有 1 击落空，持续 6 秒。', 'curse', 'deathcoil'],
  ufro: ['Afrz', '冰冻吐息'],
  Udre: ['AUsl', '睡眠', '沉睡攻击力最高的敌人 2.4 秒，使其无法行动。', 'sleep', 'deathcoil'],
  Udea: ['AUdc', '死亡缠绕', null, 'coilHit', 'deathcoil'],
  Ulic: ['AUfn', '冰霜新星'],
  Ucrl: [
    'AUim',
    '穿刺',
    '沿直线依次刺飞敌人，造成 182 点法术伤害。腾空 1 秒，落地后眩晕 1.1 秒。',
    'impale',
    'warstomp',
  ],
  esen: ['Amgl', '弹射月刃'],
  emtg: ['Atau', '嘲讽', '每第 3 击获得 195 点护盾，迫使 2 格内的敌人攻击自己 2.5 秒。', 'taunt', 'warstomp'],
  edry: [
    'Aspo',
    '减速毒药',
    '每第 3 击令目标中毒 3 秒，每秒受到 32 点法术伤害，攻速降低 25%，移速降低 50%。',
    'poison',
    'poisonarrowhit',
  ],
  edoc: [
    'Arej',
    '回春术',
    `使最虚弱友军在 4 秒内每秒恢复 ${healing.edoc} 点生命，重复施放刷新持续时间。`,
    'renew',
    'heal',
  ],
  edot: [
    'Afae',
    '精灵之火',
    '目标护甲降低 22，持续 6 秒，立即受到 105 点法术伤害。',
    'faerie',
    'priestmissilehit',
  ],
  Emoo: ['AEsf', '群星坠落'],
  Ekee: ['AEtq', '宁静'],
  Edem: [
    'AEim',
    '献祭',
    '持续 3 秒灼烧自身 1.6 格范围内的敌人，每秒造成 72 点法术伤害。',
    'immolate',
    'flamestrike',
  ],
  Ewar: ['AEfk', '刀扇', '向自身 2.5 格内每名敌人射出飞刀，造成 175 点物理伤害。', 'knives', 'arrowlaunch'],
}
for (const [key, [id, skill, text, effect, sound]] of Object.entries(nativeSkills)) {
  const t = roster[key]
  Object.assign(t, { icon: id, skill, text: text || t.text })
  if (effect) Object.assign(t.rule, { effect, sound })
}
for (const [key, sound] of Object.entries({
  Hmkg: 'thunderclap',
  hspt: 'feedback',
  orai: 'ensnare',
  otbk: 'berserkerrage',
  ospw: 'spiritlink',
  odoc: 'healingwardbirth',
  Oshd: 'healingwavetarget',
  ugar: 'stoneformmorph1',
  ucry: 'web',
  unec: 'unholyfrenzy',
  uban: 'curse',
  Udre: 'sleep',
  Ucrl: 'impalecast',
  emtg: 'taunt',
  edot: 'faeriefire',
  edoc: 'rejuvenation',
  Edem: 'immolationtarget',
  Ewar: 'fanofknives',
  nnsw: 'frostarmor',
  nmsc: 'curse',
  nfel: 'manaburn',
  ninf: 'immolationtarget',
  Ekee: 'tranquility',
}))
  roster[key].rule.sound = sound
roster.ogru.hp += 100
roster.ogru.atk += 3
roster.ehpr.atk += 4
const auras = {
  Hpal: ['AHad', '虔诚光环', '护甲 +12', 'aura'],
  Hamg: ['AHab', '辉煌光环', '回蓝 +4 / 秒', 'brilliance'],
  Otch: ['AOae', '坚韧光环', '攻速 +15% · 移速 +10%', 'command'],
  Udre: ['AUav', '吸血光环', '近战普攻吸血 18%', 'vampire'],
  Udea: ['AUau', '邪恶光环', '每秒恢复 9 生命 · 移速 +10%', 'unholyAura'],
  Emoo: ['AEar', '强击光环', '远程攻击力 +15%', 'trueshot'],
}
for (const [key, [image, name, note, effect]] of Object.entries(auras))
  roster[key].passive = { image, name, note, effect }
// [耗蓝，初始魔法，秒回，冷却秒数]。非施法单位保留首击或普攻次数机制。
const spells = {
  hmpr: [52, 24, 10, 3],
  hsor: [70, 33, 12, 3],
  nfsp: [64, 27, 12, 3],
  nhrw: [66, 31, 12, 3],
  hdhw: [65, 35, 11, 3],
  Hpal: [68, 38, 12, 4],
  Hamg: [85, 34, 11, 4],
  Hmkg: [75, 31, 12, 3.6],
  Hblm: [86, 40, 12, 4],
  oshm: [35, 35, 8, 1],
  ospw: [72, 36, 12, 3.5],
  odoc: [60, 28, 11, 2.8],
  Obla: [70, 33, 12, 3.2],
  Otch: [76, 31, 13, 3.4],
  Ofar: [70, 35, 12, 3],
  Oshd: [68, 35, 12, 3],
  unec: [58, 42, 10, 3.5],
  uban: [63, 42, 10, 3.5],
  Udre: [75, 36, 11, 4],
  Udea: [63, 35, 12, 3],
  Ulic: [65, 37, 12, 3],
  Ucrl: [68, 35, 12, 3.2],
  edoc: [62, 33, 11, 3.2],
  edot: [55, 40, 11, 3.5],
  Emoo: [84, 36, 12, 4],
  Ekee: [78, 40, 12, 4],
  Edem: [65, 30, 12, 3.2],
  Ewar: [65, 32, 12, 3],
  nnsw: [64, 33, 12, 3],
  nmsc: [64, 29, 12, 3],
  ndqn: [74, 37, 11, 3],
  nsth: [35, 35, 8, 1],
}
for (const [k, [cost, mana, regen, cooldown]] of Object.entries(spells)) {
  const t = roster[k]
  Object.assign(t, { cost, mana, regen, cooldown })
  t.text = t.text.replace(/^每第?\s*\d+\s*(次攻击|击)[，、]?/, '')
  if (healingSkills.has(k)) t.text = `友军生命低于 ${healTrigger * 100}% 时施放。` + t.text
}
// 资源库中有可直接用于当前网格的独立施法或重击动作。
const castKeys = new Set(
  'hfoo nwld nba2 nsgb hmpr hsor nfsp hdhw Hpal Hamg Hmkg Hblm oshm otau orai odoc Obla Otch Ofar Oshd unec uban ugar Udre Udea Ulic Ucrl edoc Emoo Ekee Edem Ewar nnsw nmsc ndqn nsth nggr nogr emtg'.split(
    ' '
  )
)
// [持续特效，是否作用于施法者，起手时间]。图鉴和实战调用同一套三维挂点。
const trialStatus = {
  hsor: ['slow', false, 0.48],
  uabo: ['disease', false, 0.4],
  umtw: ['disease', false, 0.7],
  nban: ['daze', false, 0.4],
  nowb: ['daze', false, 0.38],
  otau: ['daze', false, 0.38],
  ufro: ['chill', false, 0.7],
  Ulic: ['chill', false, 0.6],
  oshm: ['blood', false, 0.38],
  nsth: ['blood', false, 0.38],
  otbk: ['rage', true, meleeHit, 3],
  ohun: ['rage', true, meleeHit, 3],
  owyv: ['venom', false, 0.7, venomSeconds],
  ucry: ['web', false, 0.7, 1.4],
  Obla: ['spin', true, meleeHit, whirlwind.duration],
  nggr: ['clapTarget', false, 0.38],
  Otch: ['daze', false, 0.38],
  nba2: ['daze', false, 0.38],
  nsgb: ['daze', false, 0.38],
  unec: ['unholy', false, 0.38],
  Udre: ['sleep', false, 0.38],
  uban: ['curse', false, 0.38],
  nmsc: ['curse', false, 0.38],
  edot: ['faerie', false, 0.38],
  nhrw: ['faerie', false, 0.38],
  edoc: ['renew', false, 0.38],
  ospw: ['link', false, 0.38],
  hdhw: ['shackle', false, 0.38],
  nnsw: ['frostArmor', false, 0.38],
  Edem: ['immolate', true, meleeHit, 3],
  ninf: ['immolate', true, 0],
  hkni: ['sunderBlade', true, 0.1],
}
const classicOnly = new Set(['ehpr', 'esen', 'emtg', 'edry', 'edoc', 'edot', 'Emoo', 'Ekee', 'Edem', 'Ewar'])
for (const f of factions) {
  f.members = [...new Set(f.lines.flat())]
  f.heroes = [...new Set(f.lines.flatMap((r) => r.slice(3)))]
  for (const [base, l, r, a, b] of f.lines) {
    for (const k of [base, l, r, a, b]) {
      roster[k].race = f.name
      roster[k].faction = f.id
    }
    Object.assign(roster[base], { stars: 1, next: [l, r] })
    Object.assign(roster[l], { stars: 2, next: null, hero: a })
    Object.assign(roster[r], { stars: 2, next: null, hero: b })
    for (const h of [a, b]) Object.assign(roster[h], { stars: 3, next: null })
  }
}
const factionParam = new URLSearchParams(location.search).get('race')
let faction = factions.find((f) => f.id === factionParam) || factions[0]
// 战役以三名本族兵和两名异族候补开局。短流程演示仍可直接体验合成。
function campaignParty(army, seed) {
  const [front, second, support] = army.lines.map((line) => line[0])
  const allies = factions.filter((f) => f.id !== army.id)
  const reserve = allies[Math.floor(Road.random(seed ^ 0x53cb14)() * allies.length)].lines
  return [
    unit(1, front, 3, [0, 1]),
    unit(2, second, roster[second].range === 1 ? 1 : 13, [2]),
    unit(3, support, 16, [3]),
    unit(4, reserve[0][0], -1),
    unit(5, reserve[1][0], -2),
  ]
}
function factionParty(start) {
  const base = faction.lines.map((row) => row[0])
  return newParty(start).map((u) => {
    const key = base[['hfoo', 'hrif', 'hmpr'].indexOf(u.key)]
    return { ...u, key, pos: u.pos === 13 && roster[key].range === 1 ? 1 : u.pos }
  })
}
