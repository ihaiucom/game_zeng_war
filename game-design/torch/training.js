'use strict'
// 新远征按单位记录经验。初版存档和短流程演示保留分支合成。
const Training = (() => {
  // 转职选项、Lv.2 / Lv.3 / Lv.5 / Lv.10、二星和三星强化。
  const lines = {
    hfoo: [
      ['hkni', 'hspt'],
      '举盾 85 点，远程减伤 30%',
      '护卫相邻后排一次',
      '盾击打断身边施法，冷却 6 秒',
      '首次护卫全队获盾 60',
      '护卫可挡两次，盾击眩晕 0.7 秒',
      '护卫范围 1.5 格，盾击震晕周围敌人',
    ],
    hrif: [
      ['hmtm', 'hgry'],
      '第三发穿甲，造成 1.5 倍伤害',
      '穿甲弹对护盾额外造成 70 伤害',
      '击破护盾追加一枪 65% 伤害',
      '第六发齐射所有敌人 65% 伤害',
      '穿甲弹增至 2 倍',
      '每两发一次穿甲弹',
    ],
    hsor: [
      ['hmpr', 'hdhw'],
      '减速术持续 3 秒',
      '减速额外削减 10 护甲',
      '优先驱散目标的攻速增益',
      '减速术额外冻结 1 秒',
      '减速持续 5 秒',
      '同时减速邻近敌人',
    ],
    ogru: [
      ['otau', 'orai'],
      '野蛮之力，生命 +70',
      '首击肩撞眩晕 0.6 秒',
      '近身打断施法，冷却 6 秒',
      '半血时战吼，全队攻速 +25% 持续 4 秒',
      '肩撞附加 75 伤害',
      '打断成功获得 120 护盾',
    ],
    otbk: [
      ['owyv', 'odoc'],
      '每三击狂暴 3 秒，攻速 +50%，承伤 +40%',
      '狂暴期间攻击 +10%',
      '狂暴结束获盾 75',
      '狂暴期间额外投出一矛，造成 55% 伤害',
      '每两击触发狂暴',
      '狂暴额外承伤降至 10%',
    ],
    oshm: [
      ['ospw', 'nfsp'],
      '嗜血提高攻速 35%、移速 20%，持续 5 秒',
      '为受术者授予 45 护盾',
      '嗜血先解除缴械或减速',
      '同时为另一人施放嗜血',
      '嗜血延长至 7 秒',
      '受术者再获 90 护盾',
    ],
    ugho: [
      ['uabo', 'ugar'],
      '每两击攻速 +25%，持续 2.6 秒',
      '撕裂施加重伤 3 秒',
      '对重伤者额外造成 25% 普攻伤害',
      '击杀后全队获盾 65',
      '重伤延长至 5 秒',
      '重伤蔓延至周围 1.5 格',
    ],
    uske: [
      ['ucry', 'umtw'],
      '首次出击获得 95 骨甲',
      '首次破盾缴械最近敌人 1.2 秒',
      '破盾保护最低血友军 90 护盾',
      '半血再生骨甲 150',
      '初始骨甲 +85',
      '破盾缴械范围扩大至 2 格内全体',
    ],
    unec: [
      ['uban', 'ufro'],
      '邪恶狂热，攻速 +50%，每秒损失 8 生命，持续 4 秒',
      '每第三击破甲 10',
      '施法清除诅咒或缴械',
      '狂热目标免受自身消耗',
      '狂热延长至 6 秒',
      '受术者获得 130 护盾',
    ],
    esen: [
      ['emtg', 'nssn'],
      '每两击月刃弹射一人',
      '拦截相邻队友遭遇的突袭',
      '拦截令突袭者定身 1.2 秒',
      '每击弹射',
      '额外弹射一人',
      '弹射打断读条，冷却 6 秒',
    ],
    nhea: [
      ['ehpr', 'nhrw'],
      '向另一人补射 45% 伤害',
      '开场揭露 3 格内隐匿敌人',
      '首次命中突袭者束缚 1.2 秒',
      '每四击额外齐射全场 45% 伤害',
      '补射提高至 65%',
      '补射同时削甲 10',
    ],
    edry: [
      ['edoc', 'edot'],
      '每第三击施加慢毒，持续 3 秒',
      '每次施毒驱散一个强化',
      '无增益可驱散时净化友军',
      '每击施毒',
      '每两击施毒',
      '施毒附带重伤 3 秒',
    ],
  }
  const thresholds = [0, 10, 20, 40, 60, 80, 100, 120, 150, 180]
  const heroes = new Set(factions.flatMap((f) => f.heroes))
  const roots = Object.keys(lines)
  const origin = Object.fromEntries(roots.flatMap((k) => lines[k][0].map((v) => [v, k])))
  const bases = (army) => roots.filter((k) => roster[k].faction === army.id)
  const modern = () => !!Adventure.modern?.()
  const rank = (u) => u.rank ?? (modern() && lines[u.key] ? 1 : roster[u.key].stars || 1)
  const level = (xp) => thresholds.filter((v) => v <= xp).length
  const keyOf = (u) => u.trainingKey || origin[u.key] || u.key
  const required = (u) => (rank(u) === 1 ? 2 : 3)
  function student(id, key, pos, items = []) {
    return {
      ...unit(id, key, pos, items),
      rank: heroes.has(key) || origin[key] ? 3 : 1,
      xp: 0,
      level: 1,
    }
  }
  function start(army, seed) {
    const allies = factions.filter((f) => f.id !== army.id)
    const other = allies[Math.floor(Road.random(seed ^ 0x53cb14)() * allies.length)]
    return [...bases(army), ...bases(other).slice(0, 2)].map((key, i) =>
      student(i + 1, key, [3, roster[key].range === 1 ? 1 : 13, 16, -1, -2][i], [[0, 1], [2], [3]][i])
    )
  }
  // 胜利结算前先算好所有经验，避免先结算者提高后结算者的追赶上限。
  function catchUp(u, team) {
    const mentor = team.reduce(
      (best, o) =>
        o.key === u.key && !o.enemy && o.life > 0 && o.level > u.level ? Math.max(best, o.xp) : best,
      0
    )
    return Math.min(30, Math.max(0, mentor - u.xp - 10))
  }
  // 调用方先结算伤亡。候补只提供追赶参照，自己不升级。
  function train(team) {
    const changes = []
    const rewards = team.filter((u) => u.pos >= 0 && !u.enemy && u.life > 0).map((u) => [u, catchUp(u, team)])
    for (const [u, bonus] of rewards) {
      const previous = u.level
      u.xp = Math.min(thresholds.at(-1), u.xp + 10 + bonus)
      u.level = level(u.xp)
      if (u.level > previous) {
        const duplicate = team.some((o) => o !== u && o.key === u.key)
        const place = duplicate ? ['前', '中', '后'][Math.floor(u.pos / 6)] + ((u.pos % 6) + 1) + ' ' : ''
        changes.push(place + roster[u.key].name + ' Lv.' + u.level + (bonus ? '（追赶 +' + bonus + '）' : ''))
      }
    }
    return changes
  }
  const fusionRule =
    '同兵种可跨级升星。两名一星合二星，仅主单位需达 Lv.3。三名二星合三星。保留主单位的等级和经验。'
  // 等级门槛只检查发起升二星的主单位，场上和候补的材料都不限等级。
  const matching = (a, b) => !b.enemy && a.key === b.key && rank(a) === rank(b)
  const canInitiate = (u) => rank(u) === 2 || (rank(u) === 1 && u.level >= 3)
  function canFuse(u, list) {
    return (
      !!lines[u.key] &&
      !u.enemy &&
      canInitiate(u) &&
      list.includes(u) &&
      new Set(list.filter((o) => matching(u, o))).size >= required(u)
    )
  }
  function merge(u, group) {
    if (group.length !== required(u) || !canFuse(u, group)) return false
    const items = [u, ...group.filter((o) => o !== u)].flatMap((o) => o.items.filter((i) => i !== null))
    u.life = group.reduce((s, o) => s + (o.life ?? 1), 0) / group.length
    u.items = items.concat(null, null, null).slice(0, 3)
    u.rank++
    return true
  }
  function retrain(u, key) {
    if (!u || u.enemy || rank(u) !== 3 || !lines[u.key]?.[0].includes(key)) return false
    u.trainingKey = u.key
    u.key = key
    return true
  }
  const canLead = (u, k) =>
    u.pos >= 0 &&
    !u.enemy &&
    rank(u) === 3 &&
    !heroes.has(u.key) &&
    heroes.has(k) &&
    roster[u.key].faction === roster[k].faction
  function draw(n, team, army, c, used) {
    const r = Road.random(n.seed ^ 0x7fa171),
      cards = []
    function pick(pool) {
      const keys = pool.filter((k) => !cards.includes(k))
      if (keys.length) cards.push(keys[Math.floor(r() * keys.length)])
    }
    const local = bases(army)
    pick(local)
    pick(roots.filter((k) => !local.includes(k)))
    if (c === 2 && n.kind === 'elite' && !used)
      pick([...heroes].filter((k) => team.some((o) => canLead(o, k))))
    if (cards.length < 3) pick(roots)
    return Road.shuffled(cards, r)
  }
  function enemies(n, c, d) {
    const list = Road.enemies(n, c, d)
    for (const u of list) {
      if (c === 0 && u.key === 'odoc') u.key = list.some((o) => o.key === 'ohun') ? 'oshm' : 'ohun'
      if (c === 1 && n.kind === 'elite' && n.row >= 5 && u === list.at(-1)) u.key = 'ndqn'
      u.rank = heroes.has(u.key)
        ? 3
        : c === 0
          ? n.row >= 7 || u.leader || (n.row >= 3 && u === list[0])
            ? 2
            : 1
          : c === 2 && u === list[0]
            ? 3
            : 2
      u.level = Math.max(u.level, 1 + c * 3 + Math.floor(n.row / 4) + (u.leader ? 1 : 0))
      // 敌军已从关卡曲线获得数值成长。等级只额外决定技能，不重复乘玩家星级。
      // 调整无治疗开局和首领随从的压力；第一章先给基础兵攒经验。
      const earlyBoss = c === 0 && n.kind === 'boss'
      u.lifeScale *= earlyBoss ? 0.83 : [0.98, 0.93, 0.93][c]
      u.attackScale *= earlyBoss ? 0.82 : [0.92, 0.91, 0.92][c]
    }
    return list
  }
  const limitGear = (i, c) => (!gear[i].mend && !gear[i].leech) || c === 2 || (c === 1 && i === 34)
  const torchText = (role) =>
    modern() && role === '支援' ? '第 3 秒保护两名伤势最重的队友，各 +55 护盾' : torch[role]
  const text = {
    hspt: '每次命中燃烧最多 15 点魔法，造成等量法术伤害并获得等量护盾。',
    hmpr: '为 3 格内生命低于 65% 的友军治疗 90 点。',
    nfsp: '优先净化 3 格内一名队友，否则治疗生命低于 55% 的友军 80 点。',
    odoc: '两名低于七成生命的友军靠近时放置治疗结界，1.5 格内回复两次，每次 35 点。',
    edoc: '使 2.5 格内低于六成生命的友军在 4 秒内每秒恢复 35 点，不与已有回春叠加。',
    Ekee: '至少两名友军生命低于 65% 时引导三波，3 格内友军每波恢复 28 点。沉默或硬控可打断。',
    Hpal: '治疗 3 格内生命低于 45% 的友军 130 点，并使其免伤 0.85 秒。',
    Oshd: '治疗生命低于六成的友军 110 点，弹至其 2 格内另外两名伤员，每跳衰减 30%。',
    Udea: '优先治疗生命低于半数的友军 120 点，否则造成 165 点法术伤害。',
    owyv: '每第三击令目标中毒并重伤 3 秒，每秒受到 52 点伤害，受疗降低 40%。',
    uabo: '每两击使 1.6 格内的敌人感染瘟疫，每秒 44 点伤害，重伤 3 秒。',
    umtw: '每三击使目标周围 1.5 格内敌人受到 3 次瘟疫伤害，每次 46 点，附带重伤。',
    ucry: '每两击束缚目标 1.4 秒并削甲 10。无法移动，仍可攻击和施法。',
    orai: '每两击束缚 1.8 秒并缴械 1.4 秒，额外造成 80 点伤害。仍可施法。',
    uban: '优先用寂静咒沉默读条或即将施法者 1.6 秒。没有合适目标时施加诅咒，每三次攻击落空一次，持续 6 秒。',
    ndqn: '优先打断引导或沉默即将施法的敌人 1.6 秒。等待 1 秒仍无目标则以锁链打击两人。',
    nfel: '优先烧掉 2.5 格内即将施法者最多 30 点魔法，造成等量伤害，冷却 5 秒。',
    nsth: '使一名队友攻速 +35%，移速 +20%，持续 5 秒。',
    Edem: '灼烧 1.6 格内敌人，每秒 72 点伤害，持续 3 秒。燃烧附近魔法最高者 25 点魔法。',
    emtg: '每三击获得 195 点护盾并嘲讽 2 格内敌人 1.8 秒。',
    ospw: '为三名邻近友军各加 45 护盾，4 秒内共同分摊 30% 伤害。',
    Udre: '优先沉睡施法者，其次高威胁敌人，最长 2.4 秒，受伤苏醒。',
  }
  function adjust(t, u) {
    const k = u.key,
      lv = u.level || 1,
      r = rank(u)
    t.level = lv
    t.stars = r
    if (text[k]) t.text = text[k]
    if (k === 'ndqn') {
      t.skill = '寂静咒 · 灼魂锁链'
      t.cost = 55
      t.cooldown = 6
    }
    if (k === 'uban') {
      t.skill = '寂静咒 · 诅咒'
      t.cooldown = 5
    }
    if (k === 'nfsp') t.skill = '净化 · 治疗术'
    if (k === 'Udea') t.passive = { ...t.passive, note: '移速 +10%' }
    if (k === 'Udre') t.passive = { ...t.passive, note: '近战普攻吸血 10%' }
    if (lines[k]) {
      if (k === 'hsor' || k === 'otbk') {
        const factor = u.enemy ? u.lifeScale || 1 : 1
        t.hp -= Math.round((roster[k].hp - (k === 'hsor' ? 425 : 410)) * factor)
        t.atk -= Math.round((roster[k].atk - (k === 'hsor' ? 52 : 60)) * (u.enemy ? u.attackScale || 1 : 1))
      }
      if (k === 'ogru' && lv < 2) t.hp -= 70
      if (lv < 2) {
        t.cost = 0
        t.skill = '基础攻击'
        t.text = 'Lv.2 解锁' + roster[k].skill + '。'
      } else t.text = lines[k][1] + '。'
      if (k === 'ugho' && lv >= 2) t.skill = '撕裂狂热'
      if (k === 'hfoo' && lv >= 2) t.skill = '举盾防御'
    }
    if (!u.enemy) {
      // 不死族近战需要撑到首个击杀，才有机会触发亡魂护盾。
      if (k === 'ugho') {
        t.hp += 65
        t.armor += 4
      }
      if (k === 'uske') {
        t.hp += 45
        t.res += 3
      }
      const major = !!lines[k]
      const factor = major ? [0, 1, 1.4, 1.95][r] : heroes.has(k) ? 1 : 1.23
      t.hp = Math.round(t.hp * factor * (1 + 0.057 * (lv - 1)))
      t.atk = Math.round(
        t.atk * (major ? [0, 1, 1.27, 1.7][r] : heroes.has(k) ? 1 : 1.13) * (1 + 0.05 * (lv - 1))
      )
      t.armor += Math.floor(lv / 2) + (r - 1) * 3
      t.res += Math.floor(lv / 3) + (r - 1) * 2
    }
    if (lines[k] && lv >= 6) {
      t.armor += 4
      t.res += 4
    }
  }
  function record(u, book = false) {
    const key = u.key,
      data = lines[key]
    if (!modern() || (!data && (book || u.enemy || !u.level))) return ''
    const lv = book ? 0 : u.level || 1,
      r = book ? 0 : rank(u)
    const xp = u.xp ?? 0,
      next = thresholds[lv]
    const bar = book
      ? ''
      : `<header><b>Lv.${lv} · ${title(u)}</b><span>${u.enemy ? '敌军技能' : lv === 10 ? '满级' : xp + ' / ' + next + ' 经验'}</span></header>${!u.enemy && lv < 10 ? `<progress max="${next - thresholds[lv - 1]}" value="${Math.max(0, xp - thresholds[lv - 1])}"></progress>` : ''}`
    if (!data) return `<div class="training">${bar}<small>保留转职或晋升前的个人经验</small></div>`
    const bonus = book || u.enemy ? 0 : catchUp(u, party)
    const others = book || u.enemy || r === 3 ? [] : party.filter((o) => o.id !== u.id && matching(u, o))
    const desc = [
      [2, data[1]],
      [3, data[2]],
      [5, data[3]],
      [6, '坚韧 · 护甲与魔抗各 +4'],
      [10, data[4]],
    ]
    return `<div class="training">${bar}${book ? `<b>上阵获胜并存活 +10 经验，追赶最多另加 30<br>${fusionRule}</b>` : bonus ? `<small>上阵存活获胜预计 +${10 + bonus} 经验，含追赶 +${bonus}</small>` : ''}
    ${desc.map(([n, text]) => `<p class="${lv >= n || book ? 'known' : ''}"><b>Lv.${n}</b>${text}</p>`).join('')}
    ${[2, 3].map((n) => `<p class="${r >= n || book ? 'known' : ''}"><b>${'★'.repeat(n)}</b>${data[n + 3]}</p>`).join('')}
    ${book || u.enemy ? '' : `<small>${r === 3 ? '第二章起可花 90 金转职，也可保留原兵种' : (r === 1 ? '升二星 · 主单位 Lv.3，材料不限等级' : '升三星 · 同兵种二星，不限等级') + ' · ' + fusionProgress(u)}</small>`}${others.length ? `<small>其他同星${title(u)}　${others.map((o) => where(o) + ' Lv.' + o.level).join('、')}</small>` : ''}</div>`
  }
  function fuseTip(u) {
    const group = inputs(u),
      materials = group.slice(1),
      highest = materials.at(-1),
      warning = highest?.level > u.level
        ? `<p class="note"><b>将消耗 Lv.${highest.level} 的${title(highest)}。要保留它的等级，请从${where(highest)}发起升星。</b></p>`
        : '',
      { kept, extra } = inheritance(u),
      next = { ...u }
    merge(next, [next, ...materials])
    return `<div class="source">${group.map((o) => model(o.key)).join('')}<span>Lv.${u.level} ${title(u)}<small>${stars(u)} ×${group.length} → ${stars(next)}</small></span></div>
    <h4>${lines[u.key][next.rank + 3]}</h4>${attrGrid(stats(next), stats(u))}
    <p class="note">主单位 · ${where(u)} · 保留 Lv.${u.level}（${u.xp} 经验）<br>合成后生命 ${Math.round(next.life * 100)}%<br>${kept.length ? '继承 ' + kept.map((i) => gear[i].name).join('、') : '未穿戴装备'}${extra.length ? '，' + extra.map((i) => gear[i].name).join('、') + ' 退回背包' : ''}</p>
    <p class="note">消耗 ${materials.map((o) => where(o) + ' · Lv.' + o.level).join('、')}<br>上阵人数 ${deployed().length} → ${deployed().length - materials.filter((o) => o.pos >= 0).length}</p>${warning}
    <div class="actions">${btn('back', '返回', 'action')}${btn('evolve:' + u.id + ':' + u.key, '确认升至 ' + next.rank + ' 星', 'action green')}</div>`
  }
  function retrainTip(u) {
    return `<p class="note">${title(u)} · Lv.${u.level} · 保留位置、等级、星级、伤势与装备<br>新职业将替换全部原兵技能，转职后无法撤销。</p><div class="branches">${lines[
      u.key
    ][0]
      .map((k) => {
        const t = stats({ ...u, key: k })
        return `<section><div class="mini-model">${model(k)}</div><h4>${t.name}</h4>${role(t)}${attrGrid(t, stats(u))}${skill(t)}${u.items.includes(0) ? '<p>持炬 · ' + torchText(t.role) + '</p>' : ''}${btn('retrain:' + u.id + ':' + k, '转职 · 90 金', 'action green', coins < 90 ? 'disabled' : '')}</section>`
      })
      .join('')}</div><div class="actions">${btn('back', '保留' + title(u), 'action')}</div>`
  }
  function gearText(i) {
    if (!modern()) return gear[i].text
    if (i === 28) return '每战抵消第一次沉默。'
    if (gear[i].leech) return '第三章开放 · 普攻吸血 ' + gear[i].leech + '，每秒最多一次。'
    if (gear[i].mend)
      return (
        (i === 24 || i === 34 ? '第二' : '第三') +
        '章开放 · 每第三击为生命低于 55% 的队友治疗 ' +
        (i === 25 ? 85 : i === 38 ? 60 : 45) +
        '，同目标冷却 5 秒。'
      )
    return gear[i].text
  }
  return {
    record,
    fuseTip,
    retrainTip,
    gearText,
    lines,
    roots,
    heroes,
    origin,
    bases,
    modern,
    rank,
    level,
    keyOf,
    required,
    student,
    start,
    train,
    catchUp,
    fusionRule,
    matching,
    canInitiate,
    canFuse,
    merge,
    retrain,
    canLead,
    draw,
    enemies,
    limitGear,
    torchText,
    adjust,
    thresholds,
  }
})()
