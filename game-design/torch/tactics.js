'use strict'
// 普攻仇恨、技能意图和阵形预览共用评分；选敌本身不修改模拟或消耗随机数。
const Tactics = (() => {
  const profiles = {
    hfoo: ['拦截', 'guard', '从另一翼切入，或先用暮狼骗出护卫'],
    hrif: ['破盾', 'shield', '缴械、诅咒，移开带盾前排露出射手'],
    hsor: ['减速', 'fast', '净化，或引诱她先减速次要打手'],
    ogru: ['拦截', 'guard', '用远程技能压制，避开贴脸施法'],
    otbk: ['收割', 'execute', '缴械或减速，狂暴期间反击'],
    oshm: ['强化', 'near', '驱散嗜血，或缴械受术者'],
    ugho: ['重伤', 'hurt', '净化重伤，改用护盾保命'],
    uske: ['拦截', 'guard', '远程破盾，法术补伤'],
    unec: ['强化', 'armor', '驱散或缴械，利用其自损'],
    esen: ['拦截', 'guard', '分开站位，前排先骗出截击'],
    nhea: ['侦察', 'reveal', '让非隐身前排接战，分离两条射线'],
    edry: ['驱散', 'fast', '分开加速时机，或用不可驱散的被动狂暴'],
    hkni: ['冲锋', 'near', '重甲挡路，身后错开一列'],
    hspt: ['削蓝', 'mana', '无蓝单位挡线，施法者错位'],
    hmtm: ['轰炸', 'cluster', '分散，贴近炮组'],
    hgry: ['贯穿', 'cluster', '错列布阵'],
    hmpr: ['救援', 'near', '沉默祭司，重伤受疗者'],
    hdhw: ['打断', 'caster', '反过来打断龙鹰，或净化枷锁'],
    otau: ['震击', 'near', '分散前排，远程减速'],
    orai: ['束缚', 'raid', '用净化解网，法师仍可读条'],
    owyv: ['重伤', 'hurt', '净化毒矛，利用护盾'],
    odoc: ['救援', 'near', '范围轰炸抱团者，提前沉默巫医'],
    ospw: ['分摊', 'near', '驱散目标的链接，或打范围伤害'],
    nfsp: ['净化', 'near', '先制造非致命异常，逼出净化'],
    uabo: ['重伤', 'near', '拆散阵形，套盾保前排'],
    ugar: ['牵制', 'shoot', '改用破甲物理攻击，或暂时转火'],
    ucry: ['束缚', 'raid', '净化蛛网，原地施法仍可用'],
    umtw: ['轰炸', 'cluster', '分开治疗和主坦，净化重伤'],
    uban: ['致盲', 'fast', '净化，法术主输出不受影响'],
    ufro: ['冻结', 'focus', '驱散或魔法免疫，勿排成一线'],
    emtg: ['嘲讽', 'guard', '外圈施法，驱散嘲讽'],
    nssn: ['突袭', 'mage', '相邻护卫，蛛网、嘲讽'],
    ehpr: ['狙击', 'shoot', '举盾或缴械，拉开两名射手'],
    nhrw: ['破甲', 'armor', '净化，靠护盾吸收伤害'],
    edoc: ['救援', 'guard', '驱散回春、施加重伤'],
    edot: ['破甲', 'armor', '净化或将攻击引到低甲高血单位'],
    Hpal: ['护卫', 'guard', '重伤后骗圣光，或先沉默'],
    Hamg: ['轰炸', 'near', '分散，第二波前沉默'],
    Hmkg: ['震击', 'near', '错开近战，远程压制'],
    Hblm: ['轰炸', 'near', '读条时打断，落地后移动'],
    Obla: ['突袭', 'shoot', '分站，提前束缚，物理射击'],
    Otch: ['震击', 'near', '拉开站位，缴械随从'],
    Ofar: ['连锁', 'cluster', '让治疗者离前排超过 2 格'],
    Oshd: ['救援', 'near', '重伤首目标，沉默或拆开队形'],
    Udre: ['睡眠', 'fast', '净化，切断光环来源'],
    Udea: ['救援', 'execute', '重伤压低救援，沉默阻止双用技能'],
    Ulic: ['冻结', 'cluster', '错位，抗控装备'],
    Ucrl: ['贯穿', 'cluster', '错列，前后错开射线'],
    Emoo: ['轰炸', 'shoot', '突袭或沉默，分开后排'],
    Ekee: ['救援', 'near', '首波前打断，或在两波间沉默'],
    Edem: ['削蓝', 'mana', '摆无蓝前排，法师换侧'],
    Ewar: ['突袭', 'mage', '贴身护卫，两翼留拦截者'],
    nwld: ['突袭', 'isolated', '让盾卫站在同翼，保护射手'],
    nogr: ['震击', 'armor', '拆开前排，减攻速'],
    ohun: ['收割', 'execute', '缴械或趁易伤集火'],
    nggr: ['震击', 'near', '分散后排，留一名坦克承伤'],
    ngnb: ['破甲', 'armor', '净化破甲，交换承伤位置'],
    ngna: ['狙击', 'broken', '净化或举盾，侧翼压弩手'],
    nfrg: ['震击', 'cluster', '不要两名近战并排'],
    nban: ['突袭', 'mage', '侦察箭显形、护卫拦截'],
    nowb: ['震击', 'near', '法师后撤，近战错开'],
    ncfs: ['护盾', 'near', '破盾弹，缴械拖延补盾'],
    nnsw: ['强化', 'raid', '驱散霜甲或换远程输出'],
    nmsc: ['致盲', 'fast', '净化，法术输出'],
    nsgb: ['震击', 'near', '错开阵线，远程压制'],
    ntrg: ['反击', 'near', '远程、法术，避免高速近战贴脸'],
    nfel: ['削蓝', 'mana', '卡住侧路，分开回蓝节奏，法师换翼'],
    ndqn: ['沉默', 'near', '禁咒护符或净化，用次要法师诱导'],
    nba2: ['震击', 'guard', '单前排引开，远程打击'],
    ninf: ['重压', 'cluster', '定身拉开，远程击杀'],
    nsth: ['强化', 'near', '树妖驱散，或给主攻手缴械'],
  }
  const labels = {
    guard: '护卫后排',
    shield: '优先破盾',
    fast: '高速输出',
    near: '最近目标',
    execute: '优先残血',
    hurt: '受疗或残血',
    armor: '重甲前排',
    reveal: '突袭者',
    mana: '高魔法目标',
    cluster: '密集敌人',
    caster: '法师',
    raid: '拦截突袭',
    shoot: '后排射手',
    focus: '队友集火',
    mage: '后排法师',
    isolated: '落单后排',
    broken: '破甲者',
  }
  const raids = new Set(['nban', 'nwld', 'nssn', 'Ewar', 'Obla', 'ugar', 'Edem', 'nfel'])
  const control = new Set(['ndqn', 'uban', 'hdhw', 'Udre', 'Ulic', 'ufro', 'hsor', 'nmsc'])
  const healAt = {
    hmpr: 0.65,
    nfsp: 0.55,
    Hpal: 0.45,
    Oshd: 0.6,
    edoc: 0.6,
    odoc: 0.7,
    Ekee: 0.65,
    Udea: 0.5,
  }
  const position = (u) => u.fight || point(u)
  const distance = (a, b) => cellDistance(position(a), position(b))
  const effect = (o, id) => o.fight?.effects.get(id)
  const state = (o) => o.fight || stats(o)
  const ratio = (o) => (o.fight ? o.fight.hp / o.fight.max : (o.life ?? 1))
  const progress = (o) => {
    const f = state(o)
    return f.cost ? Math.min(1, (f.mp ?? f.mana) / f.cost) : 0
  }
  const busy = (o) => !!o.fight?.castingSpell || !!o.fight?.channel
  const priority = (o) =>
    busy(o)
      ? 5
      : progress(o) >= 0.85 && (o.fight?.skillReady || 0) <= (o.fight?.now || 0) + 1
        ? 3
        : progress(o)
  const threat = (o) => state(o).atk * (o.fight?.haste || 1)
  const best = (list, score, from) => {
    let top = null,
      max = -Infinity
    for (const o of list) {
      const value = score(o) - distance(from, o) * 0.01 - ratio(o) * 0.001 - o.id * 0.0000001
      if (value > max) {
        max = value
        top = o
      }
    }
    return top
  }
  const profile = (o) => {
    const [tag, pref, reply] = profiles[o.key]
    return { tag, pref, reply }
  }
  function guard(u, targets) {
    return targets.find(
      (o) =>
        (o.key === 'hfoo' || o.key === 'esen') &&
        o !== u &&
        o.level >= 3 &&
        (o.fight?.blocks || 0) < (o.key === 'hfoo' && Training.rank(o) >= 2 ? 2 : 1) &&
        !effect(o, 'control') &&
        !effect(o, 'root') &&
        inReach(position(u), position(o), o.key === 'hfoo' && Training.rank(o) === 3 ? 1.5 : 1)
    )
  }
  function spotted(u, opponents) {
    if (u.fight) return !!u.fight.revealed
    return (
      u.key === 'nban' &&
      opponents.some((o) => o.key === 'nhea' && o.level >= 3 && inReach(position(u), position(o), 3))
    )
  }
  function aims(u, targets, allies, skill = false) {
    const f = state(u),
      k = u.key,
      pref = profile(u).pref
    const forced = effect(u, 'taunted')?.source
    if (forced && targets.includes(forced)) return forced
    const startRaid = !skill && raids.has(k) && !u.fight?.num && !u.fight?.intercept && !spotted(u, targets)
    const pool = targets.filter(
      (o) =>
        !effect(o, 'hide') &&
        !effect(o, 'stone') &&
        !(o.fight?.invincible > o.fight?.now) &&
        effect(o, 'control')?.art !== 'sleep'
    )
    const valid = pool.length ? pool : targets
    const reachable = valid.filter((o) => inReach(position(u), position(o), attackRange(f, u.fight?.num)))
    const closest = Math.min(...valid.map((o) => distance(u, o)))
    const choices = skill
      ? valid
      : startRaid
        ? valid.filter(
            (o) => distance(u, o) <= closest + 2.5 && allies.filter((a) => a.fight?.target === o).length < 2
          )
        : reachable.length
          ? reachable
          : valid.filter((o) => distance(u, o) <= closest + 0.5)
    const count = (o) => valid.filter((a) => a !== o && distance(o, a) <= 1.6).length
    return best(
      choices.length ? choices : valid,
      (o) => {
        const g = state(o),
          back = o.pos >= 0 && (o.enemy ? o.pos < 6 : o.pos >= 12),
          isolated = count(o) === 0
        if (skill) {
          if (k === 'hdhw' || k === 'Udre' || k === 'ufro') return priority(o) * 1000 + threat(o)
          if (k === 'Ucrl') {
            const a = position(u),
              b = position(o),
              dx = b.x - a.x,
              dy = b.y - a.y
            return valid.filter((m) => {
              const p = position(m)
              return (
                (p.x - a.x) * dx + (p.y - a.y) * dy >= 0 &&
                Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) < 11 * Math.hypot(dx, dy)
              )
            }).length
          }
          if (['Hamg', 'Hblm', 'Ulic', 'Ofar', 'ndqn'].includes(k))
            return count(o) * 10 + Number(back) + Number(busy(o)) * 3
          if (['nmsc', 'uban', 'hsor'].includes(k)) return threat(o) + (g.haste > 1 ? 200 : 0)
        }
        switch (pref) {
          case 'guard':
          case 'raid':
          case 'reveal':
            return raids.has(o.key) ? 10 : 0
          case 'mana':
          case 'caster':
            return g.cost ? 1 + progress(o) : 0
          case 'mage':
          case 'shoot':
          case 'isolated':
            return (
              Number(back) * 3 +
              Number(isolated) * 2 +
              (pref === 'mage' && g.cost ? 6 : pref === 'shoot' && g.range > 1 ? 5 : 0)
            )
          case 'fast':
            return threat(o)
          case 'hurt':
            return Number(!!effect(o, 'renew')) + 1 - ratio(o)
          case 'execute':
            return (ratio(o) < 0.35 ? 2 : 0) + 1 - ratio(o)
          case 'cluster':
            return count(o)
          case 'focus':
            return allies.filter((a) => a.fight?.target === o).length
          case 'shield':
            return (g.shield ? 100 : 0) + g.armor
          case 'armor':
            return g.armor
          case 'broken':
            return (effect(o, 'armor') ? 50 : 0) - g.armor
          default:
            return 0
        }
      },
      u
    )
  }
  const friendly = new Set(['oshm', 'nsth', 'unec', 'nnsw', 'ospw'])
  const canClean = (o) =>
    [
      'control',
      'silence',
      'wound',
      'disarm',
      'root',
      'curse',
      'slow',
      'poison',
      'armor',
      'faerie',
      'clapSlow',
      'coldFront',
      'chill',
      'taunted',
    ].find((id) => effect(o, id) && !o.fight?.airborne)
  const magicSafe = (o) => effect(o, 'whirl') || effect(o, 'stone') || o.fight?.invincible > o.fight?.now
  function spell(u, targets, allies, c, preview = false) {
    const k = u.key
    const range = ['Obla', 'Hmkg', 'Otch', 'Edem'].includes(k)
      ? 1.6
      : ['Ewar', 'nfel', 'edoc'].includes(k)
        ? 2.5
        : ['Hamg', 'Hblm'].includes(k)
          ? 3.5
          : 3
    const side = allies.filter((o) => inReach(position(u), position(o), range))
    if (k === 'nfsp') {
      const patient = side.find(canClean)
      if (patient) return { o: patient, kind: '净化' }
    }
    if (healAt[k] && c !== 0) {
      const hurt = side.filter(
        (o) => ratio(o) < healAt[k] && !o.fight?.reservedHeal && (k !== 'edoc' || !effect(o, 'renew'))
      )
      if (hurt.length >= (k === 'Ekee' || k === 'odoc' ? 2 : 1)) {
        const patient = best(
          hurt,
          (o) => (k === 'odoc' ? hurt.filter((a) => distance(o, a) <= 1.5).length : 1 - ratio(o)),
          u
        )
        if (k !== 'odoc' || hurt.some((a) => a !== patient && distance(a, patient) <= 1.5))
          return { o: patient, kind: '治疗' }
      }
    }
    if (healAt[k] && k !== 'Udea') return null
    if (friendly.has(k)) {
      const pool = side.filter((o) =>
        k === 'oshm' || k === 'nsth'
          ? !effect(o, 'blood') && !effect(o, 'control')
          : k === 'unec'
            ? ratio(o) > 0.5 && !effect(o, 'unholy')
            : true
      )
      const o = best(
        pool,
        (a) => (k === 'nnsw' ? -state(a).armor : k === 'ospw' ? 1 - ratio(a) : threat(a)),
        u
      )
      return o ? { o, kind: '强化' } : null
    }
    const forced = effect(u, 'taunted')?.source
    let pool = targets.filter(
      (o) =>
        inReach(position(u), position(o), range) &&
        !magicSafe(o) &&
        !effect(o, 'hide') &&
        (!forced || forced === o || forced.fight?.hp <= 0)
    )
    if (control.has(k))
      pool = pool.filter(
        (o) => !o.fight?.reservedControl && !(o.fight?.stun > o.fight?.now + 0.35) && !effect(o, 'silence')
      )
    if (k === 'ndqn' || k === 'uban') {
      const o = best(
        pool.filter((a) => state(a).cost && (preview || priority(a) >= 3)),
        (a) => priority(a) * 10 + (healAt[a.key] ? 2 : control.has(a.key) ? 1 : 0),
        u
      )
      if (o) return { o, kind: '沉默' }
    }
    if (k === 'nfel') {
      const o = best(
        pool.filter((a) => state(a).cost && !busy(a) && progress(a) > 0),
        progress,
        u
      )
      return o ? { o, kind: '削蓝' } : null
    }
    const o = aims(u, pool, allies, true)
    // 职业标签描述主要威胁，不能拿它替代有条件触发的法术。
    const fallback = k === 'ndqn' ? '灼魂锁链' : k === 'Udea' ? '死亡缠绕' : profile(u).tag
    return o ? { o, kind: fallback } : null
  }
  function intent(u, team) {
    const target = aims(u, team, foes)
    if (!target) return {}
    const revealed = spotted(u, team)
    const defender = raids.has(u.key) && !revealed && guard(target, team)
    const plan = state(u).cost || u.key === 'nfel' ? spell(u, team, foes, chapter, true) : null
    return { target, defender, v: defender || target, plan, revealed }
  }
  function drag(pick, pos, swap, items = pick.items) {
    const team = party
      .map((o) => (o === pick ? { ...o, pos, items } : o === swap ? { ...o, pos: pick.pos } : o))
      .filter((o) => o.pos >= 0)
    const traces = []
    for (const enemy of foes) {
      const { defender, target, plan, v, revealed } = intent(enemy, team)
      if (!target) continue
      if (
        plan?.o.id === pick.id &&
        ['沉默', '削蓝', '打断', '睡眠', '束缚', '冻结', '减速'].includes(plan.kind)
      ) {
        traces.push({
          order: 0,
          from: enemy,
          to: plan.o,
          color: '#ffde70',
          dash: true,
          note: title(enemy) + ' · ' + plan.kind,
        })
      }
      if (defender && (defender.id === pick.id || target.id === pick.id)) {
        traces.push({
          order: 1,
          from: enemy,
          to: defender,
          color: '#77f6be',
          note: defender.id === pick.id ? '保护' + title(target) : title(defender) + '可拦截',
        })
      } else if (v?.id === pick.id) {
        const raid = raids.has(enemy.key) && !revealed
        traces.push({
          order: raid ? 2 : 3,
          from: enemy,
          to: v,
          color: '#ff8466',
          note: title(enemy) + (revealed ? '已被侦察' : raid ? '将突袭' : '锁定'),
        })
      }
    }
    const arrows = traces.sort((a, b) => a.order - b.order).slice(0, 2)
    if (arrows.length) {
      const bits = arrows.map(({ from, to, color, dash }, i) => {
        const a = camera.project(point(from)),
          b = camera.project(point(to))
        const dx = b.x - a.x,
          dy = b.y - a.y,
          norm = Math.hypot(dx, dy) || 1
        return `<defs><marker id="threat-${i}" markerWidth="5" markerHeight="5" refX="4.8" refY="2.5" orient="auto"><path d="M0 0L5 2.5L0 5Z" fill="${color}"/></marker></defs><path d="M${a.x} ${a.y - 1}L${b.x - (dx * 4) / norm} ${b.y - (dy * 4) / norm - 1}" stroke="${color}" stroke-width=".55" stroke-dasharray="${dash ? '1.4 1' : 'none'}" marker-end="url(#threat-${i})"/>`
      })
      $('army').insertAdjacentHTML(
        'beforeend',
        `<svg class="intent-trace" viewBox="0 0 100 100" preserveAspectRatio="none">${bits.join('')}</svg>`
      )
    }
    return arrows[0]?.note || ''
  }
  function tip(u) {
    const { tag, pref, reply } = profile(u)
    return `<div class="order-note"><b>${tag} · ${labels[pref]}</b><small>应对　${reply}</small></div>`
  }
  return { aims, profile, spell, intent, drag, guard, tip, raids, canClean, magicSafe, control }
})()
