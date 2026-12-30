// 开发期逐兵种核对资源库归属、弹道与状态挂点。运行前启动 4173。
import { readFileSync, writeFileSync } from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import { base, table } from './torch-sources.mjs'
const root = new URL('../torch/', import.meta.url)
const src = (name) => readFileSync(new URL(name + '.js', root), 'utf8')
const { roster, nativeSkills, castKeys, auras, trialStatus, knockups, Training } = vm.runInNewContext(
  ['roster', 'factions', 'training'].map(src).join('\n') +
    '\n;({roster,nativeSkills,castKeys,auras,trialStatus,knockups,Training})',
  { location: { search: '' }, URLSearchParams, Adventure: { modern: () => true } }
)
const [units, skills] = await Promise.all(['units', 'skills'].map(table))
const assets = JSON.parse(src('art/mesh/effects').split('const effectAssets=')[1])
const atlas = Object.values(assets.fx)
const support = {
  nhea: '弓箭手的箭矢，额外射向旁侧目标',
  nogr: '战争践踏的地面震波与落石',
  ngnb: '近战撕裂与破甲标记',
  ngna: '原弩箭弹道与穿刺命中',
  nfrg: '爪击与范围冲击',
  nowb: '战争践踏与头顶眩晕',
  ncfs: '举盾与吸收盾',
  ndqn: '闪电束连击',
  uske: '防御姿势与骨甲护盾',
  nssn: '近战突刺与穿甲命中',
}
const els = {
  blood: '左右手',
  clapTarget: '头顶旋圈',
  daze: '头顶眩晕',
  curse: '头顶诅咒',
  unholy: '头顶狂热',
  sleep: '头顶沉睡',
  faerie: '头部',
  renew: '胸部',
  link: '胸部',
  shackle: '胸部',
  frostArmor: '胸部',
  sunderBlade: '右手',
  rage: '双手武器',
  disease: '头部',
  slow: '足下减速',
  chill: '冰冻',
  immolate: '自身献祭',
  venom: '目标毒素与材质染色',
  spin: '原模型旋风与刃光',
  web: '蛛网束缚',
}
const targetArt = {
  Edem: '目标头部灼烧',
  ninf: '目标头部灼烧',
  Ekee: '范围三波治疗星光',
  Udea: '亡魂弹道和命中特效',
  ugar: '收翼与石像形态',
}
const rows = []
for (const [k, original] of Object.entries(roster)) {
  const t = { ...original }
  const unit = { key: k, level: 10, rank: 3 }
  Training.adjust(t, unit)
  const u = units.find((o) => o.id === k)
  const ids = [nativeSkills[k]?.[0], auras[k]?.[0]].filter(Boolean)
  if (!ids.length) {
    assert(support[k], k)
    assert.equal([...u.abilities, ...u.learn].filter((id) => id !== 'Aihn').length, 0, k)
  }
  const linked = ids.map((id) => {
    assert([...u.abilities, ...u.learn].includes(id), k + ' 不具有 ' + id)
    const s = skills.find((x) => x.id === id)
    assert(s, id)
    return '[' + s.name + ' ' + id + '](' + base + '/#skills/' + id + ')'
  })
  if (assets.missiles[k]) assert.equal(assets.fx[assets.missiles[k]].file, u.attacks[0].model, k)
  const attach = trialStatus[k]?.[0]
  const view = [
    castKeys.has(k) ? '独立动作' : '普通动作',
    assets.missiles[k] ? '原弹道' : '',
    els[attach],
    knockups[k] && '击飞、落地眩晕',
    targetArt[k],
    t.passive?.name,
  ].filter(Boolean)
  let text = t.text + (t.passive ? ' ' + t.passive.name + ' · ' + t.passive.note + '。' : '')
  if (t.healBase) {
    const enemy = { ...original }
    Training.adjust(enemy, { ...unit, enemy: true })
    text += ' 敌军基础治疗量为 ' + enemy.healBase + ' 点。'
  }
  const book = '[' + t.name + '](http://127.0.0.1:4180/torch/index.html?book=' + k + ')'
  rows.push(
    '| ' +
      [
        book + ' ' + k,
        linked.join(' / ') || '自设 · ' + support[k],
        view.join('、'),
        t.skill + ' · ' + text,
      ].join(' | ') +
      ' |'
  )
}
for (const id of [
  'Ablo',
  'AHtc',
  'AHab',
  'AEar',
  'AOae',
  'AUau',
  'AUav',
  'AHad',
  'Absk',
  'Amls',
  'Acrs',
  'Auhf',
  'Afae',
  'Arej',
  'Aens',
  'Aweb',
  'AEfk',
  'AOhw',
  'Aven',
  'AUdc',
  'AEim',
  'AEtq',
  'AUim',
]) {
  const arts = skills.find((s) => s.id === id).levels[0].effects
  for (const e of arts) {
    if (e.file.includes('_airtarget') || e.file.endsWith('vampiricauratarget.mdx')) continue
    assert(
      atlas.some((v) => v.file === e.file),
      id + ' 缺失 ' + e.file
    )
  }
}
const head = [
  '# 携炬远征 · 兵种技能核对表',
  '',
  '点击兵种名进入本机图鉴，点「技能」试放。原技能链接打开本机资源库。表中列出成长战役的基础技能，等级与星级带来的额外效果可在图鉴查看。治疗技能另列敌军的单次或每跳基础治疗量。',
  '',
  '共 ' +
    rows.length +
    ' 个兵种，' +
    Object.keys(nativeSkills).length +
    ' 个有本单位的原技能，' +
    Object.keys(support).length +
    ' 个在库中没有独立战斗技能。后者保留自设攻击或防御，并借用相应的资源库表现。',
  '',
  '普通动作表示复用普攻或待机动作。主动技能自动选目标，距离按棋盘格计算。伤害、时间、触发方式和可选目标按远征节奏调整。空中枷锁、诱捕和蛛网亦可用于棋盘地面目标。试放使用单个示范目标，连锁和范围技能需在战场查看完整命中。',
  '',
  '嗜血术的双手分别挂载 bloodlusttarget 和 bloodlustspecial，模型放大 30%。白银重骑、雷霆一击、穿刺分别撞飞、震飞、依次刺飞目标，落地才显示眩晕旋圈。光环随来源存活生效，同名效果不叠加。表内为未装备法强道具时的数值。',
  '',
  '| 远征兵种 | 资源库技能或借用效果 | 试放方式 | 战斗规则 |',
  '| --- | --- | --- | --- |',
]
writeFileSync(new URL('../torch-skills.md', root), head.concat(rows).join('\n') + '\n')
console.log(
  rows.length,
  '个兵种已核验，原技能',
  Object.keys(nativeSkills).length,
  '个，自设',
  Object.keys(support).length,
  '个'
)
