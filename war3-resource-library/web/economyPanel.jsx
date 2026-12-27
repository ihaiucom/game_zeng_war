import { useRef, useState } from 'react'
import { Coins, Trees, Users, Pickaxe, Castle, X } from 'lucide-react'
import {
  bank,
  supply,
  gatherer,
  assignNearest,
  deliver,
  options,
  queueOrder,
  moveOrder,
  cancelOrder,
  mine,
  builder,
  idleWorker,
} from './economy.js'
import { isTree } from './runSkills.js'

export function Resources({ w }) {
  const sim = w.run
  const p = w.main()?.player < 12 ? w.main().player : 0
  const b = bank(sim, p),
    { used, reserved, limit } = supply(sim, p)

  return (
    <div className="ec-summary">
      <div className="ec-balances">
        {p !== 0 && <small>P{p + 1}</small>}
        <span title="黄金">
          <Coins size={16} />
          {Math.floor(b.gold)}
        </span>
        <span title="木材">
          <Trees size={16} />
          {Math.floor(b.wood)}
        </span>
        <span
          title={'人口已用 ' + used + ' · 训练预留 ' + reserved + ' · 上限 ' + limit}
          className={used + reserved >= limit ? 'full' : ''}
        >
          <Users size={16} />
          {used + reserved} / {limit}
        </span>
      </div>
    </div>
  )
}
export function BaseShortcuts({ w }) {
  const idle = w.run.units.filter(idleWorker)
  return (
    <div className="ec-quick">
      <button title="定位主基地 Home" onClick={w.home}>
        <Castle size={14} />
        主基地
      </button>
      <button title="轮选空闲工人 F8" onClick={w.idle}>
        <Pickaxe size={14} />
        空闲工人 <b>{idle.length}</b>
      </button>
    </div>
  )
}
const labels = { train: '训练', build: '建造', upgrade: '升级', research: '研究', revive: '复活' }
export function workLabel(o) {
  if (o.following) return '跟随 · ' + o.following.row.name
  if (o.path.length && !o.job && !o.target) return '移动中'
  if (o.site) return o.site.active ? '建造中' : '等待工人'
  const j = o.job
  if (j?.kind === 'mobilize') return '集结 · ' + j.target.row.name
  if (j?.kind === 'build')
    return '建造 · ' + j.target.row.name + (j.target.site?.crew > 1 ? ' · ' + j.target.site.crew + ' 人' : '')
  if (j?.kind === 'repair') return '修理中'
  if (j?.returning) return '运送' + (o.cargo?.type === 'gold' ? '黄金' : '木材')
  if (j) return j.type === 'gold' ? '采金中' : '伐木中'
  if (o.queue?.length) return labels[o.queue[0].type] + ' · ' + o.queue[0].name
  if (o.mode === 'work') return '工作中'
}
export function ProductionQueue({ w, o, Icon }) {
  const drag = useRef(null)
  const [over, setOver] = useState(null)
  const q = o.site || o.queue?.[0]
  if (!q || o.dead) return null
  const queue = o.site ? [q] : o.queue
  function clearDrag() {
    drag.current = null
    setOver(null)
  }
  function reorder(item, target) {
    if (o.site || o.queue !== queue) return
    moveOrder(w, o, queue.indexOf(item), queue.indexOf(target))
  }
  return (
    <div className="ec-production">
      <div className="rt-title">
        <b>
          {labels[q.type]} · {q.name}
        </b>
        <span>
          {q.blocked
            ? '出口被阻挡'
            : (q.crew > 1 ? q.crew + ' 人 · ' : '') +
              Math.ceil((q.seconds - q.elapsed) / (q.rate || 1)) +
              ' 秒'}
        </span>
      </div>
      <div className="ec-progress">
        <i style={{ width: (100 * q.elapsed) / q.seconds + '%' }} />
      </div>
      <div className="ec-queue" role="group" aria-label="生产队列">
        {queue.map((item, i) => (
          <button
            key={item.token ?? i}
            type="button"
            className={i === 0 ? 'ec-active' : over === item ? 'ec-drop' : ''}
            title={
              (i ? '等待 · ' : '进行中 · ') +
              labels[item.type] +
              item.name +
              '\n点击取消' +
              (i && queue.length > 2 ? '，拖动或按左右键调整顺序' : '')
            }
            aria-label={'取消' + item.name + ' ' + (i + 1)}
            draggable={i > 0 && queue.length > 2}
            onClick={() => {
              // Production can finish while the pointer is down.
              if (o.site === item) cancelOrder(w, o)
              else if (o.queue?.includes(item)) cancelOrder(w, o, o.queue.indexOf(item))
            }}
            onKeyDown={(e) => {
              if (!i || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
              e.preventDefault()
              e.stopPropagation()
              const index = queue.indexOf(item)
              reorder(item, queue[index + (e.key === 'ArrowLeft' ? -1 : 1)])
            }}
            onDragStart={(e) => {
              if (i === 0 || queue.length < 3) return e.preventDefault()
              drag.current = item
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', item.name)
            }}
            onDragOver={(e) => {
              if (!i || !drag.current || drag.current === item) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              setOver(item)
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              e.preventDefault()
              reorder(drag.current, item)
              clearDrag()
            }}
            onDragEnd={clearDrag}
          >
            <Icon row={item} w={w} />
            {!o.site && <b>{i + 1}</b>}
            <X size={11} />
          </button>
        ))}
        {o.site ? (
          <small>取消返还 75%</small>
        ) : (
          <>
            {Array.from({ length: 5 - queue.length }, (_, i) => (
              <span aria-hidden="true" key={i}>
                {queue.length + i + 1}
              </span>
            ))}
            <small>{queue.length}/5</small>
          </>
        )}
      </div>
      {o.site && !q.active && (
        <small>
          {w.run.units.some((a) => a.orders?.some((order) => order.target === o))
            ? '已排队，工人完成当前任务后开工。'
            : '选中工人并右键工地可继续施工。'}
        </small>
      )}
    </div>
  )
}

// Build and production menus share the same command grid as unit actions.
export function economicActions(w, o) {
  const sim = w.run
  if (o.dead || o.site || !o.row || mine(o) || isTree(o)) return []
  const actions = []
  const add = (name, icon, run, props = {}) => actions.push({ name, icon, run, ...props })
  const building = builder(o)
  const choosing = building && sim.buildMenu
  if (choosing) {
    add(
      '返回',
      'cancel',
      () => {
        sim.buildMenu = false
        w.command(null)
      },
      { hot: 'B', slot: 8, label: '收起建造 B', description: '返回单位指令' }
    )
  } else {
    if (gatherer(o)) {
      add('采集', 'gathergold', () => w.command('gather'), {
        hot: 'G',
        slot: 5,
        on: sim.aim?.command === 'gather',
        description: '选择金矿或树木，工人会持续采集并交付资源。',
      })
      if (o.id !== 'ugho')
        add('采金', 'goldmine', () => assignNearest(w, w.get(), 'gold'), {
          slot: 6,
          description: '让选中的工人前往附近的金矿。',
        })
      if (o.id !== 'uaco')
        add('伐木', 'bundleoflumber', () => assignNearest(w, w.get(), 'wood'), {
          slot: 7,
          description: '让选中的工人前往附近的树木。',
        })
      if (o.cargo)
        add(
          '交付',
          'returngoods',
          () => {
            for (const unit of w.get()) if (unit.cargo) deliver(unit)
            w.update()
          },
          { slot: 11, note: (o.cargo.type === 'gold' ? '黄金' : '木材') + ' × ' + o.cargo.amount }
        )
    }
    if (building)
      add(
        '建造',
        { orc: 'genericcreepbuilding', undead: 'scourgebuild', nightelf: 'nightelfbuild' }[o.row.race] ||
          'humanbuild',
        () => {
          sim.buildMenu = true
          w.command(null)
        },
        {
          hot: 'B',
          slot: 8,
          label: '建造建筑 B',
          description:
            '每座建筑分派一名工人。按住 Shift 连续放置，工人完成当前任务后再动工。右键已有工地可帮建。',
          accent: true,
        }
      )
    if (o.row.train?.length)
      add('集结点', 'rallypoint', () => w.command('rally'), {
        hot: 'R',
        label: '设置集结点',
        on: sim.aim?.command === 'rally',
        note: o.rally?.target?.row?.name || (o.rally ? '已指定' : '指定目标'),
        description: '选择地面、单位、金矿或树木，也可以直接右键设置。',
      })
  }
  if (choosing || o.row.building || o.row.train?.length)
    for (const q of options(w, o)) {
      if ((q.type === 'build') !== !!choosing) continue
      const cost = q.gold + ' 金 · ' + q.wood + ' 木'
      const note = cost + (q.food ? ' · ' + q.food + ' 人口' : '') + ' · ' + Math.ceil(q.seconds) + ' 秒'
      actions.push({
        name: q.type === 'revive' ? '复活' + q.name : q.name,
        row: q,
        label: labels[q.type] + q.name,
        key: q.type + (q.heroKey || q.id),
        note: q.hero
          ? '首位英雄免费'
          : q.type === 'revive'
            ? q.gold + ' 金 · ' + Math.ceil(q.seconds) + ' 秒'
            : q.type === 'build'
              ? cost
              : labels[q.type] + ' · ' + q.seconds + ' 秒',
        info: note,
        description: q.description,
        reason: q.reason,
        on: sim.aim?.id === q.id,
        run: () => {
          if (q.reason) {
            w.notify(q.reason)
            return
          }
          if (q.type === 'build') w.build(o, q.id)
          else {
            queueOrder(w, o, q.type, q.id, q.heroKey)
            w.update()
          }
        },
      })
    }
  return actions
}
