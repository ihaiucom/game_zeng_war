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
  const plan = Adventure.modern?.() ? Tactics.intent(u, deployed()) : null
  const v = plan ? plan.v : nearest(point(u), deployed())
  return v
    ? {
        v,
        plan,
        hit:
          harm(stats(u).atk * (u.key === 'nwld' ? 2 : 1), stats(v).armor) +
          harm(stats(u).opening || 0, stats(v).armor) +
          harm(stats(u).arcane || 0, stats(v).res),
      }
    : null
}
function intentLabel(u) {
  const a = intent(u)
  if (a?.plan) {
    const { plan, defender } = a.plan
    const label = a.plan.revealed
      ? '显形'
      : defender
        ? '被拦'
        : plan?.kind === '沉默'
          ? '沉默'
          : plan?.kind === '灼魂锁链'
            ? '锁链'
            : Tactics.raids.has(u.key)
              ? '突袭'
              : Tactics.profile(u).tag
    return `<span class="intent intel">${label} ${a.hit}</span>`
  }
  return a ? `<span class="intent">${sym('atk')}${a.hit}</span>` : ''
}
function intentText(u) {
  const a = intent(u)
  if (a?.plan) {
    const { plan, target, defender } = a.plan
    return `<div class="forecast">预计首击　<b>${ownerText(a.v)}</b> · ${a.hit} 伤害
      ${defender ? `<p>${title(defender)}将为${title(target)}拦截</p>` : ''}
      ${plan ? `<p>技能意图 · ${plan.kind} → ${ownerText(plan.o)}${plan.kind === '沉默' && plan.o.items.includes(28) ? ' · 护符可抵消' : ''}</p>` : ''}
      <small>按当前站位预估，接敌和施法时重新判断。</small></div>`
  }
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
    pulse = 3,
    forecastAt = chapter === 3 || chapter === 4 ? 4 : Infinity
  const sigil = Adventure.sigil?.()
  const largeWave = !!Adventure.modern?.() && foes.length >= 7
  const bonds = formationBonds(team).filter((b) => b.tier)
  const activeBond = (id) => bonds.find((b) => b.id === id)
  const procs = {}
  // 所有预告、打断和持续效果共用战斗时钟，暂停面板不会消耗时间。
  const modern = !!Adventure.modern?.(),
    events = []
  function note(text) {
    if (events.length >= 8) events.shift()
    events.push(t.toFixed(1) + ' 秒　' + text)
  }
  function reduced(g, id, duration) {
    if (!modern) return duration
    const records = (g.resists ??= {})
    if (!records[id] || records[id].end <= t) records[id] = { hits: 0, end: t + 5 }
    const times = records[id].hits++
    if (times >= 2) {
      show(g, '抵抗', 'shield')
      return 0
    }
    // 大波次内同一名我军再次受控时缩短持续时间，保留首个控制的反制价值。
    const repeat = largeWave && g.ally && id === 'control' ? 0.3 : 0.5
    return duration * (times ? repeat : 1) * (g.boss ? 0.5 : 1)
  }
  function release(f) {
    const a = f.castingSpell?.o.fight
    if (a?.reservedControl === f) a.reservedControl = null
    if (a?.reservedHeal === f) a.reservedHeal = null
    f.castingSpell = null
    f.castLabel?.classList.remove('casting-now')
    unmark(f, 'windup')
  }
  function interrupt(g) {
    if (!modern || (!g.castingSpell && !g.channel)) return
    g.castLabel?.remove()
    g.castLabel = null
    if (g.channel?.o?.fight.boundTo === g) {
      const bound = g.channel.o.fight
      if (bound.effects.get('control')?.art === 'shackle') {
        bound.stun = t
        unmark(bound, 'control')
        bound.el.classList.remove('stunned')
      }
      bound.boundTo = null
    }
    if (g.castingSpell) {
      const refund = Math.floor((g.cost || 0) / 2)
      g.spent -= refund
      g.mp = Math.min(100, g.mp + refund)
      g.skillReady = t + 2
      mark(g, 'casting', g.icon, '打断 · 冷却', '重新准备技能', 2, { cooling: true })
      release(g)
    }
    g.channel = null
    unmark(g, 'channel')
    note(g.name + '的' + g.skill + '被打断')
    show(g, '打断', 'heavy')
    g.animUntil = t
  }
  function stop(g, id, name, duration, image, art) {
    if (g.hp <= 0 || g.invincible > t) return
    if (id === 'silence' && g.ward) {
      g.ward = false
      show(g, '免疫', 'shield')
      fx('shield', g, 0.8, 138, -40)
      note(g.name + '的禁咒护符抵消沉默')
      return
    }
    if (id !== 'wound') duration = reduced(g, id, duration)
    if (!duration) return
    if (id === 'silence') interrupt(g)
    mark(
      g,
      id,
      image,
      name,
      { root: '无法移动', disarm: '无法普攻', wound: '受到的治疗降低 40%', silence: '无法施放主动法术' }[id],
      duration,
      { harmful: true, art }
    )
    show(g, name, 'heavy')
    if (id === 'silence' || id === 'disarm') note(g.name + '被' + name)
  }
  function cleanse(o, id = Tactics.canClean(o)) {
    if (!id) return false
    const g = o.fight,
      tag = g.effects.get(id)
    if (!tag || g.airborne) return false
    if (id === 'control') {
      g.stun = t
      g.el.classList.remove('frozen', 'stunned')
      if (g.boundTo?.channel?.o === o) interrupt(g.boundTo)
    }
    unmark(g, id)
    fx('bloom', g, 0.7, 148, -35)
    show(g, '净化', 'heal')
    note(g.name + '解除了' + tag.label)
    return true
  }
  function dispel(g) {
    const id = ['blood', 'unholy', 'renew', 'link', 'frostArmor'].find((k) => g.effects.has(k))
    if (!id) return false
    note(g.name + '的' + g.effects.get(id).label + '被驱散')
    unmark(g, id)
    show(g, '驱散', 'heavy')
    fx('feedback', g, 0.6, 142, -34)
    return true
  }
  function cast(u) {
    const f = u.fight,
      k = u.key
    if (
      !modern ||
      (!f.cost && k !== 'nfel') ||
      f.mp < (f.cost || 0) ||
      t < f.skillReady ||
      f.effects.has('silence') ||
      f.channel ||
      f.castingSpell ||
      f.checkAt > t
    )
      return false
    f.checkAt = t + 0.2
    const plan = Tactics.spell(u, alive(!u.enemy), alive(u.enemy), chapter)
    if (!plan) return false
    const { o, kind } = plan,
      g = o.fight,
      isHeal = kind === '治疗'
    if (k === 'ndqn' && kind !== '沉默') {
      f.hold ??= t
      if (t - f.hold < 1) return false
    }
    f.hold = null
    const delay = kind === '沉默' || k === 'hdhw' ? 0.2 : isHeal || kind === '净化' ? 0.4 : 0.65
    const name =
      kind === '沉默'
        ? '寂静咒'
        : kind === '净化' || kind === '灼魂锁链'
          ? kind
          : k === 'uban'
            ? '诅咒'
            : f.skill
    f.castingSpell = plan
    if (isHeal) g.reservedHeal = f
    if (Tactics.control.has(k)) g.reservedControl = f
    f.mp -= f.cost || 0
    f.spent += f.cost || 0
    f.casts++
    f.casting = true
    f.swingAt = t
    f.animUntil = t + Math.max(0.75, delay)
    f.cd = t + 1.54 / f.haste
    f.el.classList.remove('walk')
    f.el.classList.add('attack')
    skillCast(u, name)
    f.castLabel?.classList.add('casting-now')
    mark(f, 'windup', f.icon, '施法 · ' + name, '目标 ' + g.name, delay, { cooling: true })
    const cd = k === 'nfel' || k === 'uban' || kind === '净化' ? 5 : k === 'ndqn' ? 6 : f.cooldown
    later(delay, () => {
      if (plan !== f.castingSpell) return
      release(f)
      if (f.hp <= 0 || finished) return
      if (g.hp <= 0 || (g.invincible > t && o.enemy !== u.enemy)) {
        f.mp = Math.min(100, f.mp + (f.cost || 0))
        f.spent -= f.cost || 0
        f.skillReady = t + 0.35
        return
      }
      f.skillReady = t + cd
      mark(f, 'casting', f.icon, name + ' · 冷却', '技能冷却中', cd, { cooling: true })
      if (kind === '净化') {
        cleanse(o)
        return
      }
      if (kind === '沉默') {
        fx('feedback', g, 0.9, 168, -35)
        Sfx.play('manaburn', 0.44)
        if (!Tactics.magicSafe(o)) stop(g, 'silence', '沉默', 1.6, f.icon, 'curse')
        return
      }
      if (k === 'hmpr' || k === 'nfsp') {
        heal(o, spellValue(f, f.healBase), f)
        return
      }
      if (k === 'nhrw') {
        mark(g, 'faerie', f.icon, f.skill, '护甲 −18', 6, { armor: -18, art: 'faerie', harmful: true })
        Sfx.play('faeriefire', 0.5)
        return
      }
      if (k === 'hsor') {
        if (f.level >= 5) dispel(g)
        const debuff = (a) =>
          mark(a, 'slow', f.icon, f.skill, '攻速 −25% · 移速 −40%', f.stars >= 2 ? 5 : 3, {
            speed: -0.25,
            move: -0.4,
            harmful: true,
            art: 'slow',
          })
        debuff(g)
        fx('frost', g, 0.7, 130, -42)
        if (f.level >= 3) sunder(g, 10)
        if (f.level === 10) stun(g, true, 1)
        if (f.stars === 3)
          for (const a of alive(!u.enemy)) if (a !== o && cellDistance(a.fight, g) <= 1.5) debuff(a.fight)
        return
      }
      if (k === 'oshm' || k === 'nsth') {
        const boost = (a) => {
          const duration = k === 'oshm' && f.stars >= 2 ? 7 : 5
          if (k === 'oshm' && f.level >= 5) cleanse(a, a.fight.effects.has('disarm') ? 'disarm' : 'slow')
          mark(a.fight, 'blood', f.icon, f.skill, '攻速 +35% · 移速 +20%', duration, {
            speed: 0.35,
            move: 0.2,
            art: 'blood',
          })
          a.fight.el.classList.add('enlarged')
          if (k === 'oshm' && f.level >= 3) {
            a.fight.shield += f.stars === 3 ? 135 : 45
            health(a.fight)
          }
        }
        boost(o)
        Sfx.play('bloodlust', 0.52)
        const extra = alive(u.enemy).find(
          (a) => a !== o && !a.fight.effects.has('blood') && cellDistance(f, a.fight) <= 3
        )
        if (extra && k === 'oshm' && f.level === 10) boost(extra)
        return
      }
      if (k === 'unec') {
        if (f.level >= 5) cleanse(o, g.effects.has('curse') ? 'curse' : 'disarm')
        if (f.stars === 3) {
          g.shield += 130
          health(g)
        }
        mark(
          g,
          'unholy',
          f.icon,
          f.skill,
          f.level === 10 ? '攻速 +50%' : '攻速 +50% · 每秒消耗 8 生命',
          f.stars >= 2 ? 6 : 4,
          { speed: 0.5, art: 'unholy', free: f.level === 10 }
        )
        return
      }
      const span = { Hamg: 1.36, hdhw: 1.8, Ekee: 1.36, Emoo: 1.3 }[k]
      if (span) {
        f.channel = plan
        mark(f, 'channel', f.icon, '引导 · ' + name, '被控制或沉默将中止', span)
        f.animUntil = t + span
        later(span, () => {
          if (f.channel === plan) f.channel = null
        })
      }
      if (k === 'hdhw') g.boundTo = f
      if (k === 'Edem') {
        const mage = alive(!u.enemy)
          .filter((a) => a.fight.mp > 0 && cellDistance(a.fight, f) <= 2.5)
          .sort((a, b) => b.fight.mp - a.fight.mp)[0]
        if (mage) {
          mage.fight.mp = Math.max(0, mage.fight.mp - 25)
          fx('manaBurn', mage.fight, 0.7, 152, -35)
        }
      }
      resolveRule(u, o, f.rule, plan)
    })
    return true
  }
  function retarget(u) {
    const f = u.fight,
      opponents = alive(!u.enemy),
      friends = alive(u.enemy)
    let target = Tactics.aims(u, opponents, friends)
    if (
      target &&
      !f.num &&
      !f.attempted &&
      !f.revealed &&
      Tactics.raids.has(u.key) &&
      !f.effects.has('taunted')
    ) {
      f.attempted = true
      const guard = Tactics.guard(target, opponents)
      if (guard) {
        guard.fight.blocks = (guard.fight.blocks || 0) + 1
        f.intercept = guard
        note(guard.fight.name + '拦住' + f.name + '，保护' + target.fight.name)
        show(guard.fight, '拦截', 'shield')
        fx('shield', guard.fight, 1, 145, -42)
        if (guard.key === 'esen' && guard.level >= 5) stop(f, 'root', '束缚', 1.2, guard.fight.icon, 'web')
        if (guard.key === 'hfoo' && guard.level === 10 && guard.fight.blocks === 1)
          for (const a of opponents) {
            a.fight.shield += 60
            health(a.fight)
          }
        target = guard
      }
    }
    if (f.intercept && !f.num && f.intercept.fight.hp > 0 && !f.effects.has('taunted')) target = f.intercept
    f.target = target
    f.lock = t + 1.2
  }
  function counter(u) {
    const f = u.fight
    if (f.level < 5 || !['hfoo', 'ogru'].includes(u.key) || f.counter > t || f.effects.has('disarm')) return
    const near = alive(!u.enemy).filter((o) => cellDistance(f, o.fight) <= 1.1)
    const target = near.find((o) => o.fight.castingSpell || o.fight.channel)
    if (!target) return
    f.counter = t + 6
    f.casts++
    showCast(u, f.icon, u.key === 'hfoo' ? '盾击' : '肩撞')
    if (u.key === 'ogru' && f.stars === 3) {
      f.shield += 120
      health(f)
    }
    for (const a of u.key === 'hfoo' && f.stars === 3 ? near : [target]) {
      fx('dust', a.fight, 0.5, 155, 0)
      stun(a.fight, false, f.stars >= 2 ? 0.7 : 0.3)
    }
  }
  function technique(u, v, n) {
    const f = u.fight,
      g = v.fight,
      k = u.key
    if (f.level < 2) return
    const allies = alive(u.enemy)
    if (k === 'ogru' && f.level >= 3 && n === 1) {
      stun(g, false, 0.6)
      if (f.stars >= 2) hurt(v, 75, 'normal', true, f)
    }
    if (k === 'unec' && f.level >= 3 && n % 3 === 0) sunder(g, 10)
    if (k === 'otbk' && f.level === 10 && f.effects.has('rage')) {
      const second = nearest(
        f,
        alive(!u.enemy).filter((o) => o !== v && inReach(f, o.fight, f.range))
      )
      if (second) hurt(second, f.atk * 0.55, 'normal', true, f)
    }
    if (k === 'nhea' && f.level >= 5 && !f.bound && Tactics.raids.has(v.key)) {
      f.bound = true
      stop(g, 'root', '束缚', 1.2, f.icon, 'web')
    }
    if (((k === 'hrif' && n % 6 === 0) || (k === 'nhea' && n % 4 === 0)) && f.level === 10) {
      showCast(u, f.icon, '齐射')
      for (const o of alive(!u.enemy)) {
        launch(k, f, o.fight, 0.28)
        later(0.28, () => hurt(o, f.atk * (k === 'hrif' ? 0.65 : 0.45), 'normal', true, f))
      }
    }
    if (k === 'ugho' && f.level >= 3 && n % 2 === 0) {
      for (const a of alive(!u.enemy))
        if (a === v || (f.stars === 3 && cellDistance(g, a.fight) <= 1.5))
          stop(a.fight, 'wound', '重伤', f.stars >= 2 ? 5 : 3, f.icon)
    }
    if (k === 'ugho' && f.level === 10 && g.hp <= 0)
      for (const a of allies) {
        a.fight.shield += 65
        health(a.fight)
      }
  }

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
  function skillCast(u, name) {
    const f = u.fight
    slow = Math.max(slow, t + 0.3)
    showCast(u, f.icon, name || f.skill)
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
      if (id === 'taunted') f.lock = 0
      if (modern && id === 'rage' && f.key === 'otbk' && f.level >= 5) {
        f.shield += 75
        health(f)
      }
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
    for (const [k, b] of f.effects) {
      if (b.end <= t) unmark(f, k)
      // 跟随战斗时钟，慢动作和暂停期间不会提前读满。
      else if (k === 'windup') f.castLabel?.style.setProperty('--cast-progress', (t - b.start) / b.duration)
    }
    if (f.cost) f.mp = Math.min(100, f.mp + dt * f.manaRegen)
    if (f.second <= t) {
      f.second++
      if (!modern && f.effects.has('Udea')) heal(u, 9)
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
      if (f.effects.has('unholy') && !f.effects.get('unholy').free) {
        f.hp = Math.max(1, f.hp - (modern ? 8 : 9))
        health(f)
      }
    }
    refreshBadges(f)
  }
  function enrage(v) {
    const f = v.fight
    if (!v.boss || f.raged || f.hp <= 0 || f.hp > f.max * 0.5) return
    f.raged = true
    const name = ['战吼', '月井护壁', '熔火暴走', '极地冰暴', '雷霆风暴'][chapter]
    showCast(v, [10, 22, 42, roster.ufro.icon, roster.Ofar.icon][chapter], name)
    slow = Math.max(slow, t + 0.55)
    Sfx.play(['bloodlust', 'divineshield', 'flamestrike', 'blizzardwave', 'lightningbolt'][chapter], 0.8)
    if (chapter >= 3) {
      mark(f, 'tempest', f.icon, name, Road.bossTips[chapter])
      fx(chapter === 3 ? 'blizzard' : 'bolt', f, 1.1, 220, -35)
      note(Road.bossTips[chapter])
    } else if (chapter === 2) {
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
    if (modern) f.shield = Math.min(f.shield, Math.round(f.max * 0.35))
    if (f.shield > 0 && !f.effects.has('shield')) mark(f, 'shield', 22, '护盾', '优先抵消伤害，耗尽后失效')
    if (f.shield <= 0) unmark(f, 'shield')
    f.el.querySelector('.bar i').style.width = Math.max(0, (f.hp / f.max) * 100) + '%'
    f.el.querySelector('.bar em').style.width = Math.min(100, (f.shield / f.max) * 100) + '%'
  }
  function heal(u, n, origin, source) {
    const f = u.fight
    if (f.hp <= 0 || (modern && (chapter === 0 || finished || f.hp >= f.max))) return
    if (modern) {
      if (!source || !source.multipliers?.has(f)) {
        if (!(f.healWindow > t)) {
          f.healWindow = t + 2
          f.healCount = 0
        }
        const scale = [1, 0.6, 0.35][Math.min(2, f.healCount++)]
        if (source) {
          source.multipliers ??= new Map()
          source.multipliers.set(f, scale)
        }
        n *= scale
      } else n *= source.multipliers.get(f)
      if (f.effects.has('wound')) {
        const loss = Math.min(f.max - f.hp, Math.round(n)) - Math.min(f.max - f.hp, Math.round(n * 0.6))
        if (loss) note(f.name + '重伤，治疗减少 ' + loss)
        n *= 0.6
      }
      n = Math.round(n)
    }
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
    if (modern) {
      release(f)
      f.channel = null
    }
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
    // 大波次下调敌方法术爆发，不影响普攻、分摊或关卡环境伤害。
    if (largeWave && !v.enemy && source && kind === 'magic' && !shared) raw *= 0.88
    let amount = harm(raw, kind === 'magic' ? g.res : kind === 'normal' ? g.armor : 0)
    if (!shared) {
      if (g.effects.has('rage'))
        amount = Math.round(amount * (modern && g.key === 'otbk' && g.stars === 3 ? 1.1 : 1.4))
      if (g.effects.has('defend') && source?.range > 1 && kind === 'normal')
        amount = Math.round(amount * (modern ? 0.7 : 0.6))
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
    if (modern && g.hp > 0) {
      if (actual > 0 && g.effects.get('control')?.art === 'sleep') cleanse(v, 'control')
      if (absorb && g.shield === 0 && v.key === 'uske' && g.level >= 3 && !g.broken) {
        g.broken = true
        const victims = alive(!v.enemy),
          first = nearest(g, victims)
        for (const a of victims)
          if (a === first || (g.stars === 3 && cellDistance(a.fight, g) <= 2))
            stop(a.fight, 'disarm', '缴械', 1.2, g.icon)
        const ally = alive(v.enemy)
          .filter((o) => o !== v)
          .sort((a, b) => a.fight.hp / a.fight.max - b.fight.hp / b.fight.max)[0]
        if (g.level >= 5 && ally) {
          ally.fight.shield += 90
          health(ally.fight)
        }
      }
      if (g.level === 10 && g.hp < g.max * 0.5 && !g.finalStand) {
        g.finalStand = true
        if (v.key === 'uske') g.shield += 150
        if (v.key === 'ogru')
          for (const a of alive(v.enemy))
            mark(a.fight, 'roar', g.icon, '战吼', '攻速 +25%', 4, { speed: 0.25 })
      }
    }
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
        if (modern) {
          f.shield += souls.tier === 2 ? 110 : 70
          health(f)
        } else heal(host, souls.power, f)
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
    if (modern && label !== '击飞' && !g.landing) duration = reduced(g, 'control', duration)
    if (!duration || g.stun > t + duration) return
    interrupt(g)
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
    if (modern) {
      const d = reduced(g, 'control', 1)
      if (!d) return
      skill = {
        ...skill,
        air: skill.air * d,
        stun: skill.stun * d,
        height: skill.height * d,
        push: g.boss ? 0 : skill.push,
      }
    }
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
    g.landing = true
    stun(g, false, skill.stun, '眩晕', skill.icon, skill.art)
    g.landing = false
    fx('dust', { x: g.x, y: g.y }, 0.56, 180, 0)
    Sfx.play('rockheavybashmetal', 0.33, 0.87, 175)
  }
  for (const u of all) {
    const st = stats(u),
      el = document.querySelector(`#army [data-unit="${u.id}"]`)
    u.fight = {
      ...st,
      boss: u.boss,
      ally: !u.enemy,
      ward: u.items.includes(28),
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
  if (modern) {
    for (const u of all)
      if (u.key === 'nhea' && u.level >= 3)
        for (const a of alive(!u.enemy))
          if (a.fight.effects.has('hide') && inReach(u.fight, a.fight, 3)) {
            unmark(a.fight, 'hide')
            a.fight.revealed = true
            note('侦察箭发现' + a.fight.name)
          }
    for (const u of all) retarget(u)
  } else for (const u of all) u.fight.target = nearest(u.fight, u.enemy ? team : foes)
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
    mark(
      f,
      'rage',
      f.icon,
      f.skill,
      '攻速 +50% · 受到伤害 +' + (modern && f.key === 'otbk' && f.stars === 3 ? 10 : 40) + '%',
      3,
      { speed: 0.5, attack: modern && f.key === 'otbk' && f.level >= 3 ? 0.1 : 0, art: 'rage' }
    )
    f.el.classList.add('enlarged')
  }
  function resolveRule(u, v, r, plan) {
    const f = u.fight,
      g = v.fight,
      side = alive(u.enemy),
      enemies = alive(!u.enemy)
    const weak =
      plan && v.enemy === u.enemy
        ? v
        : side.reduce((best, o) => (o.fight.hp / o.fight.max < best.fight.hp / best.fight.max ? o : best), u)
    const scale = (value) => spellValue(f, value)
    const n = scale(f.healBase ?? r.power)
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
        heal(weak, scale(f.healBase ?? healing.Hpal), f)
        return
      case 'Hamg': {
        const at = { x: g.x, y: g.y }
        for (const delay of [0, 0.52, 1.04])
          later(delay, () => {
            if (plan && f.channel !== plan) return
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
        const burned = Math.min(modern ? 15 : 20, Math.floor(g.mp))
        g.mp -= burned
        if (burned) hit(v, burned, 'magic', true)
        f.shield += modern ? burned : 35
        health(f)
        fx('feedback', g, 1, 150, -35)
        return
      }
      case 'hdhw':
        stun(g, false, 1.8, '魔法枷锁', 'Amls', 'shackle')
        fx('CLPB', g, 1.8, 26, -42, f)
        for (const i of [0, 0.6, 1.2])
          later(i, () => {
            if (!plan || f.channel === plan) hit(v, scale(68), 'magic', true)
          })
        return
      case 'oshm':
      case 'nsth':
        grantBlood(u)
        return
      case 'nnsw': {
        const a = plan ? g : side.slice().sort((a, b) => a.fight.armor - b.fight.armor)[0].fight
        mark(a, 'frostArmor', f.icon, f.skill, '护甲 +20 · 减速近战攻击者', 6, {
          art: 'frostArmor',
          armor: 20,
        })
        return
      }
      case 'nfel': {
        const amount = Math.min(modern ? 30 : 100, Math.floor(g.mp))
        g.mp -= amount
        fx('CLPB', g, 0.48, 33, -40, f)
        if (modern && amount) note(g.name + '被燃烧 ' + amount + ' 魔法')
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
        if (modern) {
          stop(g, 'root', '束缚', dur, f.icon, net ? null : 'web')
          if (net) stop(g, 'disarm', '缴械', 1.4, f.icon)
        } else stun(g, false, dur, f.skill, f.icon, net ? null : 'web')
        if (net) hit(v, 80, 'normal', true)
        else sunder(g, 10)
        return
      }
      case 'otbk':
        berserk(f)
        return
      case 'ospw':
        for (const o of modern
          ? side
              .slice()
              .sort((a, b) => cellDistance(a.fight, g) - cellDistance(b.fight, g))
              .slice(0, 3)
          : side) {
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
          .filter((o) => o.fight.hp < o.fight.max && (!modern || cellDistance(o.fight, g) <= 2))
          .sort((a, b) => a.fight.hp / a.fight.max - b.fight.hp / b.fight.max)
          .slice(0, 3)
        pool.forEach((o, i) =>
          later(0.32 * i, () => {
            fx('HWPB', o.fight, 0.52, 46, -35, i ? pool[i - 1].fight : f)
            heal(o, scale(modern ? f.healBase * 0.7 ** i : healing.Oshd * 0.8 ** i), f, plan)
          })
        )
        return
      }
      case 'ugho':
        mark(f, 'frenzy', f.icon, f.skill, '攻速 +25%', 2.6, { speed: 0.25 })
        if (modern) return
        break
      case 'uabo':
        mark(f, 'plague', f.icon, f.skill, '周围敌人受到感染', 3, { art: 'plague' })
        for (const o of near(f, 1.6)) {
          dot(o, 44, 3, f.skill)
          if (modern) stop(o.fight, 'wound', '重伤', 3, f.icon)
        }
        return
      case 'uban':
      case 'nmsc':
        mark(g, 'curse', f.icon, f.skill, '每 3 次攻击落空 1 次', 6, { harmful: true, art: 'curse' })
        return
      case 'Udre':
        if (enemies.length) {
          const enemy = modern ? g : strongest(enemies).fight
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
          mark(o.fight, 'taunted', f.icon, '嘲讽', '强制攻击山岭巨人', modern ? 1.8 : 2.5, {
            harmful: true,
            source: u,
          })
          o.fight.target = u
        }
        break
      case 'owyv':
      case 'edry':
        if (modern) {
          if (u.key === 'owyv' || f.stars === 3) stop(g, 'wound', '重伤', 3, f.icon)
          if (u.key === 'edry' && f.level >= 3 && !dispel(g) && f.level >= 5) {
            const ally = side.find(Tactics.canClean)
            if (ally) cleanse(ally)
          }
        }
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
        const amount = scale(f.healBase ?? healing.edoc)
        mark(weak.fight, 'renew', f.icon, f.skill, '每秒恢复 ' + amount + ' 生命', 4, { art: 'renew' })
        const renewal = weak.fight.effects.get('renew')
        for (const delay of [0.5, 1.5, 2.5, 3.5])
          later(delay, () => {
            if (weak.fight.effects.get('renew') === renewal) heal(weak, amount, f, plan)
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
      const restore = modern ? plan?.kind === '治疗' : weak.fight.hp < weak.fight.max * 0.7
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
          for (const o of alive(u.enemy)) if (cellDistance(o.fight, post) <= 1.5) heal(o, n, f, plan)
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
      for (let i = 0; i < (lightning ? 3 : modern && f.stars < 2 ? 1 : 2); i++) {
        const dest = lightning && !i ? v : nearest(prev, pool)
        if (!dest || (modern && (!lightning || i > 0) && cellDistance(dest.fight, prev) > 2)) break
        const origin = prev
        prev = dest.fight
        if (pool.includes(dest)) pool.splice(pool.indexOf(dest), 1)
        later(i * 0.24, () => {
          fx(lightning ? 'CLPB' : 'weaponesen', dest.fight, 0.29, lightning ? 42 : 142, -41, origin)
          later(0.22, () => {
            if (lightning) spell(dest.fight, 118)
            else if (
              modern &&
              f.stars === 3 &&
              !(f.counter > t) &&
              (dest.fight.castingSpell || dest.fight.channel)
            ) {
              interrupt(dest.fight)
              f.counter = t + 6
            } else fx('rifle', dest.fight, 0.34, 98, -40)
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
                if (modern) stop(o.fight, 'wound', '重伤', 3, f.icon)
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
          if (plan && f.channel !== plan) return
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
          if (f.hp > 0 && (!plan || f.channel === plan))
            alive(u.enemy).forEach((o) => {
              if (modern && cellDistance(o.fight, f) > 3) return
              fx('calm', o.fight, 0.85, 188, -44)
              heal(o, n, f, plan)
            })
        })
      return
    }
    switch (r.kind) {
      case 'guard':
      case 'oath':
        for (const a of r.kind === 'guard' ? [u] : side) {
          a.fight.shield += modern && u.key === 'uske' ? 95 + (f.stars >= 2 ? 85 : 0) : n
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
    if (f.leech && f.hp < f.max && (!modern || !(f.leechAt > t))) {
      heal(u, f.leech, f)
      f.leechAt = t + 1
    }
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
      if (weak && (!modern || (weak.fight.hp < weak.fight.max * 0.55 && !(weak.fight.mendAt > t)))) {
        heal(weak, f.mend, f)
        weak.fight.mendAt = t + 5
      }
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
    const heavy =
      modern && (f.cost || k === 'nfel' || (Training.lines[k] && f.level < 2))
        ? false
        : modern && k === 'hrif'
          ? n % (f.stars === 3 ? 2 : 3) === 0
          : modern && k === 'otbk'
            ? n % (f.stars >= 2 ? 2 : 3) === 0
            : modern && k === 'edry'
              ? n % (f.level === 10 ? 1 : f.stars >= 2 ? 2 : 3) === 0
              : modern && k === 'esen' && f.level === 10
                ? true
                : passive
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
    if (k === 'hfoo' && n === 1 && (!modern || f.level >= 2)) {
      mark(f, 'defend', 'Adef', '举盾防御', modern ? '远程普攻伤害 −30%' : '远程普攻伤害 −40%', 4)
      f.shield += modern ? 85 : 140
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
      if (
        f.hp <= 0 ||
        f.stun > t ||
        f.effects.has('stone') ||
        (modern && (finished || f.effects.has('disarm')))
      )
        return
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
              ? modern && f.stars === 1
                ? 1.5
                : 2
              : k === 'nwld' && (n === 1 || n % 5 === 0)
                ? 2
                : 1
        const before = g.hp,
          hadShield = g.shield > 0
        if (!aid)
          hit(
            v,
            (f.atk * mult * (modern && k === 'ugho' && f.level >= 5 && g.effects.has('wound') ? 1.25 : 1) +
              (modern && k === 'hrif' && heavy && hadShield && f.level >= 3 ? 70 : 0)) *
              (k === 'hkni' && g.armor >= 10 && g.armor <= 24 ? 1.15 : 1),
            k === 'hrif' && heavy
              ? 'true'
              : ['hsor', 'nfsp', 'hmpr', 'nhrw'].includes(k)
                ? 'magic'
                : 'normal',
            mult > 1
          )
        if (modern && connected && !aid) {
          technique(u, v, n)
          if (k === 'hrif' && f.level >= 5 && hadShield && !g.shield && g.hp > 0) {
            launch(k, f, g, 0.26)
            later(0.26, () => hit(v, f.atk * 0.65))
          }
        }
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
        if (k === 'nhea' && (!modern || f.level >= 2)) {
          const extra = nearest(
            f,
            victims.filter((o) => o !== v && inReach(f, o.fight, f.range))
          )
          if (extra) {
            launch(k, f, extra.fight, 0.28)
            later(0.28, () => {
              impact(k, extra.fight)
              hit(extra, f.atk * (modern && f.stars < 2 ? 0.45 : 0.65))
              if (modern && f.stars === 3) sunder(extra.fight, 10)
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
        if (f.effects.has('Udre')) heal(u, Math.round(f.atk * (modern ? 0.1 : 0.18)), f)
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
  // 落雷每跳寻找当前最近的目标。受击、位移和死亡都可能改变后续路径。
  function arc(u, remaining, seen, origin) {
    const f = u.fight
    if (finished || f.hp <= 0) return
    seen.add(u)
    if (origin) fx('CLPB', f, 0.3, 42, -41, origin)
    fx('bolt', f, 0.57, 132, -29)
    hurt(u, 100, 'magic', true)
    if (remaining <= 1) return
    later(0.22, () => {
      const next = nearest(f, alive(false).filter((o) => !seen.has(o)))
      if (next && cellDistance(next.fight, f) <= 1.6) arc(next, remaining - 1, seen, f)
    })
  }
  function forecast() {
    const frost = chapter === 3
    if (frost && forecastAt === 4 && sigil === 'ember') {
      note('霜火余烬抵消首次寒潮')
      const bearer = alive(false)[0]
      if (bearer) show(bearer.fight, '余烬御寒', 'shield')
      return
    }
    const enraged = foes.some((u) => u.boss && u.fight.raged && u.fight.hp > 0)
    const targets = alive(false)
      .sort((a, b) => frost ? b.fight.atk - a.fight.atk : b.fight.mp - a.fight.mp || b.fight.atk - a.fight.atk)
      .slice(0, frost ? (enraged ? 4 : 2) : 1)
    if (!targets.length) return
    const label = frost ? '寒潮' : '落雷'
    const image = frost ? roster.ufro.icon : roster.Ofar.icon
    note(label + '锁定' + targets.map(title).join('、'))
    for (const u of targets) {
      const f = u.fight
      mark(f, 'forecast', image, label + '锁定', chapters[chapter].desc, 1, { harmful: true })
      show(f, label + '锁定', 'heavy')
    }
    later(1, () => {
      if (finished) return
      Sfx.play(frost ? 'frostnova' : 'lightningbolt', 0.55)
      if (!frost) return arc(targets[0], sigil === 'rod' ? 1 : enraged ? 5 : 3, new Set())
      for (const u of targets) {
        const f = u.fight
        if (f.hp <= 0) continue
        if (f.shield > 0) {
          show(f, '抵挡寒潮', 'shield')
          fx('shield', f, 0.7, 126, -38)
          continue
        }
        fx('frost', f, 0.9, 142, -40)
        if (!Tactics.magicSafe(u))
          mark(f, 'coldFront', image, '寒潮', '攻速 −35%，可净化', 2.5, { speed: -0.35, harmful: true, art: 'slow' })
        hurt(u, 65, 'magic', true)
      }
    })
  }
  function tick(dt) {
    t += dt
    for (const u of all) if (u.fight.airborne) updateFlight(u.fight)
    for (let i = actions.length - 1; i >= 0; i--) if (actions[i].time <= t) actions.splice(i, 1)[0].f()
    if (t >= forecastAt && !finished) {
      forecast()
      forecastAt += 5
    }
    if (t >= pulse && !finished) {
      if (modern && chapter === 1 && pulse === 6) {
        for (const u of all) if (u.fight.hp < u.fight.max * 0.5) heal(u, Math.round(u.fight.max * 0.04))
      }
      if (!modern && chapter === 1) {
        for (const u of all) if (u.fight.hp < u.fight.max * 0.7) heal(u, Math.round(u.fight.max * 0.03))
      }
      const eruption = chapter === 2 && foes.some((u) => u.boss && u.fight.raged && u.fight.hp > 0)
      if (chapter === 2)
        alive(false).forEach((o) => {
          fx('explosion', o.fight, 0.62, 120, -26)
          Sfx.play('fireball', 0.36)
          hurt(o, eruption ? 58 : 38, 'true')
        })
      if (pulse === 3 && buff === '支援') {
        if (modern)
          for (const o of alive(false)
            .sort((a, b) => a.fight.hp / a.fight.max - b.fight.hp / b.fight.max)
            .slice(0, 2)) {
            o.fight.shield += 55
            health(o.fight)
            fx('shield', o.fight, 0.9, 132, -50)
          }
        else alive(false).forEach((o) => heal(o, 95))
      }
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
      if (modern) counter(u)
      if (f.animUntil > t) continue
      if (modern && cast(u)) continue
      f.el.classList.remove('attack')
      if (modern) {
        if (!f.target || f.target.fight.hp <= 0 || f.lock <= t) retarget(u)
      } else if (!f.target || f.target.fight.hp <= 0) f.target = nearest(f, alive(!u.enemy))
      if (!f.target) continue
      const g = f.target.fight
      const canStrike = inReach(f, g, attackRange(f, f.num))
      f.el.style.setProperty('--dir', g.x > f.x ? 1 : -1)
      if (!canStrike && t > 0.58 && !f.effects.has('root')) {
        const speed =
          modern && f.intercept && !f.num ? 25 : u.key === 'hkni' && !f.num ? 55 : u.key === 'nwld' ? 32 : 20
        let dest = g
        // 突袭从最近的外侧空隙绕行，不能直穿挡路者。
        if (
          modern &&
          !f.num &&
          Tactics.raids.has(u.key) &&
          !f.intercept &&
          !f.revealed &&
          !f.effects.has('taunted')
        ) {
          const wall = alive(!u.enemy).find(
            (o) =>
              o !== f.target &&
              Math.abs(o.fight.x - f.x) < 10 &&
              (o.fight.y - f.y) * (g.y - o.fight.y) > 0 &&
              Math.abs(o.fight.y - f.y) < 17
          )
          if (wall) {
            const x = f.x + (f.x < 50 ? -1 : 1) * 13
            if (
              x < 7 ||
              x > 93 ||
              alive(!u.enemy).some(
                (o) => Math.abs(o.fight.x - x) < 9 && Math.abs(o.fight.y - wall.fight.y) < 10
              )
            ) {
              f.target = wall
              f.intercept = wall
              dest = wall.fight
            } else dest = { x, y: f.y }
          }
        }
        const a = Math.min(1, (speed * f.move * dt) / dist(dest, f))
        f.x += (dest.x - f.x) * a
        f.y += (dest.y - f.y) * a
        f.el.classList.add('walk')
      } else {
        f.el.classList.remove('walk')
        if (t >= f.cd && canStrike && !f.effects.has('disarm')) strike(u, f.target)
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
        events,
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
        if (chapter === chapters.length - 1) openPanel('end')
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
TorchCache.restore.then(() => {
  document.querySelector('link[rel="icon"]').href = TorchCache.url('art/leader.webp')
  Adventure.boot()
  $('bootStatus')?.remove()
  const shelf = new URLSearchParams(location.search).get('book')
  if (['units', 'gear'].includes(shelf)) openPanel('book', shelf)
  else if (Object.hasOwn(roster, shelf)) {
    openPanel('book', 'units')
    openPanel('folio', shelf)
  }
})
