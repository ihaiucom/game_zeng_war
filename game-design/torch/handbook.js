'use strict'
// 图鉴只读游戏正在使用的兵种、升星分支和关卡配置。预览未获得的装备不会加入背包。
const Handbook = (() => {
  const army = factions.flatMap((f) => f.members.map((key) => roster[key]))
  function catalog(spawn) {
    const chaptersList = chapters.map((_, j) => Road.catalog(j, spawn))
    return { chaptersList, keys: [...new Set(chaptersList.flat().map((u) => u.key))] }
  }
  const original = catalog(Road.enemies)
  const campaign = catalog(Training.enemies)
  const foesByChapter = () => (Training.modern() ? campaign : original).chaptersList
  const rivals = () => (Training.modern() ? campaign : original).keys
  const enemyKeys = new Set(original.keys.filter((k) => !army.includes(roster[k])))
  const asEnemy = (key, choice) => enemyKeys.has(key) || String(choice).startsWith('@')
  const allKeys = [...army.map((t) => t.key), ...enemyKeys]
  let selected = faction.id
  const armory = [
    ['atk', '武器', [4, 15, 16, 17, 18, 36]],
    ['res', '法器与宝珠', [3, 7, 8, 19, 20, 21, 22, 23, 24, 25]],
    ['armor', '防具与饰品', [1, 2, 5, 6, 26, 27, 28, 31, 32, 33, 34, 35]],
    ['flame', '远征信物', [0, 29, 30]],
    ['sword', '敌军专属', gear.map((_, i) => i).filter(enemyItem)],
  ]
  const quality = { legend: '传说', epic: '史诗', rare: '稀有' }
  const itemOrder = armory.flatMap((g) => g[2])
  const heading = (iconName, label, meta = '') =>
    `<h3 class="group-title">${sym(iconName)}${label}<small>${meta}</small></h3>`
  function entry(key, from = '') {
    const t = roster[key]
    return btn(
      'folio:' + key + ':' + from,
      `<span class="specimen">${model(key)}</span><b>${t.name}</b><small>${jobs[key] || t.job || t.role} · ${t.range} 格</small>`,
      'folio-entry'
    )
  }
  function tree() {
    const f = factions.find((a) => a.id === selected)
    const races = `<nav class="race-bar">${[...factions, { name: '敌军', id: 'enemy' }].map((a) => btn('race:' + a.id, a.name, '', `aria-pressed="${selected === a.id}"`)).join('')}</nav>`
    if (!f)
      return (
        races +
        `<p class="note">敌军共 ${rivals().length} 种 · 点兵种查看标准难度配装</p>` +
        foesByChapter()
          .map(
            (line, j) =>
              heading('citadel', chapters[j].title, '第' + chapters[j].num + '章') +
              '<div class="enemy-shelf adversaries">' +
              line
                .map((u) => {
                  const idx = variations(u.key).findIndex((x) => x.u === u)
                  return btn(
                    'folio:' + u.key + ':@' + idx,
                    `<span class="specimen">${model(u.key)}</span><b>${title(u)}</b><small>${Road.types[u.kind][0]} · Lv.${u.level}</small>`,
                    'folio-entry ' + u.kind
                  )
                })
                .join('') +
              '</div>'
          )
          .join('')
      )
    return (
      races +
      `<div class="lineage">${heading(f.crest, f.name + ' · 13 种', f.tag)}${bondNote(f)}
    <div class="tree-head"><span>${sym('star')} 初始兵种</span><span>${Training.modern() ? '三星后任选转职' : sym('star').repeat(2) + ' 三合一 · 任选其一'}</span></div>` +
      (Training.modern() ? Training.bases(f).map((k) => [k, ...Training.lines[k][0]]) : f.lines)
        .map(
          ([base, l, r]) =>
            `<div class="family">${entry(base)}${sym('arrow')}${entry(l, base)}<i>或</i>${entry(r, base)}</div>`
        )
        .join('') +
      heading(
        'star',
        '三星英雄',
        Training.modern() ? '第三章起 · 精锐战晋升同族三星' : '二星胜 4 场 · 精锐或首领战晋升'
      ) +
      `<div class="enemy-shelf">${f.heroes.map((k) => entry(k)).join('')}</div></div>` +
      (mode === 'prep' && !claim && (Adventure.mayEdit() || historyStack.some(([k]) => k === 'launch'))
        ? btn('reform:' + f.id, '以' + f.name + '开新局', 'action green reform')
        : '')
    )
  }
  function owner(i) {
    const w = wearer(i)
    if (w) return w.enemy ? '敌 · ' + title(w) : title(w) + ' · ' + where(w)
    return kit.includes(i) ? '在背包' : enemyItem(i) ? '敌军专属' : '未获得'
  }
  function inventory() {
    return (
      iconOptions() +
      armory
        .map(
          ([symbol, name, ids]) =>
            heading(symbol, name, ids.length + ' 件') +
            `<div class="relic-shelf">${ids
              .map((i) => {
                const g = gear[i]
                return btn(
                  'relic:' + i,
                  `<span class="item ${g.quality}">${icon(g.icon, true)}</span><b>${g.name}</b><small class="${wearer(i) && !wearer(i).enemy ? 'equipped' : ''}">${owner(i)}</small>`,
                  'relic-entry'
                )
              })
              .join('')}</div>`
        )
        .join('')
    )
  }
  function tabs(gearPage) {
    return `<div class="book-tabs">${btn('shelf:units', sym('party') + '兵种 · ' + allKeys.length, '', `aria-pressed="${!gearPage}"`)}${btn('shelf:gear', sym('bag') + '装备 · ' + gear.length, '', `aria-pressed="${gearPage}"`)}</div>`
  }
  function nav(key, order, label) {
    const i = order.indexOf(key)
    return `<div class="leaf-nav">${btn('leaf:-1', sym('back'), '', 'aria-label="上一页"')}<b>${label}</b>${btn('leaf:1', sym('arrow'), '', 'aria-label="下一页"')}<small>${i + 1} / ${order.length}</small></div>`
  }
  function variations(key) {
    return foesByChapter().flatMap((line, j) => line.filter((u) => u.key === key).map((u) => ({ u, j })))
  }
  function soldier(key, choice) {
    const t = roster[key],
      enemy = asEnemy(key, choice)
    const modern = Training.modern(),
      root = Training.lines[key],
      origin = Training.origin[key]
    const from = modern
      ? origin
        ? [roster[origin]]
        : []
      : army.filter((s) => s.next?.includes(key) || s.hero === key)
    const source = from.find((s) => s.key === choice) || from[0]
    const list = variations(key)
    const sample =
      (choice !== '' && list[Number(String(choice).replace('@', ''))]) ||
      list.find((x) => x.j === chapter) ||
      list[0]
    const unitData = enemy ? stats(sample.u) : modern ? baseStats(Training.student(0, key, null)) : t
    const motion = [
      ['stand', '待机'],
      ['walk', '移动'],
      ['attack', '攻击'],
      ['skill', '技能'],
      ['death', '死亡'],
    ]
    let variant = ''
    if (enemy) {
      variant = `<div class="source-tabs">${list.map(({ u, j }, i) => btn('sample:@' + i, `${chapters[j].num}章${list.filter((x) => x.j === j).length > 1 ? ' ' + Road.types[u.kind][0] : ''} · Lv.${u.level}`, '', `aria-pressed="${sample === list[i]}"`)).join('')}</div>
      <div class="foe-kit">${chapters[sample.j].title} · ${
        sample.u.items
          .filter((i) => i !== null)
          .map((i) => btn('relic:' + i, icon(gear[i].icon, true) + gear[i].name))
          .join('') || '无装备'
      }</div>`
    } else if (modern && source) {
      variant = `<p class="purpose">第二章起 · 三星${source.name}转职 · 90 金</p>`
    } else if (source) {
      variant = `<div class="source-tabs">升星前${from.map((v) => btn('sample:' + v.key, v.name, '', `aria-pressed="${v === source}"`)).join('')}<span>射程 ${source.range} → ${t.range} 格</span></div>`
    }
    const links = enemy
      ? []
      : modern
        ? root
          ? root[0]
          : origin
            ? [origin]
            : Training.bases(factions.find((f) => f.id === t.faction))
        : t.next || (t.hero ? [t.hero] : from.map((v) => v.key))
    const switches = enemy
      ? ''
      : heading(
          'star',
          modern
            ? root
              ? '三星可选转职'
              : origin
                ? '转职来源'
                : '第三章起 · 精锐战晋升同族三星'
            : t.next
              ? '三合一 · 升星方向'
              : t.hero
                ? '二星胜 4 场 · 英雄晋升'
                : '可由以下兵种晋升'
        ) +
        `<div class="branch-links">${links.map((k) => btn('folio:' + k + ':' + key, model(k) + `<span>${roster[k].name}<small>${roster[k].skill}</small></span>` + sym('next'))).join('')}</div>`
    return (
      nav(
        key,
        enemy ? rivals() : allKeys,
        t.name + (enemy ? '' : stars(modern ? { key, rank: root ? 1 : 3 } : t))
      ) +
      `<div id="portrait" aria-label="${t.name}模型">${model(key)}<small>${classicModels() ? '经典低模' : classicOnly.has(key) ? '本兵种仅有经典模型' : '高清'} · 左右拖动旋转</small></div>
    <div class="motion-buttons">${motion.map(([id, label]) => btn('motion:' + id, label, '', `aria-pressed="${id === 'stand'}"`)).join('')}</div>
    <div class="audition">${btn('listen:what:' + key, sym('sound') + '选中回应')}${btn('listen:cast:' + key, sym('sound') + '技能喊话')}</div>
    ${role(t)}<div class="purpose">${roleInfo[t.role]}</div>${variant}
    ${attrGrid(unitData, enemy ? baseStats(sample.u) : modern ? null : source)}
    <small>${enemy ? '已计入穿戴装备，绿色为装备加成' : modern ? (root ? '一星 Lv.1 裸装属性' : '三星职业 · Lv.1 基准属性') : source ? '与' + (t.stars === 3 ? '二星' : '一星') + source.name + '的裸装属性对比' : '一星基础属性 · 可佩戴 3 件装备'}</small>
    ${modern ? Tactics.tip(t) : ''}${modern && root ? Training.record(t, true) : skill(modern ? unitData : t)}${
      !enemy && t.faction
        ? bondNote(
            factions.find((f) => f.id === t.faction),
            true
          )
        : ''
    }${enemy ? '' : `<p class="torch-line">${icon(4, true)}持炬 · ${Training.torchText(t.role)}</p>`}${switches}`
    )
  }
  function relic(i) {
    const g = gear[i],
      w = wearer(i)
    const who = w ? ownerText(w) : owner(i)
    const route = foesByChapter().flatMap((line, j) =>
      line
        .filter((u) => u.items.includes(i))
        .map((u) =>
          btn(
            'folio:' + u.key + ':@' + variations(u.key).findIndex((v) => v.j === j && v.u === u),
            model(u.key) +
              `<span>${title(u)}<small>${chapters[j].title} · Lv.${u.level}</small></span>` +
              sym('next')
          )
        )
    )
    const origins = enemyItem(i)
      ? '敌军专属 · 精锐与首领随机携带'
      : i <= 3
        ? '远征开始时获得'
        : '可在商队或封存宝箱中获得'
    const bonusesFor = w ? change(w, null, w.items.indexOf(i)) : ''
    return (
      nav(i, itemOrder, g.name) +
      `<div class="relic-show"><span class="item ${g.quality}">${icon(g.icon, true)}</span></div>
     <p class="rarity">${quality[g.quality]} · ${armory.find((a) => a[2].includes(i))[1]}</p>
     ${iconOptions()}
     <div class="relic-effect"><b>${bonuses(i)}</b><p>${Training.gearText(i)}</p></div>
     ${
       i === 0
         ? Object.entries(torch)
             .map(
               ([role, text]) => `<div class="torch-effect"><b>${role}</b>${Training.torchText(role)}</div>`
             )
             .join('')
         : ''
     }
     ${heading('bag', '当前归属')}<p>${who}</p>
     ${w ? `<div class="unequip-delta">卸下后${bonusesFor}</div>` : ''}
     ${route.length ? heading('sword', '敌军携带') + '<div class="branch-links">' + route.join('') + '</div>' : '<p class="obtain">' + origins + '</p>'}
     ${kit.includes(i) && mode === 'prep' && !claim && Adventure.mayEdit() && !historyStack.some(([k]) => k === 'launch') ? btn('item:' + i, '管理穿戴', 'action green') : ''}`
    )
  }
  function page(k, a, b) {
    if (k === 'reform') {
      const f = factions.find((o) => o.id === a)
      return {
        heading: f.name + '远征队',
        body: `<div class="first-team">${f.lines.map(([k]) => entry(k)).join('')}</div><p>开启新局会替换本次远征进度。</p><div class="actions">${btn('back', '返回图鉴', 'action')}${btn('embark:' + a, '开始远征', 'action green')}</div>`,
      }
    }
    if (k === 'book')
      return { heading: '远征图鉴', body: tabs(a === 'gear') + (a === 'gear' ? inventory() : tree()) }
    if (k === 'folio') return { heading: '兵种图鉴', body: soldier(a, b) }
    return { heading: '装备图鉴', body: relic(a) }
  }
  function handle(k, v, w) {
    if (
      !['book', 'shelf', 'folio', 'relic', 'leaf', 'sample', 'motion', 'race', 'reform', 'embark'].includes(k)
    )
      return false
    const current = historyStack.at(-1)
    if (k === 'race') {
      selected = v
      drawPanel()
    } else if (k === 'reform') {
      if (mode === 'prep' && !claim) openPanel('reform', v)
    } else if (k === 'embark') {
      const f = factions.find((o) => o.id === v)
      if (f && mode === 'prep' && !claim) {
        faction = f
        selected = v
        reset()
      }
    } else if (k === 'book') {
      selected = faction.id
      if (['reward', 'end', 'fail'].includes(current?.[0])) return true
      if (current?.[0] !== 'book') openPanel('book', 'units')
    } else if (k === 'motion') {
      Torch3D.motion(v)
      document
        .querySelectorAll('.motion-buttons button')
        .forEach((b) => b.setAttribute('aria-pressed', b.dataset.do === 'motion:' + v))
    } else if (k === 'shelf') {
      if (current[1] !== v) {
        current[1] = v
        drawPanel()
      }
    } else if (k === 'leaf' || k === 'sample') {
      if (k === 'leaf') {
        const enemy = current[0] === 'folio' && asEnemy(current[1], current[2])
        const order = current[0] === 'folio' ? (enemy ? rivals() : allKeys) : itemOrder
        current[1] = order[(order.indexOf(current[1]) + Number(v) + order.length) % order.length]
        current[2] = enemy ? '@0' : undefined
        if (current[0] === 'folio') {
          selected = enemy ? 'enemy' : factions.find((f) => f.members.includes(current[1]))?.id || 'enemy'
          Sfx.speak(current[1])
        }
      } else current[2] = v
      drawPanel()
    } else {
      if (current[0] === k) historyStack.pop()
      openPanel(k, k === 'folio' ? v : Number(v), w)
    }
    return true
  }
  return { page, handle, enemyKeys, asEnemy }
})()
