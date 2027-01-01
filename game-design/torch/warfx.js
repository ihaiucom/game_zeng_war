'use strict'
// 战斗音效与效果映射。只有无法运行实时渲染的设备会读取兼容版序列帧。
const WarFX = (() => {
  const images = new Map()
  const compatible = {
    dust: 'rock',
    coilHit: 'soul',
    coilBurst: 'soul',
    spin: 'stomp',
    rageL: 'bloodlust',
    clap: 'charge',
    command: 'aura',
    unholyAura: 'aura',
    sleep: 'poison',
    feedback: 'burst',
    thorns: 'guard',
    ward: 'renew',
    linkZap: 'shield',
    chill: 'frost',
    frostArmor: 'shield',
    shrapnel: 'flak',
    manaBurn: 'bolt',
    slowCast: 'frost',
    tranquility: 'calm',
    bladeShot: 'arrow',
    webShot: 'spear',
    netShot: 'spear',
    healingWave: 'bloom',
    weaponesen: 'arrow',
    brilliance: 'aura',
    vampire: 'aura',
    trueshot: 'aura',
    impale: 'rock',
    impaleMiss: 'rock',
    immolate: 'lava',
    knives: 'cleave',
    net: 'guard',
    web: 'guard',
    faerie: 'poison',
    shackle: 'bolt',
    slow: 'frost',
    taunt: 'stomp',
    curse: 'poison',
    unholy: 'poison',
  }
  function image(name) {
    name = compatible[name] || name
    if (!images.has(name)) {
      const img = new Image()
      img.src = TorchCache.url('art/fx/' + name + '.webp')
      img.decode().catch(() => {})
      images.set(name, img)
    }
    return images.get(name)
  }
  // 投射物、发射声、命中特效、命中声。火枪原始武器仅有命中火星，飞行段使用库中的机炮弹。
  const weapons = {
    hfoo: [null, null, 'rifle', 'metalmediumsliceflesh'],
    hkni: [null, null, 'rifle', 'metalmediumchopflesh'],
    nwld: [null, null, 'cleave', 'woodmediumbashflesh'],
    nogr: [null, null, 'rock', 'woodmediumbashflesh'],
    nggr: [null, null, 'rock', 'rockheavybashmetal'],
    hrif: ['bullet', 'riflemanattack1', 'rifle', null],
    nhea: ['arrow', 'arrowlaunch', 'rifle', 'arrowhit'],
    nhrw: ['spark', 'farseermissile', 'bolt', 'priestmissilehit'],
    hmpr: ['priest', 'priestmissilelaunch', 'burst', 'priestmissilehit'],
    hsor: ['sorceress', 'sorceressmissilelaunch', 'burst', 'priestmissilehit'],
    nfsp: ['fireball', 'fireballlaunch', 'explosion', 'fireball'],
    ohun: ['spear', 'huntermissilelaunch', 'rifle', 'huntermissilehit'],
  }
  const skills = {
    hfoo: [['guard'], ['defend']],
    hkni: [['charge'], ['stormbolt']],
    hrif: [['flak'], []],
    nhea: [[], []],
    nhrw: [['faerie'], ['faeriefire']],
    hmpr: [['bloom'], ['heal']],
    nfsp: [['bloom', 'renew', 'HWPB'], ['heal']],
    hsor: [['slowCast', 'slow'], ['slowcaster']],
    ohun: [['cleave'], ['berserkerrage']],
    nogr: [['stomp'], ['warstomp']],
    nggr: [['clap'], ['thunderclap']],
  }
  for (const [key, t] of Object.entries(roster)) {
    if (!t.rule) continue
    weapons[key] = weapons[t.weapon]
    skills[key] = [[t.rule.effect, 'aura'], [t.rule.sound]]
  }
  function warm(units) {
    if (!Torch3D.supported) for (const name of ['aura', 'shield', 'bloom']) image(name)
    Sfx.warm(['divineshield', 'heal', 'win', 'lose'])
    for (const { key } of units) {
      if (knockups[key]) Sfx.warm(['rockheavybashmetal'])
      const [shot, launch, hit, impact] = weapons[key]
      const [fx, sounds] = skills[key] || [[], []]
      if (!Torch3D.supported) for (const name of [shot, hit, ...fx]) if (name) image(name)
      Sfx.warm([launch, impact, key + '-death', ...sounds])
    }
  }
  function levelUp(parent) {
    const glow = document.createElement('i')
    glow.className = 'level-glow'
    glow.style.backgroundImage = `url("${image('level').src}")`
    parent.append(glow)
    const frames = Array.from({ length: 20 }, (_, i) => ({
      backgroundPosition: `${(i % 5) * 25}% ${(Math.floor(i / 5) * 100) / 3}%`,
      easing: 'steps(1,end)',
    }))
    glow.animate(frames, { duration: 520 }).finished.then(() => glow.remove())
  }
  // 格子坐标为脚底。法阵、头顶治疗和受击分别使用不同锚点。投射物从发射位置追踪移动目标。
  function layer(area, ratio) {
    BattleFX.reset()
    let backup
    return {
      add(...args) {
        if (Torch3D.degraded) return
        if (Torch3D.supported) {
          BattleFX.add(...args)
          return
        }
        if (!backup) {
          const canvas = document.createElement('canvas')
          canvas.width = 660
          canvas.height = Math.round(660 * ratio)
          area.prepend(canvas)
          backup = fallback(canvas.getContext('2d'))
        }
        backup.add(...args)
      },
      draw(t) {
        backup?.draw(t)
      },
    }
  }
  function fallback(ctx) {
    const list = []
    const x = (f) => (camera.project(f).x * ctx.canvas.width) / 100
    const y = (f) => (camera.project(f).y * ctx.canvas.height) / 100
    function add(t, name, target, duration, size, dy = -42, origin = null) {
      list.push({
        time: t,
        img: image(name),
        name,
        target,
        duration,
        size,
        dy,
        startX: origin && x(origin),
        startY: origin && y(origin) - 48 * camera.scale(origin.y),
      })
    }
    function draw(t) {
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
      for (let i = list.length - 1; i >= 0; i--) {
        const { time, img, name, target, duration, size, dy, startX, startY } = list[i]
        const a = (t - time) / duration
        if (a >= 1) {
          list.splice(i, 1)
          continue
        }
        if (!img.complete || !img.naturalWidth || a < 0) continue
        let tx = x(target),
          ty = y(target) + dy * camera.scale(target.y),
          angle = 0
        ctx.save()
        if (startX !== null) {
          const dx = tx - startX,
            dy = ty - startY
          if (name === 'HWPB' || name === 'CLPB') {
            ctx.translate(startX, startY)
            ctx.rotate(Math.atan2(dy, dx))
            ctx.globalCompositeOperation = 'lighter'
            ctx.globalAlpha = Math.min(0.88, (1 - a) * 1.6)
            ctx.drawImage(img, 0, -size / 2, Math.hypot(dx, dy), size)
            ctx.restore()
            continue
          }
          const arc = name === 'arrow' || name === 'spear' ? Math.min(48, Math.hypot(dx, dy) * 0.14) : 0
          tx = startX + dx * a
          ty = startY + dy * a - 4 * arc * a * (1 - a)
          angle = Math.atan2(dy - 4 * arc * (1 - 2 * a), dx)
          if (name === 'bullet') angle -= 0.4
        } else {
          ctx.globalAlpha = Math.min(1, (1 - a) * 5)
        }
        ctx.translate(tx, ty)
        ctx.rotate(angle)
        const frame = Math.min(19, Math.floor(a * 20)),
          side = img.naturalWidth / 5
        ctx.drawImage(
          img,
          (frame % 5) * side,
          Math.floor(frame / 5) * side,
          side,
          side,
          -size / 2,
          -size / 2,
          size,
          size
        )
        ctx.restore()
      }
    }
    return { add, draw }
  }
  function previewSound(key) {
    if (knockups[key]) Sfx.warm(['rockheavybashmetal'])
    const [, sounds] = skills[key] || [[], []]
    const [, launch, , impact] = weapons[key]
    Sfx.speak(key, 'cast', true)
    Sfx.play(sounds[0] || launch || impact, 0.42)
  }
  return { weapons, warm, layer, levelUp, image, previewSound }
})()
