'use strict'
// 时间统一以秒计。每次打开信息窗都会冻结模拟和技能特效。
const dist = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.35)
function nearest(p, list) {
  return list.reduce(
    (v, u) => (!v || cellDistance(p, u.fight || point(u)) < cellDistance(p, v.fight || point(v)) ? u : v),
    null
  )
}
const harm = (raw, r) => Math.round((raw * 100) / (100 + r))
function intent(u) {
  const v = nearest(point(u), deployed())
  return v ? { v, hit: harm(stats(u).atk * (u.key === 'nwld' ? 1.5 : 1), stats(v).armor) } : null
}
function intentLabel(u) {
  const a = intent(u)
  return a ? `<span class="intent">${sym('atk')}${a.hit}</span>` : ''
}
function intentText(u) {
  const a = intent(u)
  return `<div class="forecast">${a ? `首击目标　<b>${ownerText(a.v)}</b><p>预计物理伤害 ${a.hit} · 已扣护甲，护盾优先抵消</p>` : '上阵后可预览首击目标'}</div>`
}
function startBattle() {
  if (!deployed().length) return notify('请先让一名单位上阵')
  if (mode !== 'prep' || advance) return
  const token = ++runToken
  Sfx.silence()
  dismiss()
  pick = null
  mode = 'battle'
  render()
  const area = $('fx'),
    ratio = field.offsetHeight / field.offsetWidth
  const team = deployed(),
    all = [...team, ...foes],
    layer = WarFX.layer(area, ratio),
    actions = []
  let t = 0,
    last = 0,
    slow = 0,
    finished = 0,
    lastFall = 0,
    pulse = 3
  const alive = (side) => all.filter((u) => u.enemy === side && u.fight.hp > 0)
  const later = (dt, f) => actions.push({ time: t + dt, f })
  WarFX.warm(all)
  const fx = (...args) => layer.add(t, ...args)
  const show = (f, text, style = '') => {
    const n = document.createElement('strong')
    n.className = 'floating ' + style
    n.textContent = text
    f.stack = t - (f.lastHit ?? -2) < 0.5 ? (f.stack + 1) % 3 : 0
    f.lastHit = t
    const dx = [0, -7, 7][f.stack]
    const screen = camera.project(f)
    n.style.left = Math.max(7, Math.min(93, screen.x + dx)) + '%'
    // 自疗和受击数字从技能名上方飘起，避免遮住施法提示。
    n.style.top = f.castLabel
      ? `max(8%, calc(${screen.y - f.stack * 3}% - ${f.castOffset + 9}cqw))`
      : Math.max(8, screen.y - 14 - f.stack * 3) + '%'
    area.append(n)
    later(0.9, () => n.remove())
  }
  function showCast(u, image, name) {
    const f = u.fight
    f.castLabel?.remove()
    const label = document.createElement('span')
    label.className = 'cast-label'
    label.innerHTML = icon(image, image === gear[0].icon) + name
    label.setAttribute('aria-label', title(u) + '施放' + name)
    // 提示挂在施法单位上，跟随冲锋和移动。同排相邻的长技能名上下错开。
    const base = (u.key === 'nggr' ? 24 : u.enemy ? 22 : 16.5) * growth(u) * camera.scale(f.y)
    // 图标、间距和两侧留白合计约 6cqw，按字数估宽，避免施法时强制布局。
    f.castWidth = 6.1 + 2.8 * name.length
    const screen = camera.project(f)
    const collision = all.some(
      ({ fight: other }) =>
        other !== f &&
        other.hp > 0 &&
        other.castLabel &&
        Math.abs(screen.x - camera.project(other).x) < (f.castWidth + other.castWidth) / 2 + 0.5 &&
        Math.abs((screen.y - camera.project(other).y) * ratio - base + other.castOffset) < 6
    )
    f.castOffset = base + (collision ? 6 : 0)
    label.style.setProperty('--lift', collision ? '6cqw' : '0cqw')
    f.castLabel = label
    f.el.append(label)
    later(1.2, () => {
      label.remove()
      if (f.castLabel === label) f.castLabel = null
    })
  }
  function skillCast(u) {
    const f = u.fight
    slow = Math.max(slow, t + 0.3)
    showCast(u, f.icon, f.skill)
    Sfx.speak(u.key, 'cast')
    fx('aura', f, 0.82, 196, -5)
  }
  function health(f) {
    f.el.querySelector('.bar i').style.width = Math.max(0, (f.hp / f.max) * 100) + '%'
    f.el.querySelector('.bar em').style.width = Math.min(100, (f.shield / f.max) * 100) + '%'
  }
  function heal(u, n, origin) {
    const f = u.fight
    if (f.hp <= 0) return
    const value = Math.min(f.max - f.hp, n)
    f.hp += value
    if (value) show(f, '+' + value, 'heal')
    health(f)
    if (origin && origin !== f) fx('HWPB', f, 0.53, 32, -38, origin)
    if (origin?.key === 'hmpr') {
      fx('heal', f, 1.06, 186, -60)
      Sfx.play('holybolt', 0.6)
    } else {
      fx('bloom', f, 1, 148, -31)
      if (origin) fx('renew', f, 0.94, 128, -40)
      Sfx.play('heal', 0.44, 1, 300)
    }
  }
  // 死亡动作只播一次。战斗计时暂停时，动作、停留和淡出也同时暂停。
  const fallTimes = {
    hfoo: 1.5,
    hkni: 2.48,
    hsor: 1.57,
    hrif: 1.5,
    nhea: 1.86,
    nhrw: 1.92,
    hmpr: 1.9,
    nfsp: 2.21,
    nwld: 1.76,
    nogr: 1.82,
    ohun: 2.08,
    nggr: 2.35,
  }
  function fall(u) {
    const f = u.fight
    f.hp = 0
    f.target = null
    f.dash = null
    f.castLabel?.remove()
    f.castLabel = null
    f.el.classList.remove('attack', 'walk', 'frozen', 'stunned')
    f.el.classList.add('fallen')
    f.el.inert = true
    const duration = fallTimes[u.key] || 1.85
    f.death = { time: t, duration, alpha: 1, index: -1 }
    lastFall = Math.max(lastFall, t + duration + 0.45)
    if (!Torch3D.supported) f.el.style.setProperty('--fall', `url("${unitArt(u.key, '-death')}")`)
    Sfx.play(u.key + '-death', u.key === 'nggr' ? 0.43 : 0.65, 1, 135)
  }
  function updateFall(f) {
    const d = f.death
    if (d.gone) return
    const age = t - d.time
    const frame = Math.min(23, Math.floor((age * 24) / d.duration))
    if (frame !== d.index) {
      d.index = frame
      if (!Torch3D.active)
        f.el.style.setProperty('--fall-frame', `${(frame % 6) * 20}% ${(Math.floor(frame / 6) * 100) / 3}%`)
      if (frame === 23) {
        f.el.classList.add('corpse')
        f.el.style.zIndex = 0
      }
    }
    if (age > d.duration + 0.85) {
      d.alpha = Math.max(0, 1 - (age - d.duration - 0.85) / 0.74)
      f.el.style.opacity = d.alpha
      if (d.alpha === 0) {
        d.gone = true
        f.el.hidden = true
      }
    }
  }
  function hurt(v, raw, kind = 'normal', special = false) {
    const g = v.fight
    if (g.hp <= 0) return
    const amount = harm(raw, kind === 'magic' ? g.res : kind === 'normal' ? g.armor : 0)
    const absorb = Math.min(amount, g.shield)
    g.shield -= absorb
    g.hp -= amount - absorb
    show(
      g,
      (absorb === amount ? '挡 ' : '−') + (amount - absorb || absorb),
      absorb === amount ? 'shield' : special ? 'heavy' : v.enemy ? 'damage' : 'wound'
    )
    g.flashUntil = t + 0.14
    g.el.classList.add('flash')
    later(0.14, () => g.el.classList.remove('flash'))
    health(g)
    if (g.hp <= 0) fall(v)
  }
  function stun(g, freeze = false, duration = 1) {
    if (g.hp <= 0) return
    g.stun = Math.max(g.stun, t + duration)
    g.el.classList.add(freeze ? 'frozen' : 'stunned')
    later(duration, () => {
      if (t >= g.stun) g.el.classList.remove('stunned', 'frozen')
    })
  }
  for (const u of all) {
    const st = stats(u),
      el = document.querySelector(`#army [data-unit="${u.id}"]`)
    u.fight = { ...st, ...point(u), max: st.hp, el, num: 0, shield: 0, stun: 0, cd: 0.82 + (u.id % 4) * 0.1 }
  }
  for (const u of all) u.fight.target = nearest(u.fight, u.enemy ? team : foes)
  if (boon()) Sfx.play('divineshield', 0.52)
  if (boon())
    for (const u of team) {
      u.fight.shield += boon()
      health(u.fight)
      fx('shield', u.fight, 1.1, 136, -68)
    }
  const bearer = wearer(0),
    buff = team.includes(bearer) ? bearer.fight.role : null
  if (buff) {
    showCast(bearer, 4, ['炬火守护', '炬火齐射', '炬火回春'][['先锋', '远攻', '支援'].indexOf(buff)])
    Sfx.play(buff === '先锋' ? 'divineshield' : 'holybolt', 0.5)
    if (buff === '先锋')
      for (const u of team) {
        const g = u.fight
        g.shield += 95
        health(g)
        if (!boon()) fx('shield', g, 1.18, 138, -68)
      }
  }
  function launch(key, f, g, duration, heavy = false) {
    const [shot, sound] = WarFX.weapons[key]
    Sfx.play(sound, heavy ? 0.52 : 0.32, heavy ? 0.91 : 1, 85)
    const size = { bullet: 120, arrow: 169, spear: 148 }[shot] || 124
    fx(shot, g, duration, size * (heavy ? 1.18 : 1), -40, f)
  }
  function impact(key, g, heavy = false) {
    const [, , effect, sound] = WarFX.weapons[key]
    Sfx.play(sound, heavy ? 0.43 : 0.29, 1, 90)
    fx(effect, g, 0.43, heavy ? 124 : 86, effect === 'rock' ? -17 : -39)
    if (heavy && key === 'hrif') fx('flak', g, 0.73, 166, -38)
  }
  function resolveRule(u, v, r) {
    const f = u.fight,
      g = v.fight,
      side = alive(u.enemy),
      enemies = alive(!u.enemy)
    const weak = side.reduce(
      (best, o) => (o.fight.hp / o.fight.max < best.fight.hp / best.fight.max ? o : best),
      u
    )
    const n = r.power
    Sfx.play(r.sound, 0.52, 1, 160)
    const spell = (target, size = 156) => fx(r.effect, target, 0.91, size, -38)
    switch (r.kind) {
      case 'guard':
      case 'oath':
        for (const a of r.kind === 'guard' ? [u] : side) {
          a.fight.shield += n
          health(a.fight)
          spell(a.fight)
        }
        break
      case 'cure':
        heal(weak, n, f)
        break
      case 'grove':
        side.forEach((o) => heal(o, n, f))
        break
      case 'drain':
        spell(g)
        hurt(v, n, 'magic', true)
        heal(u, n, f)
        break
      case 'weaken':
        spell(g)
        g.armor = Math.max(0, g.armor - n)
        show(g, '破甲', 'heavy')
        break
      case 'pierce':
      case 'smash':
      case 'frost':
        spell(g, r.kind === 'smash' ? 240 : 176)
        hurt(v, n, r.kind === 'pierce' ? 'true' : r.kind === 'frost' ? 'magic' : 'normal', true)
        if (r.kind !== 'pierce') stun(g, r.kind === 'frost', r.kind === 'frost' ? 1.2 : 0.8)
        break
      case 'bolt':
        for (const o of [
          v,
          nearest(
            g,
            enemies.filter((o) => o !== v)
          ),
        ].filter(Boolean)) {
          fx('CLPB', o.fight, 0.52, 38, -42, f)
          spell(o.fight)
          hurt(o, n, 'magic', true)
        }
        break
      case 'tide':
      case 'volley':
        for (const o of enemies) {
          if (r.kind === 'volley') launch('nhea', f, o.fight, 0.32)
          later(0.32, () => {
            spell(o.fight)
            hurt(o, n, r.kind === 'volley' ? 'normal' : 'magic')
          })
        }
        if (r.kind === 'tide') heal(weak, 2 * n, f)
        break
      case 'cleave':
      case 'crush':
      case 'blaze':
        {
          const area = r.kind === 'crush' ? f : g
          spell(area, r.kind === 'crush' ? 320 : 232)
          for (const o of enemies)
            if (cellDistance(o.fight, area) <= (r.kind === 'crush' ? 1.6 : r.kind === 'blaze' ? 1.5 : 1.45)) {
              hurt(o, n, r.kind === 'blaze' ? 'magic' : 'normal', true)
              if (r.kind === 'crush') stun(o.fight, false, 0.6)
            }
        }
        break
    }
  }
  function strike(u, v) {
    const f = u.fight,
      g = v.fight,
      n = ++f.num,
      k = u.key
    const rule = roster[k].rule
    const heavy = rule
      ? rule.every
        ? n % rule.every === 0
        : n === 1
      : (n === 1 && ['hfoo', 'hkni', 'nwld'].includes(k)) ||
        (n % 3 === 0 && ['hsor', 'hrif', 'nggr', 'nogr', 'ohun'].includes(k)) ||
        (n % 2 === 0 && ['hmpr', 'nfsp', 'nhrw', 'nhea'].includes(k))
    f.swingAt = t
    f.cd = t + 1.54
    f.animUntil = t + 0.86
    f.el.classList.remove('walk')
    f.el.classList.add('attack')
    if (heavy && k !== 'nwld') skillCast(u)
    if (k === 'hfoo' && n === 1) {
      f.shield += 140
      health(f)
      fx('guard', f, 0.8, 162)
      Sfx.play('defend', 0.57)
    }
    if (k === 'hkni' && n === 1) {
      Sfx.play('stormbolt', 0.55)
      f.dash = { x: f.x, y: f.y, toX: g.x + (f.x > g.x ? 6 : -6), toY: g.y + 7, start: t }
    }
    const ice = k === 'hsor' && heavy
    const ranged = f.range > 1
    // 同一段飞行时间驱动画面和伤害结算。短程留足可见时间，远程在收招前命中。
    const flight = Math.min(0.49, Math.max(0.24, dist(f, g) / (k === 'hrif' ? 158 : 124)))
    const windup = 0.16
    if (ice) {
      Sfx.play('blizzardwave', 0.54)
      for (const o of alive(true)) fx('blizzard', o.fight, 1.08, 220, -65)
    } else if (ranged) {
      later(windup, () => {
        if (f.hp > 0 && f.stun <= t && g.hp > 0) launch(k, f, g, flight, heavy)
      })
    }
    later(ice ? 0.58 : ranged ? windup + flight : 0.38, () => {
      if (f.hp <= 0 || f.stun > t) return
      const victims = alive(!u.enemy)
      if (ice) {
        Sfx.play('frostnova', 0.65)
        for (const o of victims) {
          fx('frost', o.fight, 1.05, 182, -45)
          hurt(o, f.atk * 1.6, 'magic', true)
          stun(o.fight, true)
        }
      } else if (k === 'nogr' && heavy) {
        fx('stomp', f, 0.94, 328, -12)
        Sfx.play('warstomp', 0.59)
        for (const o of victims) if (dist(o.fight, f) < 26) hurt(o, f.atk * 1.5, 'normal', true)
      } else {
        if (g.hp > 0) impact(k, g, heavy)
        const mult =
          n === 1 && k === 'hkni' ? 3 : k === 'hrif' && heavy ? 2 : k === 'nwld' && n === 1 ? 1.5 : 1
        hurt(
          v,
          f.atk * mult,
          k === 'hrif' && heavy ? 'true' : ['hsor', 'nfsp', 'hmpr', 'nhrw'].includes(k) ? 'magic' : 'normal',
          mult > 1
        )
        if (rule && heavy) resolveRule(u, v, rule)
        if (k === 'hkni' && n === 1) {
          stun(g)
          fx('charge', g, 0.86, 263, -16)
          if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
            field.animate(
              [
                { transform: 'translate(0,0)' },
                { transform: 'translate(2px,-2px)' },
                { transform: 'translate(-1px,2px)' },
                { transform: 'none' },
              ],
              { duration: 183 }
            )
        }
        if (k === 'ohun' && heavy) {
          Sfx.play('poisonarrowhit', 0.47)
          fx('poison', g, 0.84, 135)
          hurt(v, 45, 'magic')
        }
        if (k === 'nhea') {
          const extra = nearest(
            f,
            victims.filter((o) => o !== v && inReach(f, o.fight, f.range))
          )
          if (extra) {
            launch(k, f, extra.fight, 0.28)
            later(0.28, () => {
              impact(k, extra.fight)
              hurt(extra, f.atk * 0.65)
            })
          }
        }
        if (heavy && ['nggr', 'nhrw'].includes(k)) {
          const flame = k === 'nggr'
          Sfx.play(flame ? 'flamestrike' : 'lightningbolt', 0.65)
          if (flame) fx('stomp', f, 0.9, 306, -10)
          for (const o of victims) {
            if (flame) fx('lava', o.fight, 1.12, 210, -52)
            else fx('CLPB', o.fight, 0.54, 40, -42, f)
            later(0.29, () => {
              if (!flame) fx('bolt', o.fight, 0.62, 138)
              hurt(o, flame ? 65 : f.atk, 'magic', true)
            })
          }
        }
        if (heavy && k === 'hmpr') {
          const weak = alive(false).sort((a, b) => a.fight.hp / a.fight.max - b.fight.hp / b.fight.max)[0]
          if (weak) heal(weak, 125, f)
        }
        if (heavy && k === 'nfsp') alive(false).forEach((o) => heal(o, 105, f))
      }
      if (n === 1 && buff === '远攻' && !u.enemy) {
        const extra =
          g.hp > 0 && inReach(f, g, f.range)
            ? v
            : nearest(
                f,
                alive(true).filter((o) => inReach(f, o.fight, f.range))
              )
        if (extra) {
          const type = ranged ? k : 'hsor'
          launch(type, f, extra.fight, 0.29)
          later(0.29, () => {
            impact(type, extra.fight)
            hurt(extra, f.atk)
          })
        }
      }
    })
  }
  function tick(dt) {
    t += dt
    for (let i = actions.length - 1; i >= 0; i--) if (actions[i].time <= t) actions.splice(i, 1)[0].f()
    if (t >= pulse && !finished) {
      if (chapter === 1) all.forEach((u) => heal(u, Math.round(u.fight.max * 0.06)))
      if (chapter === 2)
        alive(false).forEach((o) => {
          fx('explosion', o.fight, 0.62, 120, -26)
          Sfx.play('fireball', 0.36)
          hurt(o, 38, 'true')
        })
      if (pulse === 3 && buff === '支援') alive(false).forEach((o) => heal(o, 165))
      pulse += 3
    }
    for (const u of all) {
      const f = u.fight
      if (f.death) {
        updateFall(f)
        continue
      }
      if (finished || f.stun > t) continue
      if (f.dash) {
        const d = f.dash,
          p = Math.min(1, (t - d.start) / 0.34)
        f.x = d.x + (d.toX - d.x) * p * p
        f.y = d.y + (d.toY - d.y) * p * p
        camera.update(f.el, f)
        if (p === 1) f.dash = null
      }
      if (f.animUntil > t) continue
      f.el.classList.remove('attack')
      if (!f.target || f.target.fight.hp <= 0) f.target = nearest(f, alive(!u.enemy))
      if (!f.target) continue
      const g = f.target.fight
      const canStrike = inReach(f, g, attackRange(f, f.num))
      f.el.style.setProperty('--dir', g.x > f.x ? 1 : -1)
      if (!canStrike && t > 0.58) {
        const speed = u.key === 'hkni' && !f.num ? 55 : u.key === 'nwld' ? 32 : 20
        const a = Math.min(1, (speed * dt) / dist(g, f))
        f.x += (g.x - f.x) * a
        f.y += (g.y - f.y) * a
        f.el.classList.add('walk')
      } else {
        f.el.classList.remove('walk')
        if (t >= f.cd && canStrike) strike(u, f.target)
      }
      // 相邻单位略微让开，避免血条与技能反馈完全重合。
      for (const other of alive(u.enemy)) {
        const h = other.fight
        if (h === f || dist(h, f) > 13) continue
        f.x = Math.max(9, Math.min(91, f.x + dt * 7 * (h.x > f.x ? -1 : 1)))
      }
      camera.update(f.el, f)
    }
    Torch3D.tick(t)
    layer.draw(t)
    if (!finished && (!alive(true).length || !alive(false).length || t > 65)) finished = t
    if (finished && t - finished > 1.3 && t >= lastFall) {
      const won = !alive(true).length && alive(false).length > 0
      cancelBattle()
      Sfx.play(won ? 'win' : 'lose', 0.67)
      if (won) {
        if (chapter === 2) openPanel('end')
        else rewards()
      } else {
        hp = Math.max(0, hp - 20)
        render()
        openPanel('fail')
      }
    }
  }
  function loop(ms) {
    if (token !== runToken) return
    const dt = Math.min((ms - last) / 1000, 0.041)
    last = ms
    if (overlay.hidden && !document.hidden) tick(dt * (t < slow ? 0.56 : 1))
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}
reset()
const shelf = new URLSearchParams(location.search).get('book')
if (['units', 'gear'].includes(shelf)) openPanel('book', shelf)
else if (Object.hasOwn(roster, shelf)) {
  openPanel('book', 'units')
  openPanel('folio', shelf)
}
