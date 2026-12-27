import { solo, snapshot, command, step } from './engine.js'
import { $, btn } from './ui.js'

// A separate deterministic world keeps the test out of the player's save,
// record and room. Extend health to retain the full draw load for 15 seconds.
export function benchmark(view, popup) {
  const w = solo(true, 789)
  w.round = 12
  for (const p of w.players) {
    p.units = Array.from({ length: 8 }, (_, i) => ({
      id: ++w.uid,
      k: (p.seat * 4 + i) % 20,
      star: 3,
      pos: i * 4,
    }))
    p.enemy = [2, 1, 4, 3][p.seat - 1]
    p.level = 8
    p.seals = [1, 3, 5]
  }
  command(w, { action: 'ready', epoch: w.epoch, round: 12 }, 1)
  for (const f of w.fights)
    for (const u of f.units) {
      u.hp *= 15
      u.max = u.hp
    }
  let elapsed = 0,
    acc = 0,
    last = 0,
    second = -1
  const samples = []
  return {
    state: snapshot(w),
    done: false,
    resume() {
      last = 0
    },
    advance(now, delta) {
      elapsed += delta
      acc += delta
      if (acc >= 50) {
        while (acc >= 50) {
          step(w)
          acc -= 50
        }
        view.sync(snapshot(w), 0)
      }
      const remaining = Math.ceil((16500 - elapsed) / 1000)
      if (remaining !== second) {
        second = remaining
        $('phase').textContent = '满编测试　' + remaining + 's'
      }
      if (elapsed < 16500) return false
      this.done = true
      const n = samples.length
      const fps = ((n * 1000) / samples.reduce((a, b) => a + b, 0)).toFixed(1)
      const p95 = samples.sort((a, b) => a - b)[Math.floor(n * 0.95)]?.toFixed(1)
      const result = n ? fps + ' FPS · P95 ' + p95 + ' ms' : '没有足够的采样'
      $('tip').textContent = result
      popup(
        'bench',
        '满编测试完成',
        '<h3>' +
          result +
          '</h3><p>' +
          view.name +
          '　绘制倍率 ' +
          view.ratio.toFixed(2) +
          '×</p>' +
          '<p>预热 1.5 秒后，统计约 15 秒的绘制帧间隔。P95 表示 95% 的间隔不超过该数值。此测试不测量温度和功耗。</p>' +
          btn('repeat', '重新测试', 'primary wide') +
          btn('home', '返回大厅', 'wide')
      )
      return true
    },
    record(now) {
      if (elapsed < 1500) return
      if (last) samples.push(now - last)
      last = now
    },
  }
}
