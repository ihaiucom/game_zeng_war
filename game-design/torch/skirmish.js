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
  return v
    ? {
        v,
        hit:
          harm(stats(u).atk * (u.key === 'nwld' ? 2 : 1), stats(v).armor) +
          harm(stats(u).opening || 0, stats(v).armor) +
          harm(stats(u).arcane || 0, stats(v).res),
      }
    : null
}
function intentLabel(u) {
  const a = intent(u)
  return a ? `<span class="intent">${sym('atk')}${a.hit}</span>` : ''
}
function intentText(u) {
  const a = intent(u)
  return `<div class="forecast">${a ? `首击目标　<b>${ownerText(a.v)}</b><p>预计首击伤害 ${a.hit} · 已扣护甲，护盾优先抵消</p>` : '上阵后可预览首击目标'}</div>`
}
function startBattle() {
  if (Torch3D.pending) return notify('等待资源就绪，或切换轻量显示')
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
  const bonds = formationBonds(team).filter((b) => b.tier)
  const activeBond = (id) => bonds.find((b) => b.id === id)
  const procs = {}
  let rage = 0
  function proc(b, u) {
    procs[b.name] = (procs[b.name] || 0) + 1
    const f = u.fight
    if (!f.castLabel) showCast(u, b.image, b.name)
    else show(f, b.name, 'bond-' + b.id)
    const badge = document.querySelector('[data-bond="' + b.id + '"]')
    badge?.classList.add('fired')
    later(0.7, () => badge?.classList.remove('fired'))
  }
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
    // 具体施法者与目标效果交由各技能处理。
  }
  // 图标、倒计时和数值共用战斗时钟。相同效果只刷新时长，不叠加。
  function recalc(f) {
    let haste = 1,
      move = 1,
      attack = 1,
      armor = f.baseArmor,
      mp = f.regen
    for (const b of f.effects.values()) {
      haste += b.speed || 0
      move += b.move || 0
      attack += b.attack || 0
      armor += b.armor || 0
      mp += b.regen || 0
    }
    f.atk = Math.round((f.baseAtk + (f.souls || 0) * 9) * attack)
    f.armor = Math.max(0, armor)
    f.haste = Math.max(0.35, haste)
    f.move = Math.max(0.25, move)
    f.manaRegen = mp
    const control = f.effects.get('control')?.art
    f.el.classList.toggle(
      'overhead',
      f.effects.get('clapSlow')?.art === 'clapTarget' || control === 'sleep' || stunArt.has(control)
    )
    f.dirty = true
  }
  function mark(f, id, image, label, note, duration = 0, params = {}) {
    if (f.hp <= 0) return
    f.effects.set(id, {
      image,
      label,
      note,
      duration,
      start: t,
      end: duration ? t + duration : Infinity,
      ...params,
    })
    recalc(f)
  }
  function unmark(f, id) {
    if (f.effects.delete(id)) {
      if (id === 'blood' || id === 'rage')
        f.el.classList.toggle('enlarged', f.effects.has('blood') || f.effects.has('rage'))
      recalc(f)
    }
  }
  function sunder(g, amount) {
    if (g.hp <= 0) return
    const loss = Math.min(g.baseArmor, amount + (g.effects.get('armor')?.loss || 0))
    if (loss) mark(g, 'armor', 30, '破甲', '护甲 −' + loss, 0, { loss, armor: -loss, harmful: true })
  }
  function refreshAuras() {
    for (const o of all) {
      const f = o.fight
      if (f.hp <= 0) continue
      for (const key of Object.keys(auras)) {
        const owner = all.find((a) => a.enemy === o.enemy && a.key === key && a.fight.hp > 0)
        if (!owner) {
          unmark(f, key)
          continue
        }
        if (f.effects.has(key)) continue
        if (
          (key === 'Hamg' && !f.cost) ||
          (key === 'Emoo' && f.range === 1) ||
          (key === 'Udre' && f.range > 1)
        )
          continue
        const a = roster[key].passive
        const mods = {
          Hamg: { regen: 4 },
          Hpal: { armor: 12 },
          Otch: { speed: 0.15, move: 0.1 },
          Udea: { move: 0.1 },
          Emoo: { attack: 0.15 },
        }
        mark(f, key, a.image, a.name, owner.fight.name + ' · ' + a.note, 0, {
          ...mods[key],
          continuous: true,
          art: owner === o ? a.effect : 'recipient',
        })
      }
    }
  }
  function refreshBadges(f) {
    if (f.barAt > t && !f.dirty) return
    f.barAt = t + 0.1
    if (f.cost) f.el.querySelector('.mana-line i').style.transform = 'scaleX(' + Math.min(1, f.mp / 100) + ')'
    const box = f.el.querySelector('.effects')
    if (f.dirty) {
      const shown = [...f.effects.values()].sort((a, b) => Number(b.duration > 0) - Number(a.duration > 0))
      f.badges = shown.slice(0, 3)
      box.innerHTML =
        f.badges
          .map(
            (b) =>
              '<span class="' +
              (b.harmful ? 'negative' : b.continuous ? 'permanent' : '') +
              '" title="' +
              b.label +
              '">' +
              icon(b.image) +
              '</span>'
          )
          .join('') + (shown.length > 3 ? '<small>+' + (shown.length - 3) + '</small>' : '')
      f.dirty = false
    }
    f.badges?.forEach((b, i) => {
      if (b.duration)
        box.children?.[i]?.style.setProperty('--elapsed', Math.max(0, (b.end - t) / b.duration) * 360 + 'deg')
    })
  }
  function upkeep(u, dt) {
    const f = u.fight
    f.now = t
    for (const [k, b] of f.effects) if (b.end <= t) unmark(f, k)
    if (f.cost) f.mp = Math.min(100, f.mp + dt * f.manaRegen)
    if (f.second <= t) {
      f.second++
      if (f.effects.has('Udea')) heal(u, 9)
      if (f.effects.has('stone')) heal(u, 80, f)
      if (u.key === 'ninf')
        for (const v of alive(!u.enemy))
          if (cellDistance(v.fight, f) <= 1.6) {
            mark(v.fight, 'burn', f.icon, f.skill, '每秒受到 28 点法术伤害', 1.05, {
              harmful: true,
              art: 'burn',
            })
            hurt(v, 28, 'magic', false, f)
          }
      if (f.effects.has('unholy')) {
        f.hp = Math.max(1, f.hp - 9)
        health(f)
      }
    }
    refreshBadges(f)
  }
  function enrage(v) {
    const f = v.fight
    if (!v.boss || f.raged || f.hp <= 0 || f.hp > f.max * 0.5) return
    f.raged = true
    const name = ['战吼', '月井护壁', '熔火暴走'][chapter]
    showCast(v, [10, 22, 42][chapter], name)
    slow = Math.max(slow, t + 0.55)
    Sfx.play(['bloodlust', 'divineshield', 'flamestrike'][chapter], 0.8)
    if (chapter === 2) {
      mark(f, 'eruption', 42, name, Road.bossTips[chapter])
      pulse = Math.min(pulse, t + 2)
      fx('lava', f, 1.3, 292, -45)
    } else
      for (const u of alive(true)) {
        const a = u.fight
        if (chapter === 0) {
          mark(a, 'roar', 10, name, '攻速 +35%', 5, { speed: 0.35 })
          fx('bloodlust', a, 1.4, 168, -24)
        } else {
          a.shield += 160
          health(a)
          fx('shield', a, 1.5, 185, -26)
        }
      }
  }
  function health(f) {
    if (f.shield > 0 && !f.effects.has('shield')) mark(f, 'shield', 22, '护盾', '优先抵消伤害，耗尽后失效')
    if (f.shield <= 0) unmark(f, 'shield')
    f.el.querySelector('.bar i').style.width = Math.max(0, (f.hp / f.max) * 100) + '%'
    f.el.querySelector('.bar em').style.width = Math.min(100, (f.shield / f.max) * 100) + '%'
  }
  function heal(u, n, origin) {
    const f = u.fight
    if (f.hp <= 0) return
    const value = Math.min(f.max - f.hp, n)
    if (origin) origin.healed += value
    f.hp += value
    if (!value) return
    show(f, '+' + value, 'heal')
    health(f)

    if (origin?.key === 'Oshd') fx('healingWave', f, 1.3, 174, -35)
    else if (origin?.key === 'hmpr' || origin?.key === 'nfsp') {
      fx('bloom', f, 1.24, 176, -35)
      Sfx.play('heal', 0.55)
    } else if (!origin || origin === f) {
      fx('bloom', f, 0.87, 127, -35)
      Sfx.play('heal', 0.41, 1, 300)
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
    if (f.airborne) {
      f.airborne = null
      f.lift = f.lean = 0
      camera.update(f.el, f)
    }
    f.castLabel?.remove()
    f.castLabel = null
    f.el.classList.remove('attack', 'walk', 'frozen', 'stunned')
    f.el.classList.add('fallen')
    f.el.inert = true
    const duration = fallTimes[u.key] || 1.85
    f.death = { time: t, duration, alpha: 1, index: -1 }
    if (f.passive) refreshAuras()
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
  function hurt(v, raw, kind = 'normal', special = false, source, shared = false) {
    const g = v.fight
    if (g.hp <= 0) return
    if (kind === 'magic' && (g.effects.has('stone') || g.effects.has('whirl')))
      return show(g, '免疫', 'shield')
    if (g.invincible > t) {
      show(g, '圣盾', 'shield')
      return
    }
    let amount = harm(raw, kind === 'magic' ? g.res : kind === 'normal' ? g.armor : 0)
    if (!shared) {
      if (g.effects.has('rage')) amount = Math.round(amount * 1.4)
      if (g.effects.has('defend') && source?.range > 1 && kind === 'normal') amount = Math.round(amount * 0.6)
      if (g.effects.has('link')) {
        const others = alive(v.enemy).filter((o) => o !== v && o.fight.effects.has('link'))
        if (others.length) {
          const share = Math.floor((amount * 0.3) / others.length)
          amount -= share * others.length
          for (const o of others) if (share) hurt(o, share, 'true', false, source, true)
        }
      }
    }
    const protection = activeBond('human')
    if (
      protection &&
      !v.enemy &&
      g.faction === 'human' &&
      !g.rescued &&
      g.hp + g.shield - amount < g.max / 2
    ) {
      const knight = nearest(
        g,
        protection.members.filter((o) => o !== v && o.fight.hp > 0)
      )
      if (knight) {
        g.rescued = true
        g.shield += protection.power
        proc(protection, v)
        fx('HWPB', g, 0.65, 30, -36, knight.fight)
        fx('shield', g, 1.35, 208, -52)
        Sfx.play('divineshield', 0.5, 1, 200)
      }
    }
    const absorb = Math.min(amount, g.shield)
    g.shield -= absorb
    const actual = Math.min(g.hp, amount - absorb)
    if (source) source.damage += actual
    g.taken += actual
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
    enrage(v)
    if (v.key === 'ugar' && !g.stoned && g.hp > 0 && g.hp < g.max * 0.5) {
      g.stoned = true
      Sfx.play('stoneformmorph1', 0.56)
      mark(g, 'stone', g.icon, g.skill, '免疫法术 · 护甲 +30 · 每秒回复 80 生命', stoneSeconds, { armor: 30 })
      g.el.classList.remove('walk', 'attack')
      showCast(v, g.icon, g.skill)
      fx('dust', g, 1.1, 190, 0)
    }
    if (g.hp <= 0) {
      fall(v)
      const souls = activeBond('undead')
      if (!souls) return
      const host = souls.members
        .filter((o) => o.fight.hp > 0)
        .sort((a, b) => a.fight.hp / a.fight.max - b.fight.hp / b.fight.max)[0]
      if (host) {
        const f = host.fight
        proc(souls, host)
        fx('soul', f, 0.46, 171, -38, g)
        if ((f.souls || 0) < 4) {
          f.souls = (f.souls || 0) + 1
          mark(f, 'souls', 35, '亡魂收割', '本场攻击 +' + f.souls * 9)
        }
        heal(host, souls.power, f)
        Sfx.play('deathcoil', 0.43, 0.95, 280)
      }
    }
  }
  function stun(
    g,
    freeze = false,
    duration = 1,
    label = freeze ? '冰冻' : '眩晕',
    image = freeze ? 1 : 'AHtb',
    art = freeze ? 'chill' : 'daze'
  ) {
    if (g.hp <= 0) return
    if (g.stun > t + duration) return
    g.stun = t + duration
    mark(g, 'control', image, label, '无法行动', duration, { harmful: true, art })
    g.el.setAttribute('data-control', label)
    g.el.classList.remove('stunned', 'frozen')
    g.el.classList.add(freeze ? 'frozen' : 'stunned')
    later(duration, () => {
      if (t >= g.stun) g.el.classList.remove('stunned', 'frozen')
    })
  }
  function knockUp(g, source, skill) {
    if (g.hp <= 0 || g.invincible > t) return
    const d = cellDistance(g, source) || 1
    g.airborne = {
      skill,
      start: t,
      x: g.x,
      y: g.y,
      z: g.lift || 0,
      dx: (g.x - source.x) / d,
      dy: (g.y - source.y) / d,
    }
    g.dash = null
    g.el.classList.remove('walk')
    stun(g, false, skill.air, '击飞', skill.icon, null)
  }
  // 先更新落点再处理本帧待命的攻击，保证落地和眩晕之间没有可行动的空帧。
  function updateFlight(g) {
    const { skill, start, x, y, z, dx, dy } = g.airborne
    const { p, push, lift, lean } = flightPose(skill, t - start)
    g.x = Math.max(8, Math.min(92, x + dx * push))
    g.y = Math.max(12, Math.min(92, y + dy * push))
    g.lift = lift + z * (1 - p)
    g.lean = lean
    camera.update(g.el, g)
    if (p < 1) return
    g.airborne = null
    stun(g, false, skill.stun, '眩晕', skill.icon, skill.art)
    fx('dust', { x: g.x, y: g.y }, 0.56, 180, 0)
    Sfx.play('rockheavybashmetal', 0.33, 0.87, 175)
  }
  for (const u of all) {
    const st = stats(u),
      el = document.querySelector(`#army [data-unit="${u.id}"]`)
    u.fight = {
      ...st,
      ...point(u),
      max: st.hp,
      hp: remaining(u, st.hp),
      baseAtk: st.atk,
      baseArmor: st.armor,
      mp: Math.min(100, st.mana),
      manaRegen: st.regen,
      skillReady: 0,
      spent: 0,
      casts: 0,
      effects: new Map(),
      dirty: true,
      now: 0,
      second: 1,
      haste: 1,
      move: 1,
      damage: 0,
      taken: 0,
      healed: 0,
      el,
      num: 0,
      shield: 0,
      stun: 0,
      cd: 0.82 + (u.id % 4) * 0.1,
    }
  }
  refreshAuras()
  for (const u of all) {
    const f = u.fight
    if (u.key === 'ninf')
      mark(f, 'flames', f.icon, f.skill, '周围敌人每秒受到 28 点法术伤害', 0, { art: 'immolate' })
    if (u.key === 'ntrg') mark(f, 'spikes', f.icon, f.skill, '反弹近战普攻伤害的 30%')
    if (u.key === 'hkni')
      mark(f, 'sunderBlade', f.icon, f.skill, '对中甲目标伤害 +15%', 0, { art: 'sunderBlade' })
    if (u.key === 'nban') mark(f, 'hide', f.icon, f.skill, '首次出手时现身')
  }
  for (const u of all) u.fight.target = nearest(u.fight, u.enemy ? team : foes)
  if (boon()) Sfx.play('divineshield', 0.52)
  if (boon())
    for (const u of team) {
      u.fight.shield += boon()
      health(u.fight)
      fx('shield', u.fight, 1.1, 136, -68)
    }
  for (const u of all) {
    const f = u.fight
    const shield = (f.barrier || 0) + alive(u.enemy).reduce((n, v) => n + (v.fight.aura || 0), 0)
    if (shield) {
      f.shield += shield
      health(f)
      fx('shield', f, 0.9, 132, -68)
    }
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
    const [fallback, sound] = WarFX.weapons[key]
    const shot =
      typeof effectAssets !== 'undefined' && Torch3D.active
        ? effectAssets.missiles[key] || fallback
        : fallback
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
  function grantBlood(u) {
    const f = u.fight
    const recipients = alive(u.enemy).filter((o) => !o.fight.effects.has('blood'))
    const a = recipients.sort((a, b) => Number(a === u) - Number(b === u) || b.fight.atk - a.fight.atk)[0]
      ?.fight
    if (!a) return
    mark(a, 'blood', f.icon, f.skill, '攻速 +40% · 移速 +25% · 体型 +30%', u.key === 'oshm' ? 60 : 40, {
      speed: 0.4,
      move: 0.25,
      art: 'blood',
    })
    a.el.classList.add('enlarged')
    if (!Torch3D.supported) fx('bloodlust', a, 1.6, 176, -42)
  }
  function clap(v, source) {
    const g = v.fight
    if (g.hp <= 0 || g.invincible > t || g.effects.has('whirl')) return
    if (source) knockUp(g, source, knockups.Hmkg)
    mark(g, 'clapSlow', 'AHtc', '雷霆震击', '攻速和移速 −50%', 3, {
      speed: -0.5,
      move: -0.5,
      harmful: true,
      art: source ? null : 'clapTarget',
    })
  }
  function berserk(f) {
    mark(f, 'rage', f.icon, f.skill, '攻速 +50% · 受到伤害 +40%', 3, { speed: 0.5, art: 'rage' })
    f.el.classList.add('enlarged')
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
    const scale = (value) => spellValue(f, value)
    const n = scale(r.power)
    const hit = (v, amount, kind, heavy) => hurt(v, amount, kind, heavy, f)
    Sfx.play(r.sound, 0.52, 1, 160)
    const spell = (target, size = 156) => fx(r.effect, target, 0.91, size, -38)
    // 兵种专属施法节奏与目标选择。延时动作和战斗共享暂停、死亡与计时。
    const near = (origin, radius) => enemies.filter((o) => cellDistance(origin, o.fight) <= radius)
    const strongest = (list) => list.reduce((a, b) => (a.fight.atk >= b.fight.atk ? a : b))
    const dot = (o, amount, count, name = '毒矛') => {
      const p = o.fight
      mark(p, 'poison', f.icon, name, '每秒受到 ' + amount + ' 点法术伤害', count, {
        harmful: true,
        art: u.key === 'uabo' ? 'disease' : u.key === 'owyv' ? 'venom' : null,
      })
      const applied = p.effects.get('poison')
      for (let i = 1; i <= count; i++)
        later(i, () => {
          if (p.hp > 0 && applied === p.effects.get('poison')) {
            if (u.key !== 'uabo' && (u.key !== 'owyv' || !Torch3D.active)) fx('poison', p, 0.7, 136, -35)
            hit(o, amount, 'magic')
          }
        })
    }
    switch (u.key) {
      case 'Hpal':
        weak.fight.invincible = t + healing.immunity
        mark(weak.fight, 'immune', 'AHds', '圣盾术', '免疫全部伤害', healing.immunity)
        fx('shield', weak.fight, healing.immunity, 205, -35)
        fx('heal', weak.fight, 1.32, 220, -53)
        heal(weak, scale(healing.Hpal), f)
        return
      case 'Hamg': {
        const at = { x: g.x, y: g.y }
        for (const delay of [0, 0.52, 1.04])
          later(delay, () => {
            fx('blizzard', at, 1.02, 312, -50)
            later(0.29, () => {
              for (const o of near(at, 1.7)) {
                hit(o, scale(68), 'magic', true)
                if (delay > 1) {
                  fx('frost', o.fight, 1.02, 160)
                  stun(o.fight, true, 1)
                }
              }
            })
          })
        return
      }
      case 'hspt': {
        const burned = Math.min(20, Math.floor(g.mp))
        g.mp -= burned
        if (burned) hit(v, burned, 'magic', true)
        f.shield += 35
        health(f)
        fx('feedback', g, 1, 150, -35)
        return
      }
      case 'hdhw':
        stun(g, false, 1.8, '魔法枷锁', 'Amls', 'shackle')
        fx('CLPB', g, 1.8, 26, -42, f)
        for (const i of [0, 0.6, 1.2]) later(i, () => hit(v, scale(68), 'magic', true))
        return
      case 'oshm':
      case 'nsth':
        grantBlood(u)
        return
      case 'nnsw': {
        const a = side.slice().sort((a, b) => a.fight.armor - b.fight.armor)[0].fight
        mark(a, 'frostArmor', f.icon, f.skill, '护甲 +20 · 减速近战攻击者', 6, {
          art: 'frostArmor',
          armor: 20,
        })
        return
      }
      case 'nfel': {
        const amount = Math.min(100, Math.floor(g.mp))
        g.mp -= amount
        fx('CLPB', g, 0.48, 33, -40, f)
        fx('manaBurn', g, 0.8, 198, -38)
        if (amount) hit(v, amount, 'magic', true)
        return
      }
      case 'unec': {
        const a = strongest(side).fight
        mark(a, 'unholy', f.icon, f.skill, '攻速 +60% · 每秒消耗 9 生命', 5, { speed: 0.6, art: 'unholy' })
        return
      }
      case 'orai':
      case 'ucry': {
        const net = u.key === 'orai'
        const dur = net ? 1.8 : 1.4
        if (net || !Torch3D.active) fx(r.effect, g, dur, 194, -27)
        stun(g, false, dur, f.skill, f.icon, net ? null : 'web')
        if (net) hit(v, 80, 'normal', true)
        else sunder(g, 10)
        return
      }
      case 'otbk':
        berserk(f)
        return
      case 'ospw':
        for (const o of side) {
          const a = o.fight
          mark(a, 'link', f.icon, f.skill, '分摊 30% 伤害', 4, { art: 'link' })
          fx('linkZap', a, 1, 155, -42)
          a.shield += scale(45)
          health(a)
          if (a !== f) fx('HWPB', a, 0.85, 23, -35, f)
        }
        return
      case 'Oshd': {
        const pool = side
          .filter((o) => o.fight.hp < o.fight.max)
          .sort((a, b) => a.fight.hp / a.fight.max - b.fight.hp / b.fight.max)
          .slice(0, 3)
        pool.forEach((o, i) =>
          later(0.32 * i, () => {
            fx('HWPB', o.fight, 0.52, 46, -35, i ? pool[i - 1].fight : f)
            heal(o, scale(healing.Oshd * 0.8 ** i), f)
          })
        )
        return
      }
      case 'ugho':
        mark(f, 'frenzy', f.icon, f.skill, '攻速 +25%', 2.6, { speed: 0.25 })
        break
      case 'uabo':
        mark(f, 'plague', f.icon, f.skill, '周围敌人受到感染', 3, { art: 'plague' })
        for (const o of near(f, 1.6)) dot(o, 44, 3, f.skill)
        return
      case 'uban':
      case 'nmsc':
        mark(g, 'curse', f.icon, f.skill, '每 3 次攻击落空 1 次', 6, { harmful: true, art: 'curse' })
        return
      case 'Udre':
        if (enemies.length) {
          const enemy = strongest(enemies).fight
          stun(enemy, false, 2.4, f.skill, f.icon, 'sleep')
        }
        return
      case 'Ucrl': {
        const dx = g.x - f.x,
          dy = g.y - f.y,
          len = Math.hypot(dx, dy) || 1
        const steps = cellDistance(f, g)
        if (steps > 0.55) fx('impaleMiss', { x: f.x + dx * 0.48, y: f.y + dy * 0.48 }, 0.66, 112, 0)
        for (const o of enemies) {
          const a = o.fight,
            x = a.x - f.x,
            y = a.y - f.y
          if (o === v || (x * dx + y * dy >= 0 && Math.abs(x * dy - y * dx) / len < 11)) {
            later(cellDistance(a, f) * knockups.Ucrl.delay, () => {
              if (a.hp <= 0) return
              spell({ x: a.x, y: a.y }, 195)
              if (a.effects.has('stone') || a.effects.has('whirl') || a.invincible > t)
                return show(a, '免疫', 'shield')
              hit(o, n, 'magic', true)
              knockUp(a, f, knockups.Ucrl)
            })
          }
        }
        return
      }
      case 'emtg':
        for (const o of near(f, 2)) {
          mark(o.fight, 'taunted', f.icon, '嘲讽', '强制攻击山岭巨人', 2.5, { harmful: true })
          o.fight.target = u
        }
        break
      case 'owyv':
      case 'edry':
        if (u.key === 'edry')
          mark(g, 'slow', 'Aslo', '减速', '攻速 −25% · 移速 −50%', 3, {
            speed: -0.25,
            move: -0.5,
            harmful: true,
            art: 'slow',
          })
        dot(v, u.key === 'edry' ? 32 : 52, u.key === 'owyv' ? venomSeconds : 3, f.skill)
        return
      case 'edoc': {
        const amount = scale(healing.edoc)
        mark(weak.fight, 'renew', f.icon, f.skill, '每秒恢复 ' + amount + ' 生命', 4, { art: 'renew' })
        const renewal = weak.fight.effects.get('renew')
        for (const delay of [0.5, 1.5, 2.5, 3.5])
          later(delay, () => {
            if (weak.fight.effects.get('renew') === renewal) heal(weak, amount, f)
          })
        return
      }
      case 'edot':
        mark(g, 'faerie', f.icon, f.skill, '护甲 −22', 6, { armor: -22, harmful: true, art: 'faerie' })
        hit(v, scale(105), 'magic', true)
        return
      case 'Edem':
        mark(f, 'immolate', f.icon, f.skill, '灼烧周围敌人', 3, { art: 'immolate' })
        for (const i of [0, 1, 2])
          later(i, () => {
            if (f.hp > 0)
              for (const o of alive(!u.enemy).filter((o) => cellDistance(o.fight, f) <= 1.6)) {
                if (o.fight.invincible > t || o.fight.effects.has('whirl') || o.fight.effects.has('stone'))
                  continue
                mark(o.fight, 'burn', f.icon, f.skill, '持续灼烧', 1, { harmful: true, art: 'burn' })
                hit(o, scale(72), 'magic', true)
              }
          })
        return
      case 'Ewar':
        fx('knives', f, 1.34, 355, -34)
        for (const o of near(f, 2.5)) {
          fx('bladeShot', o.fight, 0.27, 126, -35, f)
          later(0.27, () => hit(o, scale(175), 'normal', true))
        }
        return
    }
    if (u.key === 'Udea') {
      const restore = weak.fight.hp < weak.fight.max * 0.7
      const receiver = restore ? weak.fight : g
      const flight = receiver === f ? 0 : 0.34
      if (flight) fx('soul', receiver, flight, 165, -45, f)
      later(flight, () => {
        if (receiver.hp <= 0) return
        fx('coilBurst', receiver, 0.66, 165, -45)
        fx('coilHit', receiver, 1.65, 242, 0)
        if (restore) heal(weak, n, f)
        else hit(v, scale(165), 'magic', true)
      })
      return
    }
    if (u.key === 'Ulic') {
      for (const o of enemies)
        if (o !== v && cellDistance(o.fight, g) <= 1.4) {
          fx('frost', o.fight, 0.7, 123, -32)
          hit(o, n * 0.5, 'magic')
        }
    }
    if (u.key === 'odoc') {
      const post = { x: weak.fight.x, y: weak.fight.y }
      fx('ward', post, 1.65, 162, -18)
      for (const delay of [0, 0.85])
        later(delay, () => {
          for (const o of alive(u.enemy)) if (cellDistance(o.fight, post) <= 1.5) heal(o, n, f)
        })
      return
    }
    if (u.key === 'Hblm' || u.key === 'Obla') {
      const blade = u.key === 'Obla',
        center = blade ? f : { x: g.x, y: g.y }
      if (blade) {
        mark(f, 'whirl', f.icon, f.skill, '旋风期间免疫法术', whirlwind.duration, { art: 'spin' })
        f.animUntil = t + whirlwind.duration
      }
      const pulses = blade ? whirlwind.hits : 3
      for (let i = 0; i < pulses; i++)
        later(i * (blade ? whirlwind.interval : 0.36), () => {
          if (blade && f.hp <= 0) return
          if (!blade) fx('lava', center, 0.72, 237, -38)
          for (const o of alive(!u.enemy))
            if (cellDistance(o.fight, center) <= (blade ? 1.6 : 1.5)) {
              if (blade) fx('rifle', o.fight, 0.24, 95, -39)
              if (!blade)
                mark(o.fight, 'flame', f.icon, f.skill, '烈焰灼烧', 0.8, { harmful: true, art: 'flameMark' })
              hit(o, n, blade ? 'normal' : 'magic', true)
            }
        })
      return
    }
    if (u.key === 'hgry') {
      hit(v, n, 'magic', true)
      const extra = nearest(
        g,
        enemies.filter((o) => o !== v)
      )
      if (extra) {
        launch('hgry', g, extra.fight, 0.29, true)
        later(0.29, () => {
          impact('hgry', extra.fight)
          hit(extra, n, 'magic', true)
        })
      }
      return
    }
    if (u.key === 'Ofar' || u.key === 'esen') {
      const lightning = u.key === 'Ofar'
      let prev = lightning ? f : g
      const pool = enemies.filter((o) => o !== v)
      for (let i = 0; i < (lightning ? 3 : 2); i++) {
        const dest = lightning && !i ? v : nearest(prev, pool)
        if (!dest) break
        const origin = prev
        prev = dest.fight
        if (pool.includes(dest)) pool.splice(pool.indexOf(dest), 1)
        later(i * 0.24, () => {
          fx(lightning ? 'CLPB' : 'weaponesen', dest.fight, 0.29, lightning ? 42 : 142, -41, origin)
          later(0.22, () => {
            if (lightning) spell(dest.fight, 118)
            else fx('rifle', dest.fight, 0.34, 98, -40)
            hit(dest, lightning ? n * 0.75 ** i : n, lightning ? 'magic' : 'normal', true)
          })
        })
      }
      return
    }
    if (u.key === 'umtw') {
      for (const o of enemies)
        if (cellDistance(o.fight, g) <= 1.5)
          for (const delay of [0, 0.7, 1.4])
            later(delay, () => {
              if (o.fight.hp > 0) {
                mark(o.fight, 'plagueHit', f.icon, f.skill, '感染瘟疫', 0.9, {
                  art: 'disease',
                  harmful: true,
                })
                hit(o, n, 'magic')
              }
            })
      return
    }
    if (u.key === 'Emoo') {
      enemies.forEach((o, i) =>
        later(i * 0.14, () => {
          fx('moonfall', o.fight, 1.06, 238, -55)
          later(0.4, () => {
            fx('bolt', o.fight, 0.56, 134, -29)
            hit(o, n, 'magic', true)
          })
        })
      )
      return
    }
    if (u.key === 'Ekee') {
      fx('tranquility', f, 2.1, 445, -42)
      for (const delay of springWaves)
        later(delay, () => {
          if (f.hp > 0)
            alive(u.enemy).forEach((o) => {
              fx('calm', o.fight, 0.85, 188, -44)
              heal(o, n, f)
            })
        })
      return
    }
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
        hit(v, n, 'magic', true)
        heal(u, n, f)
        break
      case 'weaken':
        spell(g)
        sunder(g, n)
        show(g, '破甲', 'heavy')
        break
      case 'pierce':
      case 'smash':
      case 'frost':
        spell(g, r.kind === 'smash' ? 240 : 176)
        hit(v, n, r.kind === 'pierce' ? 'true' : r.kind === 'frost' ? 'magic' : 'normal', true)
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
          hit(o, n, 'magic', true)
        }
        break
      case 'tide':
      case 'volley':
        for (const o of enemies) {
          if (r.kind === 'volley') launch('nhea', f, o.fight, 0.32)
          later(0.32, () => {
            spell(o.fight)
            hit(o, n, r.kind === 'volley' ? 'normal' : 'magic')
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
              hit(o, n, r.kind === 'blaze' ? 'magic' : 'normal', true)
              if (u.key === 'Hmkg') clap(o, f)
              else if (r.kind === 'crush') stun(o.fight, false, 0.6)
            }
        }
        break
    }
  }
  function bondHit(u, v) {
    if (u.enemy) return
    const f = u.fight,
      g = v.fight,
      b = activeBond(f.faction)
    if (!b) return
    if (b.id === 'orc') {
      if (f.fury) {
        f.fury = false
        f.el.classList.remove('frenzy')
        later(0.42, () => {
          if (f.hp <= 0 || f.stun > t) return
          const target =
            g.hp > 0
              ? v
              : nearest(
                  f,
                  alive(true).filter((o) => inReach(f, o.fight, f.range))
                )
          if (!target) return
          if (f.range > 1) launch(u.key, f, target.fight, 0.22)
          fx('cleave', target.fight, 0.55, 143, -38)
          later(0.22, () => hurt(target, (f.atk * b.power) / 100, 'normal', true, f))
        })
      }
      if (++rage === 5) {
        rage = 0
        proc(b, u)
        Sfx.play('bloodlust', 0.46, 1.1, 180)
        for (const o of b.members)
          if (o.fight.hp > 0) {
            o.fight.fury = true
            o.fight.el.classList.add('frenzy')
            fx('cleave', o.fight, 0.5, 120, -35)
          }
      }
      const bar = document.querySelector('[data-bond="orc"] small')
      if (bar) bar.textContent = rage + '/5'
    }
    if (b.id === 'night' && g.hp > 0) {
      g.mark = ((g.mark || 0) + 1) % 3
      g.el.setAttribute('data-moon', String(g.mark))
      if (!g.mark) {
        proc(b, u)
        fx('moonfall', g, 0.96, 230, -66)
        Sfx.play('starfalltarget', 0.46, 1.15, 180)
        later(0.28, () => {
          fx('bolt', g, 0.5, 160, -29)
          hurt(v, b.power, 'magic', true, f)
          stun(g, true, 0.6)
        })
      }
    }
  }
  function itemHit(u, v, n) {
    const f = u.fight,
      g = v.fight
    if (n === 1 && f.opening) hurt(v, f.opening, 'normal', true, f)
    if (f.arcane) hurt(v, f.arcane, 'magic', true, f)
    if (f.leech && f.hp < f.max) heal(u, f.leech, f)
    if (f.shred && g.hp > 0) sunder(g, f.shred)
    if (n % 3 !== 0) return
    if (f.slow && g.hp > 0) {
      stun(g, true, f.slow)
      fx('frost', g, 0.85, 140, -42)
    }
    if (f.splash) {
      fx('flak', g, 0.58, 162, -43)
      for (const o of alive(!u.enemy))
        if (cellDistance(o.fight, g) <= 1.5) hurt(o, f.splash, 'normal', true, f)
    }
    if (f.mend) {
      const weak = alive(u.enemy).sort((a, b) => a.fight.hp / a.fight.max - b.fight.hp / b.fight.max)[0]
      if (weak) heal(weak, f.mend, f)
    }
  }
  function strike(u, v) {
    const f = u.fight,
      g = v.fight,
      n = ++f.num,
      k = u.key
    const hit = (v, amount, kind, heavy) => hurt(v, amount, kind, heavy, f)
    const rule = roster[k].rule
    const restorative = healingSkills.has(k)
    const canBuff = !['oshm', 'nsth'].includes(k) || alive(u.enemy).some((o) => !o.fight.effects.has('blood'))
    const passive = ['ogru', 'ntrg', 'ninf', 'ugar'].includes(k)
    const heavy = passive
      ? false
      : f.cost
        ? canBuff &&
          f.mp >= f.cost &&
          t >= f.skillReady &&
          (!restorative || alive(u.enemy).some((a) => a.fight.hp < a.fight.max * healTrigger))
        : k === 'hspt'
          ? true
          : rule
            ? rule.every
              ? n % rule.every === 0
              : n === 1
            : (n === 1 && ['hfoo', 'hkni', 'nwld'].includes(k)) ||
              (n % 3 === 0 && ['hsor', 'hrif', 'nggr', 'nogr', 'ohun'].includes(k)) ||
              (n % 2 === 0 && ['hmpr', 'nfsp', 'nhrw', 'nhea'].includes(k))
    if (f.effects.has('hide')) unmark(f, 'hide')
    f.casting = heavy
    f.swingAt = t
    if (heavy) {
      f.casts++
      if (f.cost) {
        f.mp -= f.cost
        f.spent += f.cost
        f.skillReady = t + f.cooldown
        mark(f, 'casting', f.icon, f.skill + ' · 冷却', '魔法足够且冷却结束后施放', f.cooldown, {
          cooling: true,
        })
      }
    }
    f.cd = t + 1.54 / f.haste
    f.animUntil = t + 0.86
    f.el.classList.remove('walk')
    f.el.classList.add('attack')
    if (heavy) skillCast(u)
    if (f.effects.has('curse') && n % 3 === 0 && !(f.cost && heavy)) {
      show(g, '未命中', 'shield')
      return
    }
    if (k === 'hfoo' && n === 1) {
      mark(f, 'defend', 'Adef', '举盾防御', '远程普攻伤害 −40%', 4)
      f.shield += 140
      health(f)
      fx('guard', f, 0.8, 162)
      Sfx.play('defend', 0.57)
    }
    if (k === 'hkni' && n === 1) {
      Sfx.play('stormbolt', 0.55)
      const approach = Math.min(1, 0.55 / (cellDistance(f, g) || 1))
      f.dash = {
        x: f.x,
        y: f.y,
        toX: g.x + (f.x - g.x) * approach,
        toY: g.y + (f.y - g.y) * approach,
        start: t,
      }
    }
    const ice = k === 'hsor' && heavy
    const ranged = f.range > 1
    // 同一段飞行时间驱动画面和伤害结算。短程留足可见时间，远程在收招前命中。
    const flight = Math.min(0.49, Math.max(0.24, dist(f, g) / (k === 'hrif' ? 158 : 124)))
    const windup = 0.16
    if (k === 'orai' && heavy) fx('netShot', g, 0.38, 174, -32, f)
    if (ice) {
      Sfx.play('slowcaster', 0.48)
      fx('slowCast', f, 0.6, 174, -42)
    } else if (
      ranged &&
      !(
        heavy &&
        [
          'oshm',
          'nsth',
          'uban',
          'nmsc',
          'unec',
          'nnsw',
          'edoc',
          'edot',
          'odoc',
          'ospw',
          'nhrw',
          'hmpr',
          'nfsp',
          'Oshd',
          'Hamg',
          'Hblm',
          'Emoo',
          'Ekee',
        ].includes(k)
      )
    ) {
      later(windup, () => {
        if (f.hp > 0 && f.stun <= t && !f.effects.has('stone') && g.hp > 0) {
          if (k === 'ucry' && heavy) fx('webShot', g, flight, 142, -38, f)
          else launch(k, f, g, flight, heavy)
        }
      })
    }
    later(ice ? 0.58 : ranged ? windup + flight : meleeHit, () => {
      if (f.hp <= 0 || f.stun > t || f.effects.has('stone')) return
      const victims = alive(!u.enemy)
      const connected = g.hp > 0
      if (ice) {
        mark(g, 'slow', 'Aslo', '减速术', '攻速 −25% · 移速 −60%', 6, {
          speed: -0.25,
          move: -0.6,
          harmful: true,
          art: 'slow',
        })
        hit(v, f.atk, 'magic')
      } else if (k === 'nogr' && heavy) {
        fx('stomp', f, 0.94, 328, -12)
        Sfx.play('warstomp', 0.59)
        for (const o of victims) if (dist(o.fight, f) < 26) hit(o, f.atk * 1.5, 'normal', true)
      } else {
        const aid =
          heavy &&
          [
            'oshm',
            'nsth',
            'unec',
            'nnsw',
            'odoc',
            'edoc',
            'Ekee',
            'Oshd',
            'hmpr',
            'nfsp',
            'ospw',
            'Hpal',
          ].includes(k)
        if (g.hp > 0 && !aid && !(heavy && f.cost)) impact(k, g, heavy)
        const mult =
          n === 1 && k === 'hkni'
            ? 3
            : k === 'hrif' && heavy
              ? 2
              : k === 'nwld' && (n === 1 || n % 5 === 0)
                ? 2
                : 1
        const before = g.hp
        if (!aid)
          hit(
            v,
            f.atk * mult * (k === 'hkni' && g.armor >= 10 && g.armor <= 24 ? 1.15 : 1),
            k === 'hrif' && heavy
              ? 'true'
              : ['hsor', 'nfsp', 'hmpr', 'nhrw'].includes(k)
                ? 'magic'
                : 'normal',
            mult > 1
          )
        if (!ranged && connected && !aid) {
          if (g.effects.has('spikes') && before > g.hp) {
            fx('thorns', g, 0.34, 165, -32)
            hurt(u, Math.round((before - Math.max(0, g.hp)) * 0.3), 'true', false, g)
          }
          if (g.effects.has('frostArmor'))
            mark(f, 'chill', 'ACfu', '霜甲寒气', '攻速和移速 −30%', 3, {
              art: 'chill',
              speed: -0.3,
              move: -0.3,
              harmful: true,
            })
        }
        if (f.hp <= 0) return
        if (rule && heavy) {
          const other = g.hp > 0 ? v : nearest(f, alive(!u.enemy))
          if (other) resolveRule(u, other, rule)
        }
        if (k === 'hkni' && n === 1) {
          knockUp(g, f, knockups.hkni)
          fx('dust', { x: g.x, y: g.y }, 0.48, 155, 0)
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
          Sfx.play('berserkerrage', 0.55)
          berserk(f)
        }
        if (k === 'nhrw' && heavy) Sfx.play('faeriefire', 0.53)
        if (k === 'nhrw' && heavy)
          mark(g, 'faerie', f.icon, f.skill, '护甲 −18', 6, { armor: -18, art: 'faerie', harmful: true })
        if (k === 'nhea') {
          const extra = nearest(
            f,
            victims.filter((o) => o !== v && inReach(f, o.fight, f.range))
          )
          if (extra) {
            launch(k, f, extra.fight, 0.28)
            later(0.28, () => {
              impact(k, extra.fight)
              hit(extra, f.atk * 0.65)
            })
          }
        }
        if (heavy && k === 'nggr') {
          Sfx.play('thunderclap', 0.65)
          fx('clap', f, 1.3, 388, -10)
          for (const o of victims)
            if (cellDistance(f, o.fight) <= 2) {
              hit(o, 100, 'magic', true)
              clap(o)
            }
        }
        if (heavy && (k === 'hmpr' || k === 'nfsp')) {
          const weak = alive(u.enemy).sort((a, b) => a.fight.hp / a.fight.max - b.fight.hp / b.fight.max)[0]
          if (weak) heal(weak, spellValue(f, healing[k]), f)
        }
        if (aid) return
      }
      if (connected) {
        if (f.cost) f.mp = Math.min(100, f.mp + 8)
        if (f.effects.has('Udre')) heal(u, Math.round(f.atk * 0.18), f)
        bondHit(u, v)
        itemHit(u, v, n)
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
            hit(extra, f.atk)
          })
        }
      }
    })
  }
  function tick(dt) {
    t += dt
    for (const u of all) if (u.fight.airborne) updateFlight(u.fight)
    for (let i = actions.length - 1; i >= 0; i--) if (actions[i].time <= t) actions.splice(i, 1)[0].f()
    if (t >= pulse && !finished) {
      if (chapter === 1) {
        for (const u of all) if (u.fight.hp < u.fight.max * 0.7) heal(u, Math.round(u.fight.max * 0.03))
      }
      const eruption = chapter === 2 && foes.some((u) => u.boss && u.fight.raged && u.fight.hp > 0)
      if (chapter === 2)
        alive(false).forEach((o) => {
          fx('explosion', o.fight, 0.62, 120, -26)
          Sfx.play('fireball', 0.36)
          hurt(o, eruption ? 58 : 38, 'true')
        })
      if (pulse === 3 && buff === '支援') alive(false).forEach((o) => heal(o, 95))
      pulse += eruption ? 2 : 3
    }
    for (const u of all) {
      const f = u.fight
      if (f.death) {
        updateFall(f)
        continue
      }
      if (finished) continue
      upkeep(u, dt)
      if (f.airborne || f.stun > t || f.effects.has('stone')) continue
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
        const a = Math.min(1, (speed * f.move * dt) / dist(g, f))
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
      const report = {
        procs,
        duration: Math.round(t),
        timedOut: finished >= 65,
        units: team
          .map(({ id, key, fight: { damage, taken, healed, hp, max, casts, spent } }) => ({
            id,
            key,
            damage,
            taken,
            healed,
            left: Math.max(0, hp),
            max,
            casts,
            spent,
          }))
          .sort((a, b) => b.damage - a.damage),
      }
      cancelBattle(!Adventure.enabled)
      Sfx.play(won ? 'win' : 'lose', 0.67)
      if (Adventure.enabled) return Adventure.finish(won, report)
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
    if (overlay.hidden && !document.hidden && !Torch3D.pending) tick(dt * (t < slow ? 0.56 : 1))
    if (token === runToken) requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}
Adventure.boot()
$('bootStatus')?.remove()
const shelf = new URLSearchParams(location.search).get('book')
if (['units', 'gear'].includes(shelf)) openPanel('book', shelf)
else if (Object.hasOwn(roster, shelf)) {
  openPanel('book', 'units')
  openPanel('folio', shelf)
}
