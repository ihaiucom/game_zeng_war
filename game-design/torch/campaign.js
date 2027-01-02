'use strict'
const Adventure = (() => {
  const params = new URLSearchParams(location.search)
  const enabled = params.get('preview') !== '1'
  const inLobby = enabled && params.get('lobby') === '1'
  function lobbyButton(compact = false) {
    if (!inLobby) return ''
    return btn(
      'lobby',
      sym('back') + (compact ? ' 大厅' : ' 返回游戏大厅'),
      compact ? '' : 'to-lobby',
      'aria-label="返回游戏大厅"'
    )
  }
  const SAVE = 'torch.run.v1',
    LOG = 'torch.results.v1',
    THREE_STAR = 'torch.threeStarCount'
  const over = () => run && ['win', 'lose'].includes(run.phase)
  let run = null,
    route = [],
    draft = faction,
    difficulty = 1,
    focus,
    storageOK = true
  const modern = () => enabled && (!run || !!run.xp)
  const recruitUnit = (id, key, pos) =>
    modern() ? Training.student(id, key, pos, run?.xp) : unit(id, key, pos)
  const enemies = (...args) => (modern() ? Training.enemies(...args) : Road.enemies(...args))
  function read(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback
    } catch {
      return fallback
    }
  }
  Training.threeStarCount = read(THREE_STAR, 2)
  let records = read(LOG, [])
  if (!Array.isArray(records)) records = []
  function store(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data))
    } catch {
      if (storageOK) notify('无法写入本机存档，请勿刷新')
      storageOK = false
    }
  }
  const current = () => route[run?.trail.at(-1)]
  const totalFloors = chapters.length * Road.floors
  const progress = () => chapter * Road.floors + run.trail.length
  // 路径包含当前节点。奖励领完才将这一战计入已解锁人口，旧存档也能据此补齐。
  function chapterWins(includeCurrent) {
    const path = includeCurrent ? run.trail : run.trail.slice(0, -1)
    return path.reduce((n, id) => n + Number(!!Road.coins[route[id].kind]), 0)
  }
  function earnedLimit(includeCurrent) {
    return Road.deploymentLimit(chapter, chapterWins(includeCurrent), includeCurrent && current().kind === 'boss')
  }
  function expansion(next) {
    return next > limit ? '上阵上限 ' + limit + ' → ' + next : ''
  }
  const format = () =>
    `第${chapters[chapter].num}章 · ${chapters[chapter].title}　${current().row + 1} / ${Road.floors}`
  // 撤退或刷新时保留伤亡，未结算的战斗不能用来反复治疗。
  const members = () =>
    party
      .filter((u) => !u.fight || u.fight.hp > 0)
      .map(({ id, key, pos, items, life = 1, merit = 0, fight, rank, level, trainingKey }) => ({
        id,
        key,
        pos,
        items,
        merit,
        rank,
        level,
        trainingKey,
        life: fight ? Math.min(life, fight.hp / fight.max) : life,
      }))
  function treatment(u) {
    if (!enabled || !run || !mayEdit() || (u.life ?? 1) >= 1) return ''
    const cost = triageCost(u),
      done = run.treated.includes(u.id)
    return btn(
      'treat:' + u.id,
      done
        ? '已包扎 · 下场战斗后可用'
        : `包扎 +${Math.min(stats(u).hp - remaining(u), Math.round(stats(u).hp * 0.4))} 生命 · ${cost} 金`,
      'action medic',
      done || coins < cost ? 'disabled' : ''
    )
  }
  function casualties() {
    const dead = run.report?.units?.filter((o) => o.left === 0) || []
    return dead.length
      ? `<p class="loss-line">阵亡 · ${dead.map((o) => roster[o.key].name).join('、')}　装备已回背包</p>`
      : ''
  }
  const buffs = () =>
    [
      run?.attack ? '全队攻击 +' + run.attack : '',
      run?.health ? '全队生命 +' + run.health : '',
      run?.shield ? '开场护盾 +' + run.shield : '',
      run?.sigil === 'ember' ? '霜火余烬 · 首次寒潮无效' : '',
      run?.sigil === 'rod' ? '避雷星石 · 落雷不再跳跃' : '',
    ]
      .filter(Boolean)
      .join('　')
  const mayEdit = () => !enabled || (!!run && ['prep', 'choose'].includes(run.phase))
  const nowPanel = () => historyStack.at(-1)?.[0]
  const mandatory = { reward: 'reward', visit: 'visit', fail: 'failure', win: 'result', lose: 'result' }
  function save() {
    if (!enabled || !run || (mode !== 'prep' && mode !== 'battle')) return
    const troops = members()
    const lost = !troops.length
    store(SAVE, {
      version: modern() ? 5 : 2,
      run: lost ? { ...run, phase: 'lose' } : run,
      faction: faction.id,
      chapter,
      party: troops,
      kit,
      limit,
      hp,
      coins,
      serial,
      choices,
    })
    if (storageOK) {
      const status = lost
        ? '全军覆没'
        : run.phase === 'win'
          ? '远征凯旋'
          : run.phase === 'lose'
            ? '远征结束'
            : format()
      store('torch.progress', { text: faction.name + ' · ' + status, active: !lost && !over() })
    }
  }
  addEventListener('pagehide', () => {
    if (mode === 'battle') save()
  })
  function setPhase(phase) {
    run.phase = phase
    claim = phase === 'reward'
    advance = phase === 'choose'
    pick = null
    if (!claim) choices = null
  }
  function display() {
    dismiss()
    render()
    const panel = mandatory[run.phase] || (advance ? 'map' : '')
    if (panel) openPanel(panel)
  }
  function load(data) {
    if (![1, 2, 3, 4, 5].includes(data?.version)) return false
    const army = factions.find((f) => f.id === data.faction)
    const a = data.run
    if (
      !army ||
      !a ||
      !chapters[data.chapter] ||
      !Road.levels[a.difficulty] ||
      !Array.isArray(data.party) ||
      (!data.party.length && a.phase !== 'lose') ||
      ![...Object.keys(mandatory), 'choose', 'prep'].includes(a.phase) ||
      !Array.isArray(data.kit) ||
      !data.kit.every((i) => gear[i])
    )
      return false
    const units = data.party
    const validXP = (v) => Number.isInteger(v) && v >= 0 && v <= Training.thresholds.at(-1)
    if (
      (data.version === 3 || data.version === 5) &&
      (!a.xp || typeof a.xp !== 'object' || Array.isArray(a.xp) ||
        !Object.entries(a.xp).every(([key, xp]) => Object.hasOwn(roster, key) && validXP(xp)))
    )
      return false
    if (data.version === 4 && !units.every((u) => validXP(u.xp))) return false
    if (data.version >= 3 && units.some((u) => u.rank != null && ![1, 2, 3].includes(u.rank))) return false
    if (
      !units.every(
        (u) =>
          Object.hasOwn(roster, u.key) &&
          (u.trainingKey == null || Object.hasOwn(roster, u.trainingKey)) &&
          Number.isInteger(u.pos) &&
          u.pos >= -Road.benchSize &&
          u.pos < 18 &&
          Array.isArray(u.items) &&
          u.items.length === 3 &&
          u.items.every((i) => i === null || data.kit.includes(i))
      ) ||
      new Set(units.map((u) => u.pos)).size !== units.length ||
      new Set(units.map((u) => u.id)).size !== units.length
    )
      return false
    if (data.version === 1) a.oldRoad = true
    a.treated ??= []
    const board = Road.build(a.seed, data.chapter, a.oldRoad)
    if (
      !a.trail?.length ||
      a.trail[0] !== 0 ||
      !a.trail.every((id, i) => board[id] && (!i || board[a.trail[i - 1]].next.includes(id)))
    )
      return false
    if (
      a.phase === 'reward' &&
      (!Array.isArray(data.choices) ||
        data.choices.length !== 3 ||
        !data.choices.every((k) => Object.hasOwn(roster, k)))
    )
      return false
    route = board
    run = a
    faction = draft = army
    difficulty = a.difficulty
    chapter = data.chapter
    // v3 和 v5 已按兵种存储。v4 用同一来源兵种的最高经验，避免降级或重复累加。
    if (data.version < 3) delete run.xp
    if (data.version === 4) {
      run.xp = {}
      for (const u of units) {
        const key = Training.keyOf(u)
        run.xp[key] = Math.max(run.xp[key] ?? 0, u.xp)
      }
    }
    delete run.individualXP
    party = units.map((u) => {
      const restored = unit(u.id, u.key, u.pos, u.items)
      if (modern()) {
        Object.assign(restored, {
          rank: u.rank ?? (Training.lines[u.key] ? 1 : 3),
          trainingKey: u.trainingKey,
          ...Training.progress(u, run.xp),
        })
      }
      restored.life = u.life > 0 && u.life <= 1 ? u.life : 1
      restored.merit = u.merit ?? (a.phase === 'reward' && data.choices?.includes(roster[u.key].hero) ? 4 : 0)
      return restored
    })
    ;({ kit, hp, coins, serial, choices } = data)
    const earned = earnedLimit(a.phase === 'choose' || a.phase === 'win')
    limit = Math.max(earned, Number.isInteger(data.limit) && data.limit <= 10 ? data.limit : 0)
    setPhase(a.phase)
    foes = ['prep', 'fail'].includes(a.phase) ? enemies(current(), chapter, run.difficulty) : []
    return true
  }
  function boot() {
    if (!enabled) {
      reset()
      return
    }
    mode = 'prep'
    intro = false
    chapter = 0
    hp = 100
    coins = 0
    limit = Road.deploymentLimit(0, 0)
    party = []
    foes = []
    kit = []
    pick = claim = advance = null
    historyStack = []
    let restored = false
    try {
      restored = load(read(SAVE, null))
    } catch {
      run = null
    }
    if (restored) display()
    else {
      render()
      openPanel('launch')
    }
  }
  function start(seed) {
    Sfx.stop()
    runToken++
    clearTimeout(toastClock)
    $('toast').hidden = true
    faction = draft
    run = {
      xp: {},
      seed: seed ?? Math.floor(Math.random() * 4294967296),
      difficulty,
      trail: [],
      log: [],
      wins: 0,
      losses: 0,
      elite: 0,
      heroes: 0,
      treated: [],
      casualties: 0,
      shield: 0,
      attack: 0,
      health: 0,
      report: null,
    }
    mode = 'prep'
    intro = false
    serial = 10
    chapter = 0
    limit = Road.deploymentLimit(0, 0)
    hp = 100
    coins = 60
    party = modern() ? Training.start(faction, run.seed) : campaignParty(faction, run.seed)
    kit = [0, 1, 2, 3]
    route = Road.build(run.seed, chapter)
    enter(0)
  }
  function enter(id) {
    if (id !== 0) TorchCache.check()
    clearTimeout(toastClock)
    $('toast').hidden = true
    run.trail.push(id)
    const n = current()
    foes = enemies(n, chapter, run.difficulty)
    setPhase(foes.length ? 'prep' : 'visit')
    display()
    if (n.row === 0 && chapter >= 3) notify(chapters[chapter].modifier + ' · ' + chapters[chapter].counter)
    else if (foes.length && progress() > 1)
      notify(n.name + ' · ' + Road.types[n.kind][0] + (run.shield ? '　护盾 +' + run.shield : ''))
  }
  function chooseNext(message) {
    run.log.push(current().name)
    setPhase('choose')
    foes = []
    display()
    if (message)
      $('destination').insertAdjacentHTML('afterbegin', `<div class="route-message">${message}</div>`)
  }
  function end(win) {
    setPhase(win ? 'win' : 'lose')
    foes = []
    const result = {
      win,
      seed: run.seed,
      faction: faction.id,
      difficulty: run.difficulty,
      nodes: run.log.length,
      wins: run.wins,
      losses: run.losses,
    }
    records = [result, ...records].slice(0, 20)
    store(LOG, records)
    display()
  }
  function finish(won, report) {
    clearTimeout(toastClock)
    $('toast').hidden = true
    report.victory = won
    run.report = report
    party = settleWounds(party, report)
    run.treated = []
    run.casualties = (run.casualties || 0) + report.units.filter((o) => o.left === 0).length
    run.shield = 0
    if (!won) {
      run.losses++
      if (run.difficulty === 0) run.shield = 80
      hp = Math.max(0, hp - Road.levels[run.difficulty].loss)
      if (!hp || !party.length) return end(false)
      setPhase('fail')
      display()
      return
    }
    run.wins++
    if (modern()) report.growth = Training.train(party, run.xp)
    const n = current()
    if (n.kind === 'elite') run.elite++
    coins += Road.bounty(n)
    if (n.kind === 'boss' && chapter === chapters.length - 1) {
      run.log.push(n.name)
      return end(true)
    }
    choices = modern()
      ? Training.draw(n, party, faction, chapter, run.heroes)
      : Road.offers(n, party, faction)
    setPhase('reward')
    foes = []
    display()
  }
  function afterRecruit(k, change) {
    const next = earnedLimit(true)
    const bonus = expansion(next)
    limit = Math.max(limit, next)
    if (change) run.heroes++
    const message = [
      k === 'skip' ? '' : change ? '晋升 · ' + roster[k].name : roster[k].name + '加入候补',
      bonus,
    ]
      .filter(Boolean)
      .join('　')
    if (change) {
      run.log.push(current().name)
      setPhase('choose')
      foes = []
      dismiss()
      render()
      openPanel('ascended', change)
    } else chooseNext(message)
  }
  function options(n) {
    const offers = []
    const add = (title, note, effect, cost = 0, item = null) =>
      offers.push({ title, note, effect, cost, item })
    const loot = Road.shuffled(
      lootPool.filter((i) => !kit.includes(i) && (!modern() || Training.limitGear(i, chapter))),
      Road.random(n.seed)
    )
    function item(i, price = 0) {
      add(gear[i].name, bonuses(i) + (i >= 15 ? ' · ' + Training.gearText(i) : ''), { item: i }, price, i)
    }
    const guard = () => add('加固营垒', '下一场战斗全队获得 180 点护盾', { shield: 180 })
    const wounded = party.filter((u) => u.life < 1).length
    const heal = () =>
      add('整顿休息', `全队${wounded ? ' ' + wounded + ' 名伤兵' : ''}恢复满血，远征生命 +25`, {
        hp: 25,
        restore: 1,
      })
    if (n.kind === 'cache') {
      loot.slice(0, 2).forEach((i) => item(i))
      add('熔成金币', '带走 100 金币', { coins: 100 })
      if (!loot.length) guard()
    }
    if (n.kind === 'camp') {
      if (hp < 100 || wounded) heal()
      if (n.lane === 0 && n.row <= 2 && loot.length) item(loot[0])
      guard()
      add('操练阵型', '本局全队生命上限 +45', { health: 45 })
    }
    if (n.kind === 'shop') {
      if (modern() && chapter === 1 && !kit.includes(24)) item(24, 120)
      if (modern() && chapter === 0 && !kit.includes(28) && !loot.slice(0, 3).includes(28)) item(28, 95)
      loot.slice(0, 3).forEach((i) => item(i, gear[i].quality === 'legend' ? 150 : 95))
      add('磨砺兵刃', '本局全队攻击 +9', { attack: 9 }, 150)
      if ((!modern() || chapter > 0) && (hp < 100 || wounded))
        add('旅行药剂', '全队恢复 45% 生命，远征生命 +20', { hp: 20, restore: 0.45 }, 65)
      add('帮忙押运', '不购买，获得 35 金币', { coins: 35 })
    }
    if (n.kind === 'event') {
      if (chapter === 0) {
        if (hp > 10) add('签下血契', '远征生命 −10，本局全队攻击 +10', { hp: -10, attack: 10 })
        add('护送旅人', '获得 80 金币，下场全队护盾 +80', { coins: 80, shield: 80 })
      } else if (chapter === 1) {
        if (hp < 100 || wounded) heal()
        add('月井祝祷', '本局全队生命上限 +95', { health: 95 }, 115)
        add('收集月露', '下场全队护盾 +220', { shield: 220 })
      } else if (chapter === 2) {
        add('重铸武器', '本局全队攻击 +15', { attack: 15 }, 165)
        add('淬火披甲', '本局全队生命上限 +60', { health: 60 })
      } else if (chapter === 3) {
        add('点燃余烬', '本章余下每战抵消第一次寒潮', { sigil: 'ember' })
        add('分发热汤', '全队立即恢复 45% 生命，生命上限永久 +60', { restore: 0.45, health: 60 }, 140)
      } else {
        add('架设避雷针', '本章余下每战落雷仅击中首个目标，无法跳跃', { sigil: 'rod' })
        add('引雷淬刃', '本局全队攻击 +18，仍需分散站位', { attack: 18 }, 175)
      }
    }
    return offers
  }
  function visit(i) {
    const o = options(current())[i]
    if (!o || coins < o.cost || run.phase !== 'visit') return
    coins -= o.cost
    if (o.effect.restore) party.forEach((u) => restoreLife(u, o.effect.restore))
    const e = o.effect
    if (e.item != null) kit.push(e.item)
    if (e.sigil) run.sigil = e.sigil
    coins += e.coins || 0
    hp = Math.min(100, hp + (e.hp || 0))
    for (const k of ['health', 'attack', 'shield']) run[k] += e[k] || 0
    Sfx.play('receivegold')
    chooseNext(o.title + (e.item != null ? '已入背包 · 可在布阵时佩戴' : ''))
  }

  function launch() {
    const selected = (yes) => `aria-pressed="${yes}"`
    return `<div class="oath">
   <div class="brand">${sym('flame')}<h1>携炬远征</h1><span>穿过五座遗迹，在风暴之上点燃天火</span></div>
   <div class="vanguard">${[1, 0, 2]
     .map((i) => {
       const k = enabled ? Training.bases(draft)[i] : draft.lines[i][0]
       return btn('folio:' + k, model(k) + '<b>' + roster[k].name + '</b>')
     })
     .join('')}</div>
   <div class="charter">
   <div class="allegiance">${factions.map((f) => btn('draft:' + f.id, sym(f.crest) + f.name, '', selected(f === draft))).join('')}</div>
   <h3>${draft.bond.name}</h3>
   <div class="genesis">${draft.bond.tag}</div>
   <div class="oath-mode">${Road.levels.map((d, i) => btn('difficulty:' + i, d.name, '', selected(i === difficulty))).join('')}</div>
   <p>${Road.levels[difficulty].note}<br>同兵种共享等级 · 两名合二星，${Training.threeStarCount === 2 ? '两' : '三'}名合三星</p>
   ${btn('depart', run && !over() ? '开启新远征' : '开始远征　' + sym('arrow'), 'action green')}
   <nav>${lobbyButton(true) + btn('book', sym('book') + ' 图鉴') + btn('records', sym('map') + ' 战绩') + btn('sound', sym(Sfx.muted ? 'muted' : 'sound') + ' 音效') + (TorchCache.available ? btn('downloads', sym('download') + '<span id="downloadLabel">资源</span>', '', 'aria-label="资源下载"') : '')}</nav>
   </div></div>`
  }
  function visitPage() {
    const n = current()
    const line = {
      cache: '宝箱里藏着旧远征队的遗物，只能带走一样。',
      camp: '围坐火堆旁，天亮之前还能做一件事。',
      shop: '商队即将启程，只能交易一次。',
      event: [
        '古树低语，愿意用一点生命换取力量吗？',
        '月光落入井中，泉水回应了队伍的愿望。',
        '炉火未熄，铁匠愿为全队再挥一次锤。',
        '冰壁下还藏着一簇火种。留下余烬抵御寒潮，还是为伤员熬一锅热汤？',
        '星石能将雷电引入地下，也能将它注入兵刃。',
      ][chapter],
    }
    return `<div class="visit-sign">${sym(Road.types[n.kind][1])}</div><p>${line[n.kind]}</p>
  <div class="provisions">${sym('hp')} ${hp} / 100　${sym('coin')} ${coins}</div>
  ${options(n)
    .map(({ title, note, cost, item }, i) =>
      btn(
        'visitChoice:' + i,
        `${item != null ? icon(gear[item].icon, true) : sym('flame')}<span><b>${title}</b><small>${note}</small></span><em>${cost ? cost + ' 金' : sym('next')}</em>`,
        'option bargain',
        coins < cost ? 'disabled' : ''
      )
    )
    .join('')}`
  }
  function status(n) {
    if (advance && current().next.includes(n.id)) return 'available'
    if (n === current()) return advance ? 'done' : 'now'
    if (run.trail.includes(n.id)) return 'done'
    return n.row <= current().row ? 'bypassed' : ''
  }
  function routeView() {
    const y = (n) => 12 + (Road.floors - 1 - n.row) * 24
    const chart = route
      .map((n) =>
        n.next
          .map((id) => {
            const to = route[id]
            const cls =
              run.trail.includes(n.id) && run.trail.includes(id)
                ? 'used'
                : n === current() && advance
                  ? 'available'
                  : ''
            return `<path class="${cls}" d="M${n.x} ${y(n)} C${n.x} ${y(n) - 12} ${to.x} ${y(to) + 12} ${to.x} ${y(to)}"/>`
          })
          .join('')
      )
      .join('')
    const tabs = route
      .map((n) => {
        const [label, s] = Road.types[n.kind]
        return btn(
          'focusNode:' + n.id,
          sym(s) + `<span>${n.kind === 'boss' ? n.name : label}</span>`,
          'map-node ' + n.kind + ' ' + status(n),
          `style="left:${n.x}%;top:${(y(n) / (Road.floors * 24)) * 100}%" aria-label="第${n.row + 1}层 ${label} ${n.name}"`
        )
      })
      .join('')
    return `<div class="trail-top"><b>${format()}</b>${btn('locate', sym('map') + ' 定位')}</div>
   ${run.oldRoad ? '' : '<div class="lane-names">' + Road.lanes.map((l, i) => `<b>${l.name}<small>${['休整', '寻宝', '精锐'][i]}</small></b>`).join('') + '</div>'}
   <div id="atlas"><div class="route journey" style="aspect-ratio:100/${Road.floors * 24}"><svg viewBox="0 0 100 ${Road.floors * 24}" preserveAspectRatio="none">${chart}</svg>${tabs}</div></div>
   <div id="destination"></div>`
  }
  function locate() {
    const n = current()
    focus = advance && n.next.length ? route[n.next[0]] : n
    const scroller = $('atlas')
    const active = $('atlas').querySelector('[data-do="focusNode:' + focus.id + '"]')
    scroller.scrollTop = active.offsetTop - scroller.clientHeight * 0.63
    inspect(focus)
  }
  function inspect(n) {
    if (!n || !$('destination')) return
    focus = n
    const nextChapter = advance && current().kind === 'boss' && chapter < chapters.length - 1
    const canGo = status(n) === 'available'
    const units = enemies(n, chapter, run.difficulty)
    const lane = run.oldRoad ? null : Road.lanes[n.col]
    const detail = nextChapter && chapters[chapter + 1].counter
      ? chapters[chapter + 1].desc
      : units.length
      ? units.length + ' 名 · ' + units.map(title).join('、') +
        (modern()
          ? ' · ' + [...new Set(units.map((o) => Tactics.profile(o).tag))].slice(0, 2).join(' / ')
          : '') +
        ' · ' +
        Road.bounty(n) +
        ' 金'
      : {
          camp:
            n.lane === 0 && n.row <= 2
              ? '恢复满血、领取装备、训练或获得护盾'
              : '伤兵恢复满血、训练或获得开战护盾',
          event: ['古树契约或护送旅人', '向月井许愿，获得生命或护盾', '重铸武器或淬火披甲', '抵挡首轮寒潮或为全队疗伤', '截断连锁落雷或强化全队攻击'][chapter],
          cache: '挑选一件装备或带走金币',
          shop: '用金币购买装备、强化或补给',
        }[n.kind]
    const hint = nextChapter
      ? '通往 ' + chapters[chapter + 1].title
      : canGo
        ? '可前往'
        : status(n) === 'done'
          ? '已完成'
          : n === current()
            ? '当前位置'
            : status(n) === 'bypassed'
              ? '已错过'
              : '预览'
    for (const b of $('atlas').querySelectorAll('button'))
      b.setAttribute('aria-pressed', b.dataset.do === 'focusNode:' + n.id)
    $('destination').innerHTML =
      `<b>${n.row + 1} · ${n.name} <small>${hint}</small></b><p>${nextChapter && chapters[chapter + 1].counter ? '' : lane ? '<strong>' + lane.name + ' · ' + lane.note + '</strong><br>' : n.kind === 'boss' ? Road.bossTips[chapter] + '<br>' : ''}${detail}</p><div class="actions">
   ${btn('dismiss', advance ? '整备队伍' : mode === 'battle' ? '继续战斗' : '返回战场', 'action' + (advance ? '' : ' green'))}
   ${nextChapter ? btn('travel:next', '进入第' + chapters[chapter + 1].num + '章', 'action green') : advance ? (canGo ? btn('travel:' + n.id, units.length ? '前往布阵' : '前往' + Road.types[n.kind][0], 'action green') : btn('locate', '查看可选路线', 'action green')) : ''}
   </div>`
  }
  function nextStage() {
    run.oldRoad = false
    delete run.sigil
    route = Road.build(run.seed, ++chapter)
    run.trail = []
    limit = Math.max(limit, Road.deploymentLimit(chapter, 0))
    enter(0)
  }
  function travel(id) {
    if (!advance || nowPanel() !== 'map') return
    if (id === 'next' && current().kind === 'boss' && chapter < chapters.length - 1) {
      nextStage()
    } else if (current().next.includes(+id)) enter(+id)
  }
  function fusionOptions() {
    if (!modern()) return ''
    return `<div class="camera-choice" role="group" aria-label="升三星所需同兵种二星单位数">
      <span>升三星 · 同兵种二星</span>${[2, 3]
        .map((n) => btn('threeStar:' + n, n + ' 个', '', `aria-pressed="${Training.threeStarCount === n}"`))
        .join('')}</div>`
  }
  function guideBody() {
    const n = current()
    const actions =
      btn('map', sym('map') + ' 远征路线', 'action') +
      btn('book', sym('book') + ' 图鉴', 'action') +
      btn('sound', sym(Sfx.muted ? 'muted' : 'sound') + ' 音效', 'action')
    return `<div class="exp-controls"><b>${faction.name} · ${Road.levels[run.difficulty].name}　${format()}</b><p>${n.name} · ${modern() && chapter === 1 ? '月泉仅第 6 秒为半血以下单位回复 4% 生命' : chapters[chapter].desc}</p>
   <p>本章 ${chapterWins(advance || run.phase === 'reward' || run.phase === 'win')} 胜　上阵 ${deployed().length}/${limit}　候补 ${party.length - deployed().length}/${Road.benchSize}</p>
   <p>${buffs()}</p><div class="actions">${actions}</div>
   ${fusionOptions()}${modelOptions()}${iconOptions()}
   <div class="camera-choice"><span>战场视角</span>${btn('view:30', '斜俯视 30°', '', `aria-pressed="${camera.tilted}"`)}${btn('view:flat', '正俯视', '', `aria-pressed="${!camera.tilted}"`)}</div>
   <div class="actions">${btn('rules', '玩法说明', 'action') + btn('records', '远征战绩', 'action') + btn('launch', '新远征', 'action')}</div>
   <small>${modern() ? '成长战役' : '旧版存档 · 新远征启用成长规则'} · ${storageOK ? '本机自动保存 · 撤退保留伤亡' : '存档不可用'}　#${run.seed}</small></div>`
  }
  function side() {
    const state = run ? format() : '单人战役　/　五章五十层'
    $('guide').innerHTML = `<div class="eyebrow">${sym('flame')} ${state}</div><h1>携炬远征</h1>
  <p>${run ? faction.name + ' · ' + Road.levels[run.difficulty].name + '　' + current().name + '　' + run.wins + ' 胜 ' + run.losses + ' 败' : '选一个阵营出发。每次岔路都能查看敌情，再决定是迎战精锐，还是寻找补给。'}</p>
   <h3>远征之路</h3>
   <div class="chapter-links">${chapters.map((ch, i) => `<div class="${ch.id} ${run && chapter === i ? 'active' : ''}"><span>第${ch.num}章</span><strong>${ch.title}</strong></div>`).join('')}</div>
   ${run ? `<p>${modern() && chapter === 1 ? '月泉仅第 6 秒为半血以下单位回复 4% 生命' : chapters[chapter].desc}</p><p>${buffs()}</p>` : ''}
   <h3>行军要领</h3>
   <div class="orders"><p><b>升星</b>　${modern() ? '同兵种共享等级，新兵继承当前等级。' + Training.fusionRule : '集齐三名一星兵选进阶，二星获胜四场后可晋升英雄。'}</p>
   <p><b>布阵</b>　最多上阵 10 人。拖动候补单位上阵，横滑空格或“候补”标题翻页。点敌人查看技能、装备与首击目标。</p>
   <p><b>持炬</b>　交给先锋加护盾，远攻首轮连射，支援${modern() ? '在第 3 秒为两名伤兵加盾' : '在第 3 秒为全队恢复生命'}。</p></div>
   ${
     run
       ? `<h3>阵营羁绊</h3>${
           formationBonds(deployed())
             .filter((b) => b.tier)
             .map(
               (b) =>
                 `<p><b>${b.race} · ${b.name}　</b>${modern() && b.id === 'undead' ? '阵亡触发护盾与攻击成长' : b.text(b.power)}</p>`
             )
             .join('') || '<p>上阵两名同族单位激活羁绊</p>'
         }<h3>远征记录</h3><p>已通过 ${run.log.length} / ${totalFloors} 层　精锐 ${run.elite}　英雄晋升 ${run.heroes}</p>`
       : ''
   }`
  }

  function report() {
    const r = run.report
    if (!r) return ''
    const table = r.units.map(
      (u) =>
        `<div><span>${roster[u.key].name}${u.left === 0 ? ' †' : ''}</span><b>${u.damage}</b><span>${u.taken}</span><span>${u.healed}</span></div>${u.max ? `<small>剩余生命 ${u.left}/${u.max} · 施技 ${u.casts} 次${u.spent ? ' · 消耗魔法 ' + u.spent : ''}</small>` : ''}`
    )
    return `${casualties()}<details class="report"><summary>战斗统计 · ${r.duration} 秒</summary>${(r.events || []).map((s) => `<p class="note">${s}</p>`).join('')}<p class="note">${Object.entries(
      r.procs || {}
    )
      .map(([name, count]) => name + ' ×' + count)
      .join(
        '　'
      )}</p><div><span>我方</span><span>伤害</span><span>承伤</span><span>治疗</span></div>${table.join('')}</details>`
  }
  function result() {
    const won = run.phase === 'win'
    const extend = won && chapter < chapters.length - 1
    return `<div class="finale">${deployed()
      .map((u) => model(u.key))
      .join('')}</div>
  <h4>${extend ? '烬铁要塞已攻克 · 前方还有两章' : won ? '天穹星盘再次燃起炬火' : !party.length ? '全军覆没 · ' + current().name : '炬火熄灭于' + current().name}</h4>
  <p class="note">${faction.name} · ${Road.levels[run.difficulty].name}　${run.log.length}/${extend ? progress() : totalFloors} 层　${run.wins} 胜 ${run.losses} 败</p>
  <p>精锐 ${run.elite}　英雄晋升 ${run.heroes}　阵亡 ${run.casualties || 0}　装备 ${kit.length}</p>
  ${report()}${extend ? btn('extendRun', '继续远征 · ' + chapters[chapter + 1].title, 'action green') : ''}<div class="actions">${btn('replayRoute', '重走此路', 'action') + btn('launch', '新的远征', 'action green')}</div>${btn('records', '远征战绩', 'history-link')}`
  }
  function page(k, a) {
    switch (k) {
      case 'launch':
        return ['携炬远征', launch(), true]
      case 'replaceRun':
        return [
          '重新出发',
          `<p>从${draft.name}营地重新出发会替换当前进度。</p><div class="actions">${btn('back', '保留进度', 'action') + btn('confirmed', '开始新局', 'action green')}</div>`,
        ]
      case 'menu':
        return ['远征设置', guideBody()]
      case 'rules':
        return [
          '远征手册',
          `<div class="rules">
   <p>每章 10 层。点上方章节名查看地图，金色节点可前往。击败第五章首领即可通关。战败可调整阵容重试，远征生命耗尽则结束。</p>
   <p>拖动候补替换场上单位时，候补会接手对方的装备，自带装备放入空槽，多出的退回背包。场上换位时装备跟人走。</p>
   <p>绿色是我方阵地，红色是敌阵，金色是射程。轻点任意单位查看技能和装备，战斗中查看会暂停。</p>
   <p>${modern() ? Training.growthRule + Training.fusionRule + '第二章起三星可花 90 金转职，第三章起，精锐战可晋升一位英雄，每局限一次。转职兵和英雄仍与原兵种共享等级。' : '三名一星兵选进阶，二星上阵获胜四场可晋升。'}每战三选一。</p>
   <p>开局 3 人，每章单独计算胜场。第一章第 1、4 胜各加一人，击败首领升至 6 人。第二章第 4 胜升至 7 人，击败首领升至 8 人。第三章第 2、4 胜分别升至 9、10 人。第四、五章保持 10 人。候补共 8 格，点两侧箭头或横滑空位、标题翻页。</p>
   <p>第四章 · 极寒侵袭　${chapters[3].desc}</p>
   <p>第五章 · 连锁落雷　${chapters[4].desc}</p>
   <p>蓝条上的白线为施法消耗，魔法足够、冷却结束且有合适目标时自动施法。血条右侧显示增益、减益和冷却，点单位可暂停查看来源与剩余时间。</p>
   <p>点装备转交或卸下。先锋持炬全队护盾 +95，远攻持炬首轮连射，支援持炬${Training.torchText('支援')}。</p>
   <p>${modern() ? '第一章无战斗回血。第二章开放治疗转职，相同目标在两秒内连续受疗，后续效果降至 60%、35%。' : '主动治疗在友军生命低于 75% 时施放。'}伤势跨关保留，阵亡永久离队，装备退回背包。全员阵亡或远征生命归零结束本局。点伤兵可花金币包扎，每人每战限一次。营地可全员回满血或提供下一战护盾。</p></div>${btn('back', '知道了', 'action green')}`,
        ]
      case 'map':
        return ['远征路线', routeView()]
      case 'visit':
        return [current().name, visitPage(), true]
      case 'reward': {
        const bonus = expansion(earnedLimit(true))
        return [
          current().kind === 'boss' ? '首领已击败' : '战后招募',
          `<div class="spoils">${current().name}　胜利 +${Road.bounty(current())} 金${bonus ? ' · ' + bonus : ''}</div>` +
            (run.report?.growth?.length
              ? '<div class="xp-news">兵种升级　' + run.report.growth.join(' · ') + '</div>'
              : '') +
            rewardTip() +
            report(),
          true,
        ]
      }
      case 'ascended':
        return [
          '英雄晋升',
          `<div class="transformation">${model(a.key)}${sym('arrow')}${model(byId(a.id).key)}</div><h4>${title(a)} → ${title(byId(a.id))}</h4>${attrGrid(stats(byId(a.id)), stats(a))}${skill(stats(byId(a.id)))}<p class="note">原站位与装备已保留</p>${btn('onward', '选择路线', 'action green')}`,
          true,
        ]
      case 'promote':
        return [
          '选择晋升对象',
          `<p>选择一名上阵单位晋升为${roster[a].name}，继承其装备与位置。</p>${deployed()
            .filter((o) => eligibleHero(o, a))
            .map((u) =>
              btn(
                'promoteFrom:' + u.id,
                model(u.key) +
                  '<div><b>' +
                  ownerText(u) +
                  (modern() ? ' · Lv.' + u.level : '') +
                  '</b>' +
                  u.items
                    .filter((i) => i !== null)
                    .map((i) => icon(gear[i].icon, true))
                    .join('') +
                  '</div>' +
                  sym('next'),
                'option release'
              )
            )
            .join('')}${btn('back', '返回招募', 'action')}`,
        ]
      case 'replace':
        return [
          '候补已满',
          `<p>选择一名候补离队，换入${roster[a].name}。装备退回背包。</p>${ordered()
            .filter((u) => u.pos < 0)
            .map((u) =>
              btn(
                'replaceWith:' + u.id,
                `${model(u.key)}<span>${where(u)}　${title(u)} ${stars(u)}${modern() ? ' Lv.' + u.level : ''}</span>${u.items
                  .filter((i) => i !== null)
                  .map((i) => icon(gear[i].icon, true))
                  .join('')}`,
                'option release'
              )
            )
            .join('')}${btn('back', '返回招募', 'action')}`,
        ]
      case 'failure':
        return [
          '整队再战',
          `<h4>${current().name}</h4><p class="note">远征生命 −${Road.levels[run.difficulty].loss}　剩余 ${hp} / 100</p><p>${run.difficulty === 0 ? '下次全队护盾 +80。' : ''}${run.report.timedOut ? '战斗达到 65 秒。试试把火炬交给远攻。' : '试试调整前排、升星或转交装备。'}</p>${report()}${btn('retryRun', '返回布阵', 'action green')}`,
          true,
        ]
      case 'result':
        return [run.phase === 'win' ? '远征凯旋' : '远征结束', result(), true]
      case 'records':
        return [
          '远征战绩',
          records.length
            ? records
                .map(
                  (o) =>
                    `<div class="past"><b>${o.win ? '凯旋' : '止步 ' + o.nodes + ' 层'}</b>${factions.find((f) => f.id === o.faction)?.name} · ${Road.levels[o.difficulty]?.name}　${o.wins} 胜 ${o.losses} 败</div>`
                )
                .join('')
            : '<p class="note">完成一次远征后，战绩会保存在本机。</p>',
        ]
    }
  }
  function handle(k, raw) {
    const panel = nowPanel()
    if (k === 'dismiss' || k === 'back') {
      if (['reward', 'result', 'visit', 'failure', 'ascended'].includes(panel)) return true
      if (panel === 'launch' && historyStack.length === 1) return true
      if (
        k === 'dismiss' &&
        historyStack.length > 1 &&
        historyStack.some(([p]) => ['launch', 'reward', 'result'].includes(p))
      ) {
        historyStack = historyStack.slice(
          0,
          historyStack.findLastIndex(([p]) => ['launch', 'reward', 'result'].includes(p)) + 1
        )
        drawPanel()
        return true
      }
      return false
    }
    switch (k) {
      case 'threeStar': {
        if (!modern() || !['menu', 'stop'].includes(panel) || !['2', '3'].includes(raw)) break
        if (Training.threeStarCount === +raw) break
        Training.threeStarCount = +raw
        store(THREE_STAR, Training.threeStarCount)
        if (mode === 'battle') renderGuide()
        else render()
        drawPanel()
        break
      }
      case 'treat': {
        const u = party.find((o) => o.id === +raw)
        if (!u || !mayEdit() || u.life >= 1 || run.treated.includes(u.id) || coins < triageCost(u)) break
        coins -= triageCost(u)
        run.treated.push(u.id)
        restoreLife(u, 0.4)
        Sfx.play('heal', 0.45)
        render()
        drawPanel()
        break
      }
      case 'cancelFight':
        if (mode === 'battle') {
          const survivors = members()
          cancelBattle(false)
          party = survivors.map((u) => ({ ...u, enemy: false }))
          if (!party.length) end(false)
          else {
            display()
            notify('已撤退 · 伤亡保留，装备已回收')
          }
        }
        break
      case 'lobby':
        if (inLobby) {
          save()
          Sfx.stop()
          location.replace('../index.html')
        }
        break
      case 'launch':
        draft = faction
        difficulty = run?.difficulty ?? 1
        openPanel('launch')
        break
      case 'draft':
        draft = factions.find((f) => f.id === raw) || draft
        drawPanel()
        break
      case 'difficulty':
        if (Road.levels[raw]) difficulty = +raw
        drawPanel()
        break
      case 'depart':
        if (run && !over()) openPanel('replaceRun')
        else start()
        break
      case 'confirmed':
        if (panel === 'replaceRun') start()
        break
      case 'embark':
        draft = factions.find((f) => f.id === raw) || draft
        difficulty = run?.difficulty ?? difficulty
        start()
        break
      case 'rules':
      case 'records':
        openPanel(k)
        break
      case 'locate':
        locate()
        break
      case 'focusNode':
        inspect(route[+raw])
        break
      case 'travel':
        travel(raw)
        break
      case 'visitChoice':
        if (panel === 'visit') visit(+raw)
        break
      case 'onward':
        if (panel === 'ascended') display()
        break
      case 'retryRun':
        if (run.phase === 'fail') {
          setPhase('prep')
          display()
        }
        break
      case 'extendRun':
        // 旧版第三章已结算，保留战绩与伤势，直接进入新章，不重复发奖。
        if (panel === 'result' && run.phase === 'win' && current().kind === 'boss' && chapter < chapters.length - 1) {
          nextStage()
        }
        break
      case 'replayRoute':
        if (over()) {
          draft = faction
          difficulty = run.difficulty
          start(run.seed)
        }
        break
      case 'promoteFrom':
        if (panel === 'promote' && claim) recruit(historyStack.at(-1)[1], +raw)
        break
      case 'replaceWith': {
        if (panel !== 'replace' || !claim) break
        const u = byId(+raw)
        if (!u || u.enemy || u.pos >= 0) break
        const key = historyStack.at(-1)[1]
        party = party.filter((o) => o !== u)
        recruit(key)
        break
      }
      default:
        return false
    }
    return true
  }
  function hint() {
    if (!run || run.phase !== 'prep') return ''
    if (!deployed().length) return '上阵部队阵亡 · 请从候补补员'
    if (modern()) {
      const u = suggestedFusion()
      if (u)
        return (
          '点 Lv.' + u.level + ' ' + title(u) + '升星 · ' + (Training.required(u) === 2 ? '二合一' : '三合一')
        )
    }
    if (foes[0]?.boss && !foes[0].fight)
      return ['半血战吼 · 全军加速', '半血月盾 · 全军护盾', '半血暴走 · 熔火加速', '巨龙半血 · 寒潮锁定四人', '先知半血 · 落雷连击五人'][chapter]
    if (chapter === 3) return '寒潮锁定高攻单位 · 护盾可挡'
    if (chapter === 4) return run.sigil === 'rod' ? '避雷星石 · 落雷不再跳跃' : '落雷锁定高魔法单位 · 分散站位'
    if (party.some(ready)) return '点' + title(party.find(ready)) + '升星 · 三名合成一名'
    if (limit <= deployed().length && Adventure.shield()) return '开战护盾 +' + Adventure.shield()
    return ''
  }
  function label() {
    if (!run) return '远征路线'
    const n = current()
    const name = n.kind === 'fight' && chapter >= 3 ? chapters[chapter].modifier : Road.types[n.kind][0]
    return `${n.row + 1}/${Road.floors} ${name}`
  }
  function addStats(t, u) {
    if (!run || !enabled || u.enemy || !u.id) return
    t.hp += run.health
    t.atk += run.attack
  }
  return {
    enabled,
    modern,
    recruitUnit,
    boot,
    lobbyButton,
    fusionOptions,
    treatment,
    handle,
    side,
    save,
    mayEdit,
    hint,
    label,
    page,
    locate,
    finish,
    afterRecruit,
    addStats,
    buffs,
    sigil: () => run?.sigil,
    shield: () => (run ? run.shield + (Road.lanes[current().lane]?.shield || 0) : 0),
  }
})()
