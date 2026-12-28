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
    LOG = 'torch.results.v1'
  const over = () => run && ['win', 'lose'].includes(run.phase)
  let run = null,
    route = [],
    draft = faction,
    difficulty = 1,
    focus,
    storageOK = true
  function read(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback
    } catch {
      return fallback
    }
  }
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
  const progress = () => chapter * Road.floors + run.trail.length
  const format = () =>
    `第${chapters[chapter].num}章 · ${chapters[chapter].title}　${current().row + 1} / ${Road.floors}`
  const members = () => party.map(({ id, key, pos, items }) => ({ id, key, pos, items }))
  const buffs = () =>
    [
      run?.attack ? '全队攻击 +' + run.attack : '',
      run?.health ? '全队生命 +' + run.health : '',
      run?.shield ? '开场护盾 +' + run.shield : '',
    ]
      .filter(Boolean)
      .join('　')
  const mayEdit = () => !enabled || (!!run && ['prep', 'choose'].includes(run.phase))
  const nowPanel = () => historyStack.at(-1)?.[0]
  const mandatory = { reward: 'reward', visit: 'visit', fail: 'failure', win: 'result', lose: 'result' }
  function save() {
    if (!enabled || !run || mode !== 'prep') return
    store(SAVE, {
      version: 1,
      run,
      faction: faction.id,
      chapter,
      party: members(),
      kit,
      limit,
      hp,
      coins,
      serial,
      choices,
    })
    if (storageOK) {
      const status = run.phase === 'win' ? '远征凯旋' : run.phase === 'lose' ? '远征结束' : format()
      store('torch.progress', { text: faction.name + ' · ' + status, active: !over() })
    }
  }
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
    if (data?.version !== 1) return false
    const army = factions.find((f) => f.id === data.faction)
    const a = data.run
    if (
      !army ||
      !a ||
      !chapters[data.chapter] ||
      !Road.levels[a.difficulty] ||
      !Array.isArray(data.party) ||
      !data.party.length ||
      ![...Object.keys(mandatory), 'choose', 'prep'].includes(a.phase) ||
      !Array.isArray(data.kit) ||
      !data.kit.every((i) => gear[i])
    )
      return false
    const units = data.party
    if (
      !units.every(
        (u) =>
          Object.hasOwn(roster, u.key) &&
          Number.isInteger(u.pos) &&
          u.pos >= -6 &&
          u.pos < 18 &&
          Array.isArray(u.items) &&
          u.items.length === 3 &&
          u.items.every((i) => i === null || data.kit.includes(i))
      ) ||
      new Set(units.map((u) => u.pos)).size !== units.length ||
      new Set(units.map((u) => u.id)).size !== units.length
    )
      return false
    const board = Road.build(a.seed, data.chapter)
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
    party = units.map((u) => unit(u.id, u.key, u.pos, u.items))
    ;({ kit, limit, hp, coins, serial, choices } = data)
    setPhase(a.phase)
    foes = ['prep', 'fail'].includes(a.phase) ? Road.enemies(current(), chapter, difficulty) : []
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
    limit = 3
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
      seed: seed ?? Math.floor(Math.random() * 4294967296),
      difficulty,
      trail: [],
      log: [],
      wins: 0,
      losses: 0,
      elite: 0,
      heroes: 0,
      shield: 0,
      attack: 0,
      health: 0,
      report: null,
    }
    mode = 'prep'
    intro = false
    serial = 10
    chapter = 0
    limit = 3
    hp = 100
    coins = 60
    party = factionParty(false)
    party.find((u) => u.id === 6).items = [null, null, null]
    kit = [0, 1, 2, 3]
    route = Road.build(run.seed, chapter)
    enter(0)
  }
  function enter(id) {
    clearTimeout(toastClock)
    $('toast').hidden = true
    run.trail.push(id)
    const n = current()
    foes = Road.enemies(n, chapter, run.difficulty)
    setPhase(foes.length ? 'prep' : 'visit')
    display()
    if (foes.length && progress() > 1)
      notify(n.name + ' · ' + Road.types[n.kind][0] + (run.shield ? '　护盾 +' + run.shield : ''))
  }
  function chooseNext(message) {
    run.log.push(current().name)
    setPhase('choose')
    foes = []
    display()
    if (message) notify(message)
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
    run.report = report
    if (!won) {
      run.losses++
      if (run.difficulty < 2) run.shield += run.difficulty === 0 ? 100 : 60
      hp = Math.max(0, hp - Road.levels[run.difficulty].loss)
      if (!hp) return end(false)
      setPhase('fail')
      display()
      return
    }
    run.wins++
    run.shield = 0
    const n = current()
    if (n.kind === 'elite') run.elite++
    coins += Road.coins[n.kind]
    if (n.kind === 'boss' && chapter === chapters.length - 1) {
      run.log.push(n.name)
      return end(true)
    }
    choices = Road.offers(n, party, faction, chapter)
    setPhase('reward')
    foes = []
    display()
  }
  function afterRecruit(k, change) {
    const bonus = [1, 4, 9].includes(run.wins)
    if (bonus) limit++
    if (change) run.heroes++
    const message = [
      k === 'skip' ? '' : change ? '晋升 · ' + roster[k].name : roster[k].name + '加入候补',
      bonus ? '上阵上限 +1' : '',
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
      lootPool.filter((i) => !kit.includes(i)),
      Road.random(n.seed)
    )
    function item(i, price = 0) {
      add(gear[i].name, bonuses(i) + (i >= 15 ? ' · ' + gear[i].text : ''), { item: i }, price, i)
    }
    const guard = () => add('加固营垒', '下一场战斗全队获得 180 点护盾', { shield: 180 })
    const heal = () => add('整顿休息', '恢复 25 点远征生命，最多 100 点', { hp: 25 })
    if (n.kind === 'cache') {
      loot.slice(0, 2).forEach((i) => item(i))
      add('熔成金币', '带走 100 金币', { coins: 100 })
      if (!loot.length) guard()
    }
    if (n.kind === 'camp') {
      if (hp < 100) heal()
      guard()
      add('操练阵型', '本局全队生命上限 +45', { health: 45 })
    }
    if (n.kind === 'shop') {
      loot.slice(0, 3).forEach((i) => item(i, gear[i].quality === 'legend' ? 150 : 95))
      add('磨砺兵刃', '本局全队攻击 +9', { attack: 9 }, 150)
      if (hp < 100) add('旅行药剂', '恢复 20 点远征生命', { hp: 20 }, 65)
      add('帮忙押运', '不购买，获得 35 金币', { coins: 35 })
    }
    if (n.kind === 'event') {
      if (chapter === 0) {
        if (hp > 10) add('签下血契', '远征生命 −10，本局全队攻击 +10', { hp: -10, attack: 10 })
        add('护送旅人', '获得 80 金币，下场全队护盾 +80', { coins: 80, shield: 80 })
      } else if (chapter === 1) {
        if (hp < 100) heal()
        add('月井祝祷', '本局全队生命上限 +95', { health: 95 }, 115)
        add('收集月露', '下场全队护盾 +220', { shield: 220 })
      } else {
        add('重铸武器', '本局全队攻击 +15', { attack: 15 }, 165)
        add('淬火披甲', '本局全队生命上限 +60', { health: 60 })
      }
    }
    return offers
  }
  function visit(i) {
    const o = options(current())[i]
    if (!o || coins < o.cost || run.phase !== 'visit') return
    coins -= o.cost
    const e = o.effect
    if (e.item != null) kit.push(e.item)
    coins += e.coins || 0
    hp = Math.min(100, hp + (e.hp || 0))
    for (const k of ['health', 'attack', 'shield']) run[k] += e[k] || 0
    Sfx.play('receivegold')
    chooseNext(o.title + (e.item != null ? '已入背包 · 可在布阵时佩戴' : ''))
  }

  function launch() {
    const selected = (yes) => `aria-pressed="${yes}"`
    return `<div class="oath">
   <div class="brand">${sym('flame')}<h1>携炬远征</h1><span>穿过三座遗迹，点燃熔心之火</span></div>
   <div class="vanguard">${[1, 0, 2]
     .map((i) => {
       const k = draft.lines[i][0]
       return btn('folio:' + k, model(k) + '<b>' + roster[k].name + '</b>')
     })
     .join('')}</div>
   <div class="charter">
   <div class="allegiance">${factions.map((f) => btn('draft:' + f.id, sym(f.crest) + f.name, '', selected(f === draft))).join('')}</div>
   <h3>${draft.bond.name}</h3>
   <div class="genesis">${draft.bond.tag}</div>
   <div class="oath-mode">${Road.levels.map((d, i) => btn('difficulty:' + i, d.name, '', selected(i === difficulty))).join('')}</div>
   <p>${Road.levels[difficulty].note}</p>
   ${btn('depart', run && !over() ? '开启新远征' : '开始远征　' + sym('arrow'), 'action green')}
   <nav>${lobbyButton(true) + btn('book', sym('book') + ' 图鉴') + btn('records', sym('map') + ' 战绩') + btn('sound', sym(Sfx.muted ? 'muted' : 'sound') + ' 音效')}</nav>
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
    const nextChapter = advance && current().kind === 'boss'
    const canGo = status(n) === 'available'
    const units = Road.enemies(n, chapter, run.difficulty)
    const detail = units.length
      ? units.map(title).join('、') + ' · ' + Road.coins[n.kind] + ' 金'
      : {
          camp: '整顿、训练或获得开战护盾',
          event: ['古树契约或护送旅人', '向月井许愿，获得生命或护盾', '重铸武器或淬火披甲'][chapter],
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
      `<b>${n.row + 1} · ${n.name} <small>${hint}</small></b><p>${detail}</p><div class="actions">
   ${btn('dismiss', advance ? '整备队伍' : mode === 'battle' ? '继续战斗' : '返回战场', 'action' + (advance ? '' : ' green'))}
   ${nextChapter ? btn('travel:next', '进入第' + chapters[chapter + 1].num + '章', 'action green') : advance ? (canGo ? btn('travel:' + n.id, units.length ? '前往布阵' : '前往' + Road.types[n.kind][0], 'action green') : btn('locate', '查看可选路线', 'action green')) : ''}
   </div>`
  }
  function travel(id) {
    if (!advance || nowPanel() !== 'map') return
    if (id === 'next' && current().kind === 'boss' && chapter < chapters.length - 1) {
      route = Road.build(run.seed, ++chapter)
      run.trail = []
      enter(0)
    } else if (current().next.includes(+id)) enter(+id)
  }
  function guideBody() {
    const n = current()
    const actions =
      btn('map', sym('map') + ' 远征路线', 'action') +
      btn('book', sym('book') + ' 图鉴', 'action') +
      btn('sound', sym(Sfx.muted ? 'muted' : 'sound') + ' 音效', 'action')
    return `<div class="exp-controls"><b>${faction.name} · ${Road.levels[run.difficulty].name}　${format()}</b><p>${n.name} · ${chapters[chapter].desc}</p>
   <p>${buffs()}</p><div class="actions">${actions}</div>
   ${modelOptions()}${iconOptions()}
   <div class="camera-choice"><span>战场视角</span>${btn('view:30', '斜俯视 30°', '', `aria-pressed="${camera.tilted}"`)}${btn('view:flat', '正俯视', '', `aria-pressed="${!camera.tilted}"`)}</div>
   <div class="actions">${btn('rules', '玩法说明', 'action') + btn('records', '远征战绩', 'action') + btn('launch', '新远征', 'action')}</div>
   <small>${storageOK ? '本机自动保存 · 战中刷新回到布阵' : '存档不可用'}　#${run.seed}</small></div>`
  }
  function side() {
    const state = run ? format() : '单人战役　/　三章三十层'
    $('guide').innerHTML = `<div class="eyebrow">${sym('flame')} ${state}</div><h1>携炬远征</h1>
  <p>${run ? faction.name + ' · ' + Road.levels[run.difficulty].name + '　' + current().name + '　' + run.wins + ' 胜 ' + run.losses + ' 败' : '选一个阵营出发。每次岔路都能查看敌情，再决定是迎战精锐，还是寻找补给。'}</p>
   <h3>远征之路</h3>
   <div class="chapter-links">${chapters.map((ch, i) => `<div class="${ch.id} ${run && chapter === i ? 'active' : ''}"><span>第${ch.num}章</span><strong>${ch.title}</strong></div>`).join('')}</div>
   ${run ? `<p>${chapters[chapter].desc}</p><p>${buffs()}</p>` : ''}
   <h3>行军要领</h3>
   <div class="orders"><p><b>升星</b>　集齐三名相同的一星兵，点亮箭头选进阶。二星上阵后，战胜敌军有机会晋升英雄。</p>
   <p><b>布阵</b>　拖动候补上阵，金色格子是射程。点敌人查看技能、装备与首击目标。</p>
   <p><b>持炬</b>　交给先锋加护盾，远攻首轮连射，支援在第 3 秒为全队恢复生命。</p></div>
   ${
     run
       ? `<h3>阵营羁绊</h3>${
           formationBonds(deployed())
             .filter((b) => b.tier)
             .map((b) => `<p><b>${b.race} · ${b.name}　</b>${b.text(b.power)}</p>`)
             .join('') || '<p>上阵两名同族单位激活羁绊</p>'
         }<h3>远征记录</h3><p>已通过 ${run.log.length} / 30 层　精锐 ${run.elite}　英雄晋升 ${run.heroes}</p>`
       : ''
   }`
  }

  function report() {
    const r = run.report
    if (!r) return ''
    const table = r.units.map(
      (u) =>
        `<div><span>${roster[u.key].name}</span><b>${u.damage}</b><span>${u.taken}</span><span>${u.healed}</span></div>`
    )
    return `<details class="report"><summary>战斗统计 · ${r.duration} 秒</summary><p class="note">${Object.entries(
      r.procs || {}
    )
      .map(([name, count]) => name + ' ×' + count)
      .join(
        '　'
      )}</p><div><span>我方</span><span>伤害</span><span>承伤</span><span>治疗</span></div>${table.join('')}</details>`
  }
  function result() {
    const won = run.phase === 'win'
    return `<div class="finale">${deployed()
      .slice(0, 6)
      .map((u) => model(u.key))
      .join('')}</div>
  <h4>${won ? '三座遗迹再次燃起炬火' : '炬火熄灭于' + current().name}</h4>
  <p class="note">${faction.name} · ${Road.levels[run.difficulty].name}　${run.log.length}/30 层　${run.wins} 胜 ${run.losses} 败</p>
  <p>精锐 ${run.elite}　英雄晋升 ${run.heroes}　装备 ${kit.length}</p>
  ${report()}<div class="actions">${btn('replayRoute', '重走此路', 'action') + btn('launch', '新的远征', 'action green')}</div>${btn('records', '远征战绩', 'history-link')}`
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
   <p>每章 10 层。点上方章节名查看地图，金色节点可前往。击败三章首领即可通关。战败可调整阵容重试，远征生命耗尽则结束。</p>
   <p>拖动候补上阵或交换位置。绿色是我方阵地，红色是敌阵，金色是射程。轻点任意单位查看技能和装备，战斗中查看会暂停。</p>
   <p>三名相同的一星兵合成一名二星兵。上阵的二星兵有机会在战后晋升为英雄。每战招募至多一名，第 1、4、9 场胜利各增一个上阵位。</p>
   <p>点装备转交或卸下。先锋持炬全队护盾 +95，远攻持炬首轮连射，支援持炬第 3 秒全队回复 165 生命。</p>
   <p>每战自动恢复单位生命。营地护盾保留到下一场胜利，商队训练持续整局。</p></div>${btn('back', '知道了', 'action green')}`,
        ]
      case 'map':
        return ['远征路线', routeView()]
      case 'visit':
        return [current().name, visitPage(), true]
      case 'reward':
        return [
          current().kind === 'boss' ? '首领已击败' : '战后招募',
          `<div class="spoils">${current().name}　胜利 +${Road.coins[current().kind]} 金${[1, 4, 9].includes(run.wins) ? ' · 上阵上限 +1' : ''}</div>` +
            rewardTip() +
            report(),
          true,
        ]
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
            .filter((o) => roster[o.key].hero === a)
            .map((u) =>
              btn(
                'promoteFrom:' + u.id,
                model(u.key) +
                  '<div><b>' +
                  ownerText(u) +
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
                `${model(u.key)}<span>${where(u)}　${title(u)} ${stars(u)}</span>${u.items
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
          `<h4>${current().name}</h4><p class="note">远征生命 −${Road.levels[run.difficulty].loss}　剩余 ${hp} / 100</p><p>${run.difficulty < 2 ? '援军加固，下次开战全队护盾 +' + (run.difficulty === 0 ? 100 : 60) + '。' : ''}${run.report.timedOut ? '战斗达到 65 秒。试试把火炬交给远攻。' : '试试调整前排、升星或转交装备。'}</p>${report()}${btn('retryRun', '返回布阵', 'action green')}`,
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
    if (progress() === 1 && party.some(ready)) return '点' + title(party.find(ready)) + '升星 · 三名合成一名'
    if (limit <= deployed().length && run.shield) return '开战护盾 +' + run.shield
    return ''
  }
  function label() {
    return run ? `${current().row + 1}/${Road.floors} ${Road.types[current().kind][0]}` : '远征路线'
  }
  function addStats(t, u) {
    if (!run || !enabled || u.enemy || !u.id) return
    t.hp += run.health
    t.atk += run.attack
  }
  return {
    enabled,
    boot,
    lobbyButton,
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
    shield: () => run?.shield || 0,
  }
})()
