import {
  roster,
  factions,
  jobs,
  traits,
  field,
  bonds,
  tier,
  seals,
  scale,
  refund,
  odds,
  need,
  life,
  names,
  wave,
  interest,
  limit,
} from './data.js'
import { standings } from './engine.js'
import { duration } from './battle.js'
import { icon } from './heraldry.js'

export const $ = (id) => document.getElementById(id)
export const btn = (act, title, cls = '', id = '') =>
  `<button data-act="${act}" data-id="${id}" class="${cls}">${title}</button>`
const art = (i, group = 'piece') =>
  `<i class="art ${group}" style="background-position:${((i % 8) / 7) * 100}% ${(i >> 3) * 20}%"></i>`
export const portrait = (k) => art(k)
const star = (n) => '★'.repeat(n)
const price = (n) => `<b class="coin">${n}</b>`
const title = (k) => factions[roster[k].faction] + ' · ' + jobs[roster[k].job]
export const name = (w, seat, me) =>
  seat === me ? '我' : w.humans.includes(seat) ? '棋手 ' + seat : names[seat - 1]
const labels = [...factions, ...jobs]
const helpText = [
  [
    '01　招募与调位',
    '点击商店直接招募。有人口就自动上场，满员进候补。点选棋子再点目标格可移动或交换，也可拖动。拖动时金色标出落点，青色格子显示普攻射程，红色表示无法放置。你在下半场，铁卫适合靠中线，射手和祭司适合后排。突袭会跃向敌后。',
  ],
  [
    '02　升星与羁绊',
    '全场与候补中，同名同星三枚自动合成，最高三星。上阵的不同棋种按阵营和职业分别计数。凑齐 2 / 4 种激活羁绊。点羁绊可查成员和效果。',
  ],
  [
    '03　经济与人口',
    '四人共享牌池。每种 1 至 4 费棋分别有 18 / 14 / 11 / 8 张，出售、刷新和淘汰会归还。锁定保留一轮。每轮 +1 经验，研习可再加 4。等级决定人口和商店概率，最高 8 级。',
  ],
  [
    '04　收入',
    '每轮基础 5 金，胜利再得 1 金。结算时每 10 金多得 1 金利息，上限 3 金。对战连胜或连败每满 2 场多得 1 金，上限 3 金。野怪不改变连续战绩。',
  ],
  [
    '05　星印与战斗',
    '第 1、5、10、15 轮打野怪，胜利可在下一轮选一枚永久星印。攻击和受伤蓄能，满 100 后下次攻击改为施法。24 秒后按双方剩余生命比例判胜。',
  ],
  [
    '06　决胜',
    '落败损失 2 点生命，再加轮次除以 4 向下取整和敌方存活星数，最多扣 14 点。野怪败扣 3 点，平局扣 2 点。奇数人有一席打镜像，仅自己结算。活到最后或第 18 轮生命最多者获胜，同分比较玩家战胜场，再按席位顺序。',
  ],
  ['操作提示', 'D 刷新　F 研习　L 锁定　空格 准备　M 声音　Esc 取消。单人打开窗口会暂停，联机倒计时继续。'],
]
export const guide = () =>
  helpText.map(([t, d]) => `<h3>${t}</h3><p>${d}</p>`).join('') + btn('book', '查看棋子图鉴', 'wide')
