import { categories, placement, worldPos, cellPos, readObjects } from '../shared/placements.js'
import { clamp, writeTerrain } from '../shared/terrain.js'
import { prepareRun, order, halt } from './mapRuntime.js'
import { armSkill, requestCast, active, commandSkills } from './runSkills.js'
import { combatant } from './runUnits.js'
import { heroesOf, revivalAt } from './heroes.js'
import { targetItem } from './shop.js'
import { openBase, bank, placeBuilding, gatherer, town, idleWorker } from './economy.js'
import { unlockSound } from './sound.js'
import { militiaSkill } from './militia.js'

const snap = (n, size) => Math.round(n / size) * size
export function mapTools(doc, db, cat, p) {
  const m = doc.terrain
  const lookup = {
    sloc: {
      id: 'sloc',
      name: '出生点',
      type: '玩家',
      icon: 'replaceabletextures/worldeditui/editor-startlocation.dds',
    },
  }
  const tables = Object.fromEntries(
    Object.keys(categories).map((k) => [k, new Map(db[k].map((r) => [r.id, r]))])
  )
  readObjects(p, doc, db)
  let next = Math.max(0, ...doc.objects.map((o) => o.number)) + 1
  const w = {
    db,
    doc,
    movement: cat.movement,
    opening: openBase(doc) ? 'human' : 'placed',
    water: cat.sets[m.tileset].water,
    selected: new Set(),
    hits: [],
    tab: 'terrain',
    player: 0,
    sound: true,
    snap: 1,
    variation: 0,
    angle: 270,
    random: false,
    rotation: false,
    current: () => w.run?.actors || doc.objects,
    row: (o) => tables[o?.group]?.get(o?.id) || lookup[o?.id],
    get: () => w.current().filter((o) => w.selected.has(o.key) && !o.hidden),
    main: () => {
      const group = w.get()
      return group.find((a) => w.run && a.key === w.run.primary) || group.at(-1)
    },
    command(command) {
      if (!w.run) return
      w.run.aim = command ? { command, a: w.main() } : null
      w.update()
    },
    toggleCamera() {
      if (!w.run) return
      const o = w.main()
      if (!w.run.locked && (!o || o.dead)) return w.notify('请先选择要跟随的单位')
      w.run.locked = !w.run.locked
      if (w.run.locked) w.view.center(...cellPos(m, o))
      w.update()
    },
    freeCamera() {
      if (!w.run?.locked) return
      w.run.locked = false
      w.update()
    },
    mapOrder(x, y, append) {
      w.run.aim = null
      order(w, worldPos(m, x, y), null, 'smart', append)
    },
    speak() {},
    setTab(tab) {
      if (w.run) return
      w.tab = tab
      w.pick = null
      w.ghost = null
      w.rotation = false
      w.selected.clear()
      w.view?.cursor(null, {})
      w.update()
    },
    pickType(row) {
      w.pick = row
      w.angle = row.rotation >= 0 ? row.rotation : 270
      w.variation = 0
      w.selected.clear()
      w.ghost = null
      w.update()
    },
    select(o, extend = false) {
      if (w.run) {
        w.run.primary = o?.key
        w.run.buildMenu = false
        w.run.detail = null
        w.run.aim = null
      }
      if (!extend) w.selected.clear()
      if (o) {
        if (extend && w.selected.has(o.key)) w.selected.delete(o.key)
        else w.selected.add(o.key)
        if (o.group === 'units') w.speak(o, 'what')
      }
      if (!w.run) {
        w.tab = 'select'
        w.pick = null
        w.ghost = null
      }
      w.update()
    },
    focus(o) {
      w.select(o)
      w.view.center(...cellPos(m, o))
    },
    itemPortrait(o) {
      const aim = w.run?.aim
      if (!aim?.item || aim.id) return false
      targetItem(w, aim, null, o)
      w.update()
      return true
    },
    heroOrder(hero, append = false) {
      if (!w.run) return
      if (w.run.aim?.item) return w.command(null)
      if (hero.dead || hero.hidden || hero.inside) return w.notify('此英雄当前无法跟随')
      if (
        !w
          .get()
          .some((a) => a !== hero && a.player === hero.player && !a.dead && (a.speed || a.row?.train?.length))
      )
        return w.notify('请先选择己方单位或生产建筑')
      w.run.aim = null
      w.run.buildMenu = false
      order(w, hero, hero, 'portrait', append)
    },
    hero(hero, center = false) {
      if (!hero) return
      if (w.itemPortrait(hero)) return
      if (w.run.aim?.command === 'rally') return w.heroOrder(hero)
      const target = hero.dead ? revivalAt(w.run, hero).altar : hero
      if (!target) return w.notify(hero.row.name + ' 已阵亡，请先建造祭坛')
      if (w.main() !== target || w.selected.size !== 1 || w.run.aim) w.select(target)
      if (center) w.view.center(...cellPos(m, target))
    },
    home() {
      const hall = w.run.units.find((a) => !a.dead && a.player === 0 && town(a))
      if (hall) w.focus(hall)
    },
    idle() {
      const workers = w.run.units.filter(idleWorker)
      if (!workers.length) return w.notify('没有空闲工人')
      w.focus(workers[(workers.indexOf(w.main()) + 1) % workers.length])
    },
    build(a, id) {
      w.run.aim = { command: 'build', a, id }
      w.update()
    },
    togglePause() {
      if (!w.run) return
      if (w.run.paused && w.sound) unlockSound()
      w.run.paused = !w.run.paused
      w.update()
    },
    toggleRun() {
      unlockSound()
      w.ghost = null
      w.pick = null
      w.rotation = false
      w.view.cursor(null, {})
      if (w.run) {
        w.saveRun?.('auto')
        w.run.aim = null
        w.run.hover = null
        w.run.selection = new Set(w.selected)
        w.last = w.run
        w.run = null
        w.tab = 'select'
      } else {
        w.run = prepareRun(w, w.last)
        if (w.last && !w.selected.size && w.last.selection) w.selected = new Set(w.last.selection)
        if (!w.last && bank(w.run).start) {
          w.home()
          const o = w.main()
          if (o) {
            const [x, y] = cellPos(m, o)
            w.view.battle?.(x + 1.1, y + 1.9)
          }
        } else if (!w.get().some((o) => !o.dead)) {
          const first = w.run.actors.find((o) => o.group === 'units' && !o.dead && o.player === 0)
          if (first) w.focus(first)
        }
      }
      w.selected = new Set(
        w
          .get()
          .filter((o) => !o.dead)
          .map((o) => o.key)
      )
      w.update()
    },
    restart() {
      w.run = prepareRun(w, null)
      w.selected = new Set(w.get().map((o) => o.key))
      w.last = null
      w.marker = null
      if (bank(w.run).start) w.home()
      w.update()
    },
    hit(e) {
      const box = e.currentTarget.getBoundingClientRect(),
        px = e.clientX - box.left,
        py = e.clientY - box.top
      let nearest = Infinity,
        result
      for (const hit of w.hits) {
        const { x, y, top, r, key, handle } = hit
        if (handle && Math.hypot(handle[0] - px, handle[1] - py) < 10) return { key, rotate: true }
        const score = Math.hypot(
          (px - x) / r,
          (py - (y + top) * 0.5) / Math.max(10, (y - top) * 0.5 + r * 0.6)
        )
        const priority = score + (hit.start ? 2 : 0)
        if (score <= 1.15 && priority < nearest) {
          nearest = priority
          result = hit
        }
      }
      return result
    },
    record(before) {
      const after = doc.objects
      if (after === before) return
      doc.objectsEdited = true
      w.commit({ before, after })
    },
    bound(o) {
      return {
        ...o,
        x: clamp(o.x, m.center[0], m.center[0] + m.width * 128),
        y: clamp(o.y, m.center[1], m.center[1] + m.height * 128),
      }
    },
    modify(diff) {
      if (w.run || !w.selected.size) return
      const before = doc.objects
      doc.objects = before.map((o) =>
        w.selected.has(o.key)
          ? w.bound({ ...o, ...(typeof diff === 'function' ? diff(o) : diff), edited: true })
          : o
      )
      w.record(before)
    },
    remove() {
      if (w.run || !w.selected.size) return
      const before = doc.objects
      doc.objects = before.filter((o) => !w.selected.has(o.key) || o.id === 'sloc')
      if (before.length === doc.objects.length) return w.notify('保留出生点，可拖动调整位置')
      w.selected.clear()
      w.record(before)
    },
    copy() {
      w.clipboard = w.get().filter((o) => o.id !== 'sloc')
    },
    paste(atCursor) {
      if (!w.clipboard?.length || w.run) return
      const before = doc.objects,
        src = w.clipboard[0],
        dx = atCursor && w.pos ? w.pos.x - src.x : 96,
        dy = atCursor && w.pos ? w.pos.y - src.y : -96
      const added = w.clipboard.map((o) => {
        const number = next++
        return w.bound({
          ...structuredClone(o),
          x: o.x + dx,
          y: o.y + dy,
          key: 'added' + number,
          number,
          edited: true,
          index: undefined,
        })
      })
      doc.objects = before.concat(added)
      w.selected = new Set(added.map((o) => o.key))
      w.tab = 'select'
      w.pick = null
      w.ghost = null
      w.record(before)
    },
    rotate(deg) {
      if (w.pick) {
        w.angle = (w.angle + deg + 360) % 360
        if (w.ghost) w.ghost.angle = w.angle
        w.update()
      } else w.modify((o) => ({ angle: (o.angle + deg + 360) % 360 }))
    },
    cursor(pos) {
      w.pos = pos && worldPos(m, pos.x, pos.y)
      if (!w.pick || !pos || w.run) {
        w.ghost = null
        return
      }
      const where = { x: snap(w.pos.x, w.snap), y: snap(w.pos.y, w.snap) }
      const row = w.pick
      w.ghost = placement(w.tab, row.id, 'ghost', 0, w.bound(where), {
        angle: w.angle,
        player: w.tab === 'units' ? w.player : 15,
        variation: w.variation,
        gold: ['ngol', 'ugol'].includes(row.id) ? 12500 : 0,
      })
    },
    stamp(d) {
      const o = w.ghost
      if (!o || (d.previous && Math.hypot(o.x - d.previous.x, o.y - d.previous.y) < d.spacing)) return
      const number = next++
      doc.objects = doc.objects.concat({ ...o, key: 'added' + number, number, edited: true })
      d.previous = o
      d.moved = true
      if (w.random && w.pick.variants) {
        w.variation = Math.floor(Math.random() * w.pick.variants.length)
        w.angle = Math.floor(Math.random() * 360)
      }
      w.ghost = null
    },
    down(e, pos) {
      unlockSound()
      w.cursor(pos)
      const box = e.currentTarget.getBoundingClientRect(),
        px = e.clientX - box.left,
        py = e.clientY - box.top
      const hit = w.hit(e),
        item = hit && w.current().find((o) => o.key === hit.key)
      if (w.run?.aim) {
        const { a, s, command } = w.run.aim
        if (e.button === 2) w.run.aim = null
        else if (w.run.aim.item) targetItem(w, w.run.aim, w.pos, item)
        else if (command === 'build') {
          if (w.pos && placeBuilding(w, a, w.run.aim.id, w.pos, e.shiftKey) && !e.shiftKey) {
            w.run.aim = null
            w.run.buildMenu = false
          }
        } else if (s) requestCast(w, a, s, w.pos, item)
        else if (w.pos || item) {
          order(w, w.pos || item, command === 'patrol' ? null : item, command, e.shiftKey)
          w.run.aim = null
        }
        w.update()
        return
      }
      if (w.run && e.button === 2) {
        if (w.pos || item) order(w, w.pos || item, item, 'smart', e.shiftKey)
        return
      }
      if (w.pick && w.ghost && !e.ctrlKey) {
        const d = {
          mode: 'place',
          before: doc.objects,
          spacing: w.pick.building ? 320 : w.tab === 'items' ? 64 : 112,
        }
        w.stamp(d)
        return d
      }
      if (item) {
        if (!w.selected.has(item.key) || e.shiftKey || e.ctrlKey || (w.run && w.selected.size > 1))
          w.select(item, e.shiftKey)
        else if (w.run) w.speak(item, 'what')
        if (!w.run && w.pos && w.selected.has(item.key))
          return {
            mode: hit.rotate || w.rotation ? 'turn' : 'object',
            before: doc.objects,
            start: w.pos,
            item,
            px,
            py,
          }
      } else {
        if (!e.shiftKey) w.select(null)
        return { mode: 'box', px, py }
      }
    },
    move(d, e, pos) {
      w.cursor(pos)
      if (w.run) {
        const hit = w.hit(e)
        w.run.hover = hit ? w.current().find((o) => o.key === hit.key) : null
      }
      if (!d) return
      if (d.mode === 'place') w.stamp(d)
      else if (d.mode === 'box') {
        const r = e.currentTarget.getBoundingClientRect()
        w.box = { x: d.px, y: d.py, dx: e.clientX - r.left - d.px, dy: e.clientY - r.top - d.py }
      } else if (w.pos) {
        const dx = w.pos.x - d.start.x,
          dy = w.pos.y - d.start.y
        if (Math.hypot(dx, dy) < 3 && !d.moved) return
        d.moved = true
        const angle = (Math.atan2(w.pos.y - d.item.y, w.pos.x - d.item.x) * 180) / Math.PI
        doc.objects = d.before.map((o) =>
          !w.selected.has(o.key)
            ? o
            : w.bound({
                ...o,
                edited: true,
                ...(d.mode === 'turn'
                  ? { angle: (snap(angle, e.shiftKey ? 15 : 1) + 360) % 360 }
                  : { x: snap(o.x + dx, w.snap), y: snap(o.y + dy, w.snap) }),
              })
        )
        w.update()
      }
    },
    finish(d) {
      if (d.mode === 'box' && w.box) {
        const { x, y, dx, dy } = w.box
        for (const h of w.hits)
          if ((h.x - x) * (h.x - x - dx) <= 0 && (h.y - y) * (h.y - y - dy) <= 0) w.selected.add(h.key)
        if (w.run) {
          const group = w.get().filter((a) => combatant(a) && !a.dead)
          const selected = group.some((a) => a.player === 0) ? group.filter((a) => a.player === 0) : group
          const units = selected.filter((a) => a.speed)
          if (selected.length) w.selected = new Set((units.length ? units : selected).map((a) => a.key))
          w.run.primary = w.get().find((a) => a.row?.type === '英雄')?.key
        }
        w.box = null
        w.update()
      }
      if (d.moved) w.record(d.before)
    },
    hotkey(key, ctrl) {
      if (key === 'f6') {
        w.toggleRun()
        return true
      }
      if (w.run) {
        const sim = w.run,
          actor = w.main()
        if (/^[0-9]$/.test(key)) {
          sim.groups ??= {}
          if (ctrl) sim.groups[key] = [...w.selected]
          else if (sim.groups[key]) {
            w.selected = new Set(
              sim.actors.filter((a) => !a.dead && sim.groups[key].includes(a.key)).map((a) => a.key)
            )
            sim.primary = null
            sim.aim = null
            sim.buildMenu = false
            sim.detail = null
          }
          w.update()
        } else if (ctrl) return false
        else if (key === 'y') w.toggleCamera()
        else if (key === 'f8') w.idle()
        else if (key === 'home') w.home()
        else if (key === 'c' && actor?.skills?.some(militiaSkill))
          armSkill(w, actor, actor.skills.find(militiaSkill))
        else if (key === 'b' && actor?.row?.build?.length) {
          sim.buildMenu = !sim.buildMenu
          sim.aim = null
          w.update()
        } else if (key === 'g' && gatherer(actor)) w.command('gather')
        else if (key === 'r' && actor?.row?.train?.length) w.command('rally')
        else if (/^f[123]$/.test(key)) {
          w.hero(heroesOf(sim)[Number(key[1]) - 1], true)
        } else if (key === ' ') w.togglePause()
        else if (key === 's' || key === 'h') halt(w, key === 'h')
        else if (actor && ['a', 'm', 'p'].includes(key))
          w.command({ a: 'attack', m: 'move', p: 'patrol' }[key])
        else if (actor && 'qwer'.includes(key)) {
          const slot = commandSkills(actor)['qwer'.indexOf(key)]
          if (slot && (slot.learn || active(slot))) armSkill(w, actor, slot)
        } else return false
      } else if (key === 'escape' || (key === 'v' && !ctrl)) w.setTab('select')
      else if (!ctrl && ['t', 'u', 'i', 'd', 'o'].includes(key))
        w.setTab({ t: 'terrain', u: 'units', i: 'items', d: 'destructibles', o: 'doodads' }[key])
      else if (key === 'delete' || key === 'backspace') w.remove()
      else if (ctrl && key === 'd') {
        w.copy()
        w.paste(false)
      } else if (ctrl && key === 'c') w.copy()
      else if (ctrl && key === 'v') w.paste(true)
      else if (ctrl && key === 'a') {
        w.tab = 'select'
        w.pick = null
        w.ghost = null
        w.selected = new Set(doc.objects.filter((o) => o.id !== 'sloc').map((o) => o.key))
        w.update()
      } else if (!ctrl && (key === 'q' || key === 'e')) w.rotate(key === 'q' ? 15 : -15)
      else return false
      return true
    },
    async test() {
      if (w.launching) return
      w.launching = true
      w.update()
      try {
        const encoded = (a) => {
          let s = ''
          for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192))
          return btoa(s)
        }
        const response = await fetch('/test-map', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-war-atlas': '1' },
          body: JSON.stringify({
            terrain: encoded(writeTerrain(m)),
            pathing: encoded(m.pathing),
            objects: doc.objects,
          }),
        })
        const message = await response.text()
        w.notify(response.ok ? '已启动 War3 窗口测试，返回网页可继续编辑' : message)
      } catch {
        w.notify('测试地图启动失败，请检查本地服务')
      } finally {
        w.launching = false
        w.update()
      }
    },
  }
  return w
}
