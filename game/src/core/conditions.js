import { HZ } from './rules.js'

// Both clients and the authoritative world use the same fixed-step clock.
export const fieldRules = {
  tide: ['潮汐', '每轮先退潮 4 秒，敌人减速 15%，再涨潮 2 秒，敌人加速 55%。抓住涨潮前一刻施放霜爆。'],
  cargo: [
    '截金',
    '每波四名金环迅足携带军饷，走到半程时金环消失。提前击杀每名可得 18 金币，试试把外圈游侠设为迅足优先。',
  ],
  split: ['晶裂', '铁卫倒下时分裂出两只晶灵，生命各为铁卫的 15%。晶灵不掉落金币，击杀仍能充能。'],
  wind: [
    '风台',
    '每波更换四处风台，青绿色光环标示下波生效位置。台上守卫射程增加 36，攻击间隔缩短 25%。',
  ],
  storm: [
    '引雷',
    '从第 3 秒起，每 5 秒锁定离终点最近的敌人。1.5 秒后击中蓝圈，扣除 55% 最大生命，领主损失 20%。用冰弓留住敌人。',
  ],
  eclipse: [
    '日蚀',
    '第 5 秒首次日蚀，此后每 7 秒一次。未冻结的敌军获得相当于 25% 最大生命的护盾。末波领主同时拥有治疗、震慑和狂暴。',
  ],
}
export const stormRadius = 115
export const highTide = (time) => time % (6 * HZ) >= 4 * HZ
export const eclipseIn = (time) => (5 * HZ - (time % (7 * HZ)) + 7 * HZ) % (7 * HZ)
export const windPad = (state, slot) => {
  if (state.condition !== 'wind' || slot == null || slot < 0) return false
  const wave = state.wave + (state.phase === 'ready' ? 1 : 0)
  // Opposite flanks have mirrored pairs. Cycle without moving an existing building.
  return [
    [0, 3],
    [1, 4],
    [2, 5],
    [6, 7],
  ][(wave - 1) % 4].includes(slot % 8)
}
export function fieldStatus(s) {
  switch (s.condition) {
    case 'tide': {
      const high = highTide(s.time)
      return (
        (high ? '涨潮' : '退潮') +
        ' ' +
        Math.ceil(((high ? 6 : 4) * HZ - (s.time % (6 * HZ))) / HZ) +
        '秒'
      )
    }
    case 'cargo':
      return '截金 +' + s.cargoGold
    case 'split':
      return '晶灵 ' + s.shardCount
    case 'wind':
      return '风台 ' + s.buildings.filter((b, i) => b && windPad(s, i)).length + '/4'
    case 'storm':
      return s.strike ? '落雷 ' + ((s.strike.at - s.time) / HZ).toFixed(1) + '秒' : '雷击蓄势'
    case 'eclipse':
      return eclipseIn(s.time) ? '日蚀 ' + Math.ceil(eclipseIn(s.time) / HZ) + '秒' : '日蚀降临'
  }
}

export function fieldTick(w, hurt) {
  const u = w.units
  if (w.condition === 'eclipse' && eclipseIn(w.time) === 0) {
    for (let i = 0; i < u.id.length; i++)
      if (u.id[i] && !u.ice[i]) u.shield[i] = Math.max(u.shield[i], Math.ceil(u.max[i] * 0.25))
    w.events.push(['pulse', 0, 0, 'eclipse'])
  }
  if (w.condition !== 'storm') return
  if (w.time % (5 * HZ) === 3 * HZ) {
    let closest = Infinity
    for (let i = 0; i < u.id.length; i++)
      if (u.id[i]) {
        const left = w.map.lanes[u.lane[i]].length - u.d[i]
        if (left >= closest) continue
        closest = left
        w.strike = { x: u.x[i], y: u.y[i], at: w.time + 1.5 * HZ }
      }
  }
  if (w.strike?.at === w.time) {
    const { x, y } = w.strike
    for (let i = 0; i < u.id.length; i++)
      if (u.id[i] && (u.x[i] - x) ** 2 + (u.y[i] - y) ** 2 <= stormRadius ** 2)
        hurt(w, i, Math.ceil(u.max[i] * (u.kind[i] === 3 ? 0.2 : 0.55)))
    w.strike = null
    w.events.push(['thunder', x, y, stormRadius])
  }
}