export function details(k, star = 1) {
  const r = roster[k]
  return `<div class="detail">${portrait(k)}<div><h3>${r.name}　${price(r.cost)}</h3>${title(k)}　<b>${'★'.repeat(star)}</b></div></div>
  <p>生命 ${Math.round(r.hp * scale(star))}　攻击 ${Math.round(r.atk * scale(star))}　射程 ${r.range} 格</p>
  <div class="detail">${art(k + 24)}<div><h3>${r.spell}</h3>${r.desc}</div></div>`
}
export function book(group = -1) {
  const list = roster.flatMap((r, k) =>
    r.cost && (group < 0 || r.faction === group || r.job + 4 === group) ? [k] : []
  )
  const head =
    group >= 0
      ? `<p>${traits[group][0]}　2 种 ${traits[group][1]}　4 种 ${traits[group][2]}</p>`
      : `<div class="tags">${labels.map((v, i) => btn('trait', v, '', i)).join('')}</div>`
  return (
    head +
    `<div class="book">${list
      .sort((a, b) => roster[a].cost - roster[b].cost)
      .map((k) => `<article class="cost${roster[k].cost}">${details(k)}</article>`)
      .join('')}</div>`
  )
}
export const traitTitle = (i) => labels[i]
export function rewards(p) {
  return (
    '<p>野怪已击败，选一枚星印。效果持续到本局结束。</p><div class="rewards">' +
    p.options
      .map((i) => {
        const [name, desc, id] = seals[i]
        return btn('seal', art(id, 'relic') + `<b>${name}</b>${desc}`, '', i)
      })
      .join('') +
    '</div>'
  )
}
export const summary = (p) => `<h3>等级 ${p.level} · ${field(p).length} / ${p.level} 人口</h3>
<p>当前 ${p.gold} 金，按现有存款结算可得 ${interest(p.gold)} 金利息。</p>
<table><thead><tr><th>等级</th><th>1 金</th><th>2 金</th><th>3 金</th><th>4 金</th></tr></thead><tbody>${odds.map((o, i) => (o.length ? `<tr class="${p.level === i ? 'on' : ''}"><td>${i}</td>${o.map((v) => '<td>' + v + '%</td>').join('')}</tr>` : '')).join('')}</tbody></table>
<h3>已获星印</h3>${p.seals.map((i) => '<p>' + seals[i][0] + '　' + seals[i][1] + '</p>').join('') || '<p>战胜野怪后可选取。</p>'}`
function ranking(w, me, scout) {
  return standings(w)
    .map((p, i) => {
      const online = w.online.includes(p.seat)
      const status = p.rank
        ? '第 ' + p.rank + ' 名'
        : p.ready
          ? '就绪'
          : !w.humans.includes(p.seat)
            ? '电脑'
            : !online
              ? '托管'
              : 'Lv.' + p.level
      return btn(
        'scout',
        `${portrait([0, 5, 12, 16][p.seat - 1])}<strong>${name(w, p.seat, me)}</strong>
      <small>${status}</small><b>${p.hp}</b><span class="life"><i style="width:${(p.hp / life) * 100}%"></i></span>`,
        'player ' + (p.seat === me ? 'self' : '') + (scout === p.seat ? ' viewing' : ''),
        p.seat
      )
    })
    .join('')
}
export function reportTitle(p) {
  return p.report.draw ? '势均力敌' : p.report.win ? '本轮胜利' : '本轮落败'
}
export function report(w, p) {
  const r = p.report
  return `<p>${wave(r.round ?? w.round) || name(w, r.enemy, p.seat) + (r.mirror ? ' · 镜像' : '')}　${r.damage ? '生命 −' + r.damage : '存活 ' + r.alive + ' 枚'}　剩余生命 ${p.hp}</p>
  <div class="income">收入 ${price('+' + r.income)} <small>基础 5　胜利 ${r.bonus}　利息 ${r.bank}　连战 ${r.chain}</small></div>
  <h3>本轮输出</h3>${
    r.stats
      .map(
        (u) => `<div class="meter">${portrait(u.k)}<span>${roster[u.k].name} ${star(u.star)}</span>
    <div><i style="width:${(100 * u.damage) / Math.max(1, r.stats[0].damage)}%"></i></div><b>${u.damage}</b></div>`
      )
      .join('') || '<p>没有上场棋子</p>'
  }`
}
export function results(w, p) {
  return (
    ranking(w, p.seat, 0) +
    `<p>完成 ${w.round} 轮　对战胜利 ${p.wins} 次</p>` +
    (p.report ? report(w, p) : '')
  )
}
export function phase(w) {
  const isFight = w.stage === 'fight'
  const secs = isFight
    ? Math.max(0, Math.ceil((duration - (w.battle?.tick || 0)) / 20))
    : Math.ceil(w.time / 20)
  const word = { prep: '备战', fight: '交锋', report: '战报', end: '终局' }[w.stage]
  const timer = (w.solo && !isFight) || w.stage === 'end' ? '' : '　' + secs + 's'
  const key = w.round + word + timer
  if ($('phase').dataset.key !== key || !$('phase').firstElementChild) {
    $('phase').dataset.key = key
    $('phase').innerHTML = `<b>第 ${w.round} 轮</b>${icon('gem')}<span>${word}${timer}</span>`
  }
}
export function display(w, me, selected, scout, fast) {
  const p = w.players[me - 1],
    deploy = w.stage === 'prep' && p.hp > 0
  const watch = w.players[w.watching - 1]
  const unit = p.units.find((u) => u.id === selected)
  const own = field(p)
  const scores = bonds(own)
  const foe = scout || watch.enemy
  const other = foe ? w.players[foe - 1] : null
  const opponent = other
    ? name(w, foe, me) + (other.enemy !== watch.seat && !scout ? ' · 镜像' : '')
    : wave(w.round)
  $('opponent').innerHTML =
    (w.watching !== me ? '观战 ' + name(w, w.watching, me) + '　' : '') +
    (scout ? btn('unscout', '侦察 ' + opponent + '　×') : icon('突袭') + opponent)
  $('rank').innerHTML = '<h3>棋手排行</h3>' + ranking(w, me, scout)
  $('bonds').innerHTML =
    '<h3>阵容羁绊</h3><div class="traits">' +
    (scores
      .flatMap((n, i) => (n ? [i] : []))
      .sort((i, j) => scores[j] - scores[i])
      .map((i) =>
        btn(
          'trait',
          `${icon(labels[i])}${labels[i]}<b>${scores[i]}</b><small>/${scores[i] >= 2 ? 4 : 2}</small>`,
          tier(scores[i]) ? 'active' : '',
          i
        )
      )
      .join('') || '<small>招募同阵营或同职业棋子</small>') +
    '</div>' +
    btn('book', icon('scroll') + '棋子图鉴', 'wide')
  $('right').innerHTML =
    btn(
      'economy',
      `<strong>等级 ${p.level}</strong>
    <span>${own.length} / ${p.level} 人口</span><small>经验 ${p.level === 8 ? '已满' : p.xp + ' / ' + need[p.level]}</small>
    <progress value="${p.level === 8 ? 1 : p.xp}" max="${need[p.level] || 1}"></progress>`,
      'level'
    ) +
    `<div class="money">${price(p.gold)} <small>利息 +${interest(p.gold)}</small></div>
    <p>${p.streak ? Math.abs(p.streak) + (p.streak > 0 ? ' 连胜' : ' 连败') : '对战 ' + p.wins + ' 胜'}　·　${limit} 轮制</p>` +
    `<div class="badges">${p.seals.map((i) => btn('economy', art(seals[i][2], 'relic'))).join('')}</div>`
  $('inspection').innerHTML =
    (unit && deploy
      ? details(unit.k, unit.star)
      : w.stage === 'fight'
        ? '<h3>实时输出</h3><div id="damage"></div>'
        : '<h3>布阵提示</h3><p>' +
          (w.round === 1
            ? '铁卫靠近中线，远程放在后排。招募相同的三枚棋子可升星。'
            : other && field(other).some((u) => roster[u.k].job === 3)
              ? '对方有突袭棋子。把一名铁卫留在后排，保护射手与祭司。'
              : '点击排行查看对手阵型。分散站位可以减轻范围技能的影响。') +
          '</p>') + (p.report && deploy ? btn('last', '上轮战报', 'wide') : '')
  $('bench').innerHTML = Array.from({ length: 8 }, (_, i) => {
    const u = p.units.find((v) => v.pos === 32 + i)
    return `<button data-pos="${32 + i}" aria-label="候补 ${i + 1}" class="${u?.id === selected ? 'selected' : ''}">${u ? portrait(u.k) + '<b>' + star(u.star) + '</b>' : i === 0 ? '<small>候补</small>' : '<span>◇</span>'}</button>`
  }).join('')
  const hint =
    own.length === 0
      ? '点击商店棋子招募，自动上场'
      : own.length < p.level
        ? '还有空位，可继续招募或从候补上阵'
        : '点选或拖动棋子调整站位'
  $('tip').innerHTML =
    unit && deploy
      ? btn('info', roster[unit.k].name + ' ' + star(unit.star) + ' ⓘ', '', unit.k) +
        btn('sell', '出售 ' + price(refund(unit)), 'sell', unit.id) +
        btn('clear', '×')
      : deploy
        ? p.ready
          ? '已准备，等待其他棋手'
          : p.options.length
            ? btn('reward', '选择星印', 'primary')
            : hint
        : !p.hp && w.stage !== 'end'
          ? '第 ' + p.rank + ' 名 · 正在观战'
          : w.stage === 'fight'
            ? w.battle?.winner != null
              ? '本场结束，等待其他棋手'
              : '自动交锋中'
            : ''
  $('actions').innerHTML =
    btn('level', icon('level') + '研习 ' + price(4)) + btn('roll', icon('refresh') + '刷新 ' + price(2))
  $('shop').innerHTML = p.shop
    .map((k, i) => {
      if (k == null) return '<div class="empty">已招募</div>'
      const r = roster[k],
        owned = p.units.filter((u) => u.k === k),
        merge = owned.filter((u) => u.star === 1).length === 2
      return `<button data-act="buy" data-id="${i}" data-k="${k}" class="card cost${r.cost} ${p.gold < r.cost ? 'poor' : ''}" title="${r.spell} · ${r.desc}">
      ${portrait(k)}<strong>${r.name}</strong><small>${title(k)}</small>${price(r.cost)}
      ${owned.length ? '<em>' + (merge ? '可升星' : '已拥有') + '</em>' : ''}</button>`
    })
    .join('')
  if (!deploy) {
    $('actions').innerHTML = btn('book', '图鉴') + btn('economy', '经济')
    $('shop').innerHTML = w.battle
      ? '<div class="inbattle">' +
        [0, 1]
          .map((side) => {
            const team = w.battle.units.filter((u) => u.side === (side ^ Number(w.battle.b === w.watching)))
            return (
              '<div><b>' +
              (side ? opponent : name(w, watch.seat, me)) +
              '</b><div>' +
              team.map((u) => '<span id="survivor' + u.id + '">' + portrait(u.k) + '</span>').join('') +
              '</div></div>'
            )
          })
          .join(icon('突袭')) +
        '</div>'
      : '<div class="inbattle">正在观战</div>'
  }
  const button = deploy
    ? btn('ready', icon('突袭') + (p.ready ? '取消准备' : w.solo ? '开始战斗' : '准备'), 'primary')
    : w.stage === 'end'
      ? btn('end', '查看排名', 'primary')
      : w.stage === 'report' && p.hp
        ? btn('last', '查看战报', 'primary')
        : w.solo
          ? btn('speed', fast ? '恢复 1×' : '加速 2×', 'primary')
          : btn('scout', '查看阵容', '', w.watching)
  $('command').innerHTML =
    (deploy
      ? '<div>' +
        btn('lock', icon('lock') + (p.lock ? '已锁' : '锁定'), p.lock ? 'active' : '') +
        btn('auto', icon('auto') + '布阵') +
        '</div>'
      : '') + button
  $('dock').classList.toggle('closed', !deploy)
  $('game').classList.toggle('playing', w.stage === 'fight')
  phase(w)
}
