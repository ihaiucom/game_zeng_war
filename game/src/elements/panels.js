import {
  equipment,
  cost,
  attributes,
  roles,
  spells,
  orderFor,
  recommended,
  canRank,
  rankGate,
  spellCost,
  cooldown,
  HZ,
  edge,
  stages,
  encounters,
  rageTime,
} from './rules.js'
import { refund } from './progression.js'

export const art = (i) =>
  `<i class="relic" style="background-position:${((i % 8) * 100) / 7}% ${Math.floor(i / 8) * 20}%"></i>`
export const spellArt = (id) => art(Object.keys(spells).sort().indexOf(id))
const itemArt = (i, n) => art(18 + i * 3 + n)
const groups = ['推荐', '攻击', '法术', '防御', '移动', '全部']
const pick = (active) => (active ? 'chosen' : '')
const line = (i, h, index) => {
  const n = h.gear[i],
    names = equipment[i][1]
  return `<div class="path ${i === index ? 'highlight' : ''}">${names
    .map(
      (name, t) => `
   <button class="${n > t ? 'owned' : ''}" data-select="${i}" aria-label="${name} 路线">
    ${itemArt(i, t)}<span>${name}</span><small>${n > t ? '✓ 已购' : '◈ ' + cost(t)}</small>
    ${h.order === i && n === t ? '<b>预</b>' : ''}
   </button>`,
    )
    .join('')}</div>`
}
export function quick(h) {
  const i = recommended(h),
    n = h.gear[i]
  if (i < 0 || cost(n) > h.gold) return ''
  return `${itemArt(i, n)}<span>${equipment[i][1][n]}<small>${h.order === i ? '预购' : n ? '升级' : '购买'} · ${cost(n)}</small></span>`
}
export function shop(h, ui) {
  const a = attributes(h)
  const group = ui.group ?? 0
  const list =
    group === 0
      ? orderFor(h.role)
      : equipment.map((_, i) => i).filter((i) => group === 5 || equipment[i][0] === groups[group])
  const i = list.includes(ui.item) ? ui.item : list.includes(recommended(h)) ? recommended(h) : list[0]
  const n = h.gear[i],
    t = Math.min(2, n),
    full = !n && !h.slots.includes(-1)
  const [type, names, stat, passive] = equipment[i]
  const blocked = n === 3 || full || h.gold < cost(n)
  const next = n === 3 ? '已满阶' : full ? '装备槽已满' : (n ? '升级' : '购买') + '　◈ ' + cost(n)
  return `<div class="forge">
 <aside>${groups.map((s, id) => `<button data-group="${id}" class="${pick(group === id)}">${s}</button>`).join('')}</aside>
 <section class="inventory"><div class="tiers"><span>基础</span><span>进阶</span><span>传说</span></div><div class="paths">${list.map((j) => line(j, h, i)).join('')}</div></section>
 <section class="inspect">
  <div class="piece">${itemArt(i, t)}<div><small>${type}　${['Ⅰ', 'Ⅱ', 'Ⅲ'][t]} 阶</small><strong>${names[t]}</strong></div></div>
  <div class="traits"><p>每阶　${stat}</p><p><b>满阶</b>　${passive}</p></div>
  <div class="orders">${n < 3 && !full ? `<button class="alt" data-order="${i}">${h.order === i ? '取消预购' : '预购路线'}</button>` : ''}
  <button class="primary" data-item="${i}" data-tier="${n}" ${blocked ? 'disabled' : ''}>${next}</button>
  ${n ? `<button class="sell" data-sell="${i}" data-tier="${n}">出售${names[n - 1]}　+${refund(n)}</button>` : ''}</div>
 </section>
 </div>
 <div class="loadout"><b>装备栏</b>${h.slots.map((j, k) => (j < 0 ? `<span>${k + 1}</span>` : `<button class="${pick(i === j)}" data-owned="${j}" aria-label="查看${equipment[j][1][h.gear[j] - 1]}">${itemArt(j, h.gear[j] - 1)}<small>${['', 'Ⅰ', 'Ⅱ', 'Ⅲ'][h.gear[j]]}</small></button>`)).join('')}
 <div>生命 ${h.max}　普攻 ${Math.round(a.basic * roles[h.role].atk)}<br>法强 ${Math.round(a.power * 100)}%　移速 ${Math.round(a.speed)}</div></div>`
}
export function training(h) {
  return `<p>英雄 Lv.${h.level}　<b class="gold">可用技能点 ${h.points}</b></p>
 ${h.deck
   .map((id, i) => {
     const n = h.ranks[i],
       s = spells[id]
     const why =
       n === 5
         ? '已满级'
         : h.level < rankGate(n)
           ? 'Lv.' + rankGate(n) + ' 解锁'
           : h.points
             ? '＋ 加点'
             : '待升级'
     return `<div class="train">${spellArt(id)}<div><b>${s.name}　Lv.${n}</b><small>消耗 ${spellCost(h, id)}　冷却 ${+(cooldown(h, i) / HZ).toFixed(2)} 秒</small><p>${s.text}</p></div><button class="primary" data-rank="${i}" ${canRank(h, i) ? '' : 'disabled'}>${why}</button></div>`
   })
   .join('')}
 <p>每通关一次全队升 1 级，获得 1 点，仅在战备营地分配。每点使伤害、治疗或护盾提高 16%，迅光延长 0.8 秒。每点另减 3% 基础冷却。换配方保留该位置等级。</p>`
}
export function route(w) {
  const colors = ['#7bd48d', '#ff985d', '#76dfff', '#b9a0ff', '#ff7e94']
  return stages
    .map((s, i) => {
      const outline = Array.from({ length: 100 }, (_, j) => {
        const { x, y } = edge(i, (j * 2 * Math.PI) / 100)
        return Math.round(x) + ',' + Math.round(y)
      }).join(' ')
      return `<div class="ruin ${i === w.stage ? 'current' : ''}" style="--tint:${colors[i]}"><svg viewBox="-490 -320 980 640"><polygon points="${outline}" stroke="currentColor" stroke-width="18" fill="currentColor" fill-opacity=".22"/>${s.pads.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor"/>`).join('')}</svg><div><b>${i + 1} · ${s.name}　${i === w.stage ? '当前' : i < w.stage ? '已完成' : ''}</b><small>${s.land} · ${s.hint}</small><span>${s.elite} · ${s.trait}</span>
        <span>${s.boss} · ${s.warning}</span>
        <span class="timing">预警 ${(encounters[i].warning / HZ).toFixed(1)} 秒　·　${rageTime({ stage: i, hard: w.hard })} 秒后狂暴</span></div></div>`
    })
    .join('')
}
