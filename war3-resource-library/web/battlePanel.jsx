import { useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  List,
  Crosshair,
  ScanEye,
  Swords,
  Shield,
  Footprints,
  Eye,
  Users,
  Flag,
  MousePointer2,
} from 'lucide-react'
import { categories, cellPos } from '../shared/placements.js'
import { halt } from './mapRuntime.js'
import { nextLevel } from './runUnits.js'
import { mine, builder, gatherer } from './economy.js'
import { commandPages } from './commandGrid.js'
import { recoveryInfo, recoveryKind } from './recovery.js'
import { isShop } from './shop.js'
import { Inventory, ShopCustomer, shopActions } from './shopPanel.jsx'
import { ProductionQueue, economicActions, workLabel } from './economyPanel.jsx'
import { colors } from './mapScene.js'
import {
  active,
  armSkill,
  blockedReason,
  canAuto,
  commandSkills,
  costOf,
  castRange,
  kindLabel,
  kindOf,
  learnSkill,
  toggles,
  isTree,
} from './runSkills.js'
import './battlePanel.css'
import { dropLabel } from './loot.js'
import { militiaCommand, militiaSkill } from './militia.js'

function status(o) {
  if (o.dead) return '已死亡'
  if (o.mods.stun) return '无法行动'
  if (o.guard?.returning) return '脱战返回中'
  if (o.cast)
    return (
      ({ approach: '接近目标', windup: '施放', channel: '持续施法', recover: '收招' }[o.cast.phase] ||
        '施法') +
      ' · ' +
      o.cast.s.skill.name
    )
  return (
    workLabel(o) ||
    (o.hold
      ? '原地防守'
      : o.patrol
        ? '巡逻中'
        : { spell: '施法中', walk: '移动中', attack: '攻击中', stand: '待命' }[o.mode])
  )
}
function Meter({ value, total, mana = false }) {
  return (
    <div className={'mt-meter' + (mana ? ' mana' : '')}>
      <i style={{ width: Math.min(100, (100 * value) / total) + '%' }} />
      <span>
        {Math.round(value)} / {total}
      </span>
    </div>
  )
}
function UnitCard({ w, o, Icon, player }) {
  const hero = o.row?.type === '英雄',
    unit = o.group === 'units'
  const center = () => {
    w.freeCamera()
    w.view.center(...cellPos(w.doc.terrain, o))
  }
  const owner = unit ? player(o.player) : categories[o.group]
  return (
    <section className="hud-unit">
      <div className="hud-title">
        <button title="查看场上对象" aria-label="查看场上对象" onClick={() => w.select(null)}>
          <List size={16} />
        </button>
        <b>{o.row?.name || o.id}</b>
        {hero && <span className="hud-level">{o.level} 级</span>}
        <button
          className={w.run.locked ? 'te-on' : ''}
          title="镜头跟随选中单位 Y"
          aria-pressed={!!w.run.locked}
          onClick={w.toggleCamera}
        >
          <ScanEye size={15} />
          跟随 <kbd>Y</kbd>
        </button>
      </div>
      <div className="hud-identity">
        <button
          className="hud-portrait"
          aria-label="定位"
          title={'定位 · ' + o.id + '　' + Math.round(o.x) + ', ' + Math.round(o.y)}
          onClick={() => {
            if (!w.itemPortrait(o)) center()
          }}
        >
          <Icon w={w} row={o.row} />
        </button>
        <div className="hud-vitals">
          <div className="hud-owner">
            <i style={{ background: colors[o.player] }} />
            {owner}
            <span>{o.id}</span>
          </div>
          <Meter value={o.hp} total={o.max} />
          {o.maximumMana > 0 && <Meter mana value={o.mana} total={o.maximumMana} />}
          <div className="hud-state">{status(o)}</div>
        </div>
      </div>
      {hero && (
        <small>
          {w.run.banks[o.player]?.start &&
            !o.temporary &&
            (o.level < 10 ? '经验 ' + (o.xp || 0) + ' / ' + nextLevel(o) + '　' : '已满级　')}
          技能点 {o.points}
        </small>
      )}
      {o.effects.length > 0 && (
        <div className="hud-buffs">
          {o.effects.map((e) => (
            <span key={e.id} className={e.recovery === 'mana' ? 'hud-mana-buff' : ''}>
              {e.name}
              {!e.aura && Number.isFinite(e.until)
                ? ' ' + Math.max(0, Math.ceil(e.until - w.run.time)) + 's'
                : ''}
            </span>
          ))}
        </div>
      )}
    </section>
  )
}
function Stats({ w, o }) {
  const atk = o.row?.attacks?.find((a) => a.enabled !== false)
  const bonus = (o.stats.bonus || 0) + (o.mods.bonus || 0)
  const damage = (n) => Math.round((n + bonus) * (1 + (o.mods.power || 0)) * (o.power ?? 1))
  const items = [
    [Swords, '攻击', atk ? damage(atk.min) + ' – ' + damage(atk.max) : '—'],
    [Shield, '护甲', Math.round((o.stats.def || 0) + (o.mods.armor || 0))],
    [Crosshair, '射程', atk?.range || '—'],
    o.row?.building
      ? [Users, '提供人口', o.stats.fmade || '—']
      : [
          Footprints,
          '移速',
          Math.round(o.speed * Math.max(0.1, 1 + (o.mods.move || 0) - (o.mods.slow || 0))),
        ],
    [Eye, '视野', (w.display.night ? o.stats.nsight : o.stats.sight) || '—'],
  ]
  return (
    <div className="hud-stats">
      {items
        .filter((_, i) => (o.row?.building && !atk ? i !== 0 && i !== 2 : i !== 4))
        .map(([Glyph, name, value]) => (
          <div key={name}>
            <Glyph size={15} />
            <span>{name}</span>
            <b>{value}</b>
          </div>
        ))}
    </div>
  )
}
function UnitDetails({ w, o, Icon }) {
  if (isShop(o)) return <ShopCustomer w={w} shop={o} Icon={Icon} />
  const group = w.get()
  const hero = o.row?.type === '英雄'
  const production = !o.dead && (o.site || o.queue?.length > 0)
  const resource = mine(o) || isTree(o)
  const squad = group.length > 1
  function choose(a) {
    if (w.itemPortrait(a)) return
    w.run.primary = a.key
    w.run.buildMenu = false
    w.run.detail = null
    w.command(null)
  }
  return (
    <section className="hud-info">
      <div className="hud-section-title">
        {squad
          ? '已选 ' + group.length + ' 个对象'
          : resource
            ? '资源'
            : production
              ? '生产进度'
              : o.row?.building
                ? '建筑信息'
                : '单位信息'}
        {production && !squad && !o.site && <small>点击取消{o.queue.length > 2 && ' · 拖动排序'}</small>}
      </div>
      <div className="hud-info-body">
        {squad && (
          <div className="rt-squad">
            {group.map((a) => (
              <button
                key={a.key}
                title={a.row?.name}
                aria-label={'切换至' + (a.row?.name || a.id)}
                className={a === o ? 'te-on' : ''}
                onClick={() => choose(a)}
              >
                <Icon w={w} row={a.row} />
                <i style={{ width: (100 * a.hp) / a.max + '%' }} />
              </button>
            ))}
          </div>
        )}
        {production ? (
          <ProductionQueue o={o} w={w} Icon={Icon} />
        ) : resource ? (
          <b>
            剩余{mine(o) ? '黄金' : '木材'}　{Math.ceil(mine(o) ? o.gold : o.hp)}
          </b>
        ) : !squad && o.group === 'units' ? (
          <Stats o={o} w={w} />
        ) : null}
        {!squad &&
          !o.dead &&
          o.drops?.map((group, i) => {
            const label = group
              .map(({ id, chance }) => (w.db.item.get(id)?.name || dropLabel(id)) + ' ' + chance + '%')
              .join(' / ')
            return (
              <div className="ec-rally" title={label} key={i}>
                <span>
                  掉落{o.drops.length > 1 ? '组 ' + (i + 1) : ''}　{label}
                </span>
              </div>
            )
          })}
        {(hero || o.inventory.length > 0) && <Inventory w={w} hero={o} Icon={Icon} />}
        {!!o.row?.train?.length && !o.site && (
          <div className="ec-rally">
            <Flag size={14} />
            {o.rally ? (
              <>
                <span>
                  {o.rally.target?.row?.name || '集结点'}　{Math.round(o.rally.x)}, {Math.round(o.rally.y)}
                </span>
                <button
                  onClick={() => {
                    o.rally = null
                    w.command(null)
                  }}
                >
                  清除集结点
                </button>
              </>
            ) : (
              <span>右键设置集结点</span>
            )}
          </div>
        )}
        {!!o.orders?.length && (
          <div className="ec-rally">
            <span>
              后续指令 {o.orders.length} · {o.orders[0].target?.row?.name || '移动'}
            </span>
            <button
              onClick={() => {
                for (const a of group) a.orders = []
                w.update()
              }}
            >
              清除后续指令
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
const unitOrders = [
  ['move', '移动', 'M', '指定移动位置。按住 Shift 右键追加路径点。'],
  ['stop', '停止', 'S', '停止当前动作并清除后续指令。'],
  ['attack', '攻击', 'A', '选择敌人攻击，或指定地点攻击前进。'],
  ['patrol', '巡逻', 'P', '在当前位置与目标位置间往返巡逻。'],
  ['holdposition', '坚守', 'H', '守在原地，攻击射程内的敌人。'],
]
function skillAction(w, o, s, i) {
  const sim = w.run,
    l = s.level,
    rem = Math.max(0, s.ready - sim.time)
  const next = s.skill.levels[s.rank],
    usable = active(s)
  const learn = s.learn && next && o.points > 0 && o.level >= next.required && !o.dead
  const auto = !!(sim.autoSkills && s.auto && canAuto(s) && s.rank)
  const reason =
    s.rank && usable
      ? blockedReason(sim, o, s)
      : !s.rank && !learn
        ? '需要英雄 ' + (next?.required || 1) + ' 级和 1 个技能点'
        : ''
  const hint = canAuto(s) && sim.autoSkills ? '右键切换自动施法 · ' + (s.auto ? '已开启' : '已关闭') : ''
  const recovery = recoveryInfo(s)
  return {
    key: s.id,
    name: s.skill.name,
    row: s.skill,
    hot: (s.learn || usable) && i < 4 ? 'QWER'[i] : '',
    note: recovery
      ? recovery.stat + ' +' + recovery.amount + '/秒'
      : !s.rank
        ? learn
          ? '可学习'
          : '未学习'
        : usable
          ? 'Lv.' + s.rank + ' · ' + costOf(o, s) + ' 魔法'
          : kindLabel[kindOf(s)],
    cooldown: rem > 0 ? (rem < 1 ? rem.toFixed(1) : Math.ceil(rem)) : null,
    reason,
    info: recovery
      ? '被动光环 · 半径 ' + recovery.area
      : [kindLabel[kindOf(s)], costOf(o, s) + ' 魔法', l.cool + ' 秒冷却', '距离 ' + castRange(s)].join(
          ' · '
        ),
    description: [
      recovery
        ? (s.level.targets.includes('friend') ? '范围内的友方生物' : '范围内各阵营的非机械单位') +
          recovery.text +
          '。'
        : l.description || s.skill.description,
      kindOf(s) === 'external' ? '完整效果需在客户端测试。' : '',
      hint,
    ]
      .filter(Boolean)
      .join('\n'),
    auto,
    on: sim.aim?.s === s || (toggles.has(s.code) && o.effects.some((e) => e.id === s.id)),
    ...(militiaSkill(s) ? militiaCommand(sim, o, s) : {}),
    upgrade: learn ? () => learnSkill(w, o, s) : null,
    run: () => {
      if (s.learn && !s.rank) {
        if (!learnSkill(w, o, s)) w.notify(reason)
      } else if (usable) armSkill(w, o, s)
      else w.command(null)
    },
    toggle: canAuto(s)
      ? () => {
          s.auto = !s.auto
          w.update()
        }
      : null,
  }
}
function commands(w, o) {
  if (o.dead || o.site || o.group !== 'units' || mine(o)) return []
  if (isShop(o)) return shopActions(w, o)
  const economy = economicActions(w, o)
  if (builder(o) && w.run.buildMenu) return economy
  const orders = o.row?.building
    ? []
    : unitOrders.map(([icon, name, hot, description]) => ({
        name,
        hot,
        icon,
        description,
        on: w.run.aim?.command === icon || (icon === 'holdposition' && o.hold),
        run: () =>
          icon === 'stop' || icon === 'holdposition' ? halt(w, icon === 'holdposition') : w.command(icon),
      }))
  return [...orders, ...economy, ...commandSkills(o).map((s, i) => skillAction(w, o, s, i))]
}

function CommandGrid({ w, o, Icon }) {
  const [page, setPage] = useState(0),
    [hover, setHover] = useState('')
  const list = commands(w, o)
  const building = builder(o) && w.run.buildMenu
  const cards = commandPages(list, !building && gatherer(o))
  const pages = cards.length
  const current = Math.min(page, pages - 1)
  const actions = cards[current]
  const tip = actions.find((a) => a && (a.key || a.name) === hover)
  const aura = o.row?.building && o.skills.find((s) => s.rank && recoveryKind(s.code))
  const name = aura
    ? '恢复光环'
    : isShop(o)
      ? '商店物品'
      : building
        ? '建造建筑'
        : o.row?.building
          ? '建筑指令'
          : '单位指令'
  return (
    <section className="hud-commands" aria-label={name}>
      <div className="hud-section-title">
        {name}
        {pages > 1 ? (
          <div className="hud-pager">
            <button aria-label="上一页指令" onClick={() => setPage((current + pages - 1) % pages)}>
              <ChevronLeft size={15} />
            </button>
            {current + 1} / {pages}
            <button aria-label="下一页指令" onClick={() => setPage((current + 1) % pages)}>
              <ChevronRight size={15} />
            </button>
          </div>
        ) : (
          <small>
            {aura
              ? '自动生效 · 半径 ' + aura.level.area
              : isShop(o)
                ? '点击购买 · 数字为库存'
                : building
                  ? 'Shift 连建 · Esc 返回'
                  : o.points && o.row?.type === '英雄'
                    ? '可用技能点 ' + o.points
                    : o.row?.revives
                      ? '招募与复活'
                      : o.row?.building
                        ? '训练与科技'
                        : '右键下令 · Shift 追加'}
          </small>
        )}
      </div>
      {actions.length > 0 ? (
        <div
          className={'hud-grid' + (actions.length <= 4 ? ' hud-few' : '')}
          style={{ '--rows': actions.length > 8 ? 3 : actions.length > 2 ? 2 : 1 }}
        >
          {actions.map((a, i) => {
            if (!a) return <div aria-hidden="true" key={'empty-' + i} />
            const id = a.key || a.name
            return (
              <div
                key={id}
                className="hud-cell"
                onMouseEnter={() => setHover(id)}
                onMouseLeave={() => setHover('')}
                onFocus={() => setHover(id)}
                onBlur={() => setHover('')}
              >
                <button
                  type="button"
                  aria-label={a.label || a.name + (a.hot ? ' ' + a.hot : '')}
                  aria-disabled={!!a.reason}
                  aria-keyshortcuts={a.hot || undefined}
                  className={
                    'hud-action' +
                    (a.on ? ' te-on' : '') +
                    (a.accent ? ' hud-accent' : '') +
                    (a.auto ? ' hud-auto' : '')
                  }
                  onClick={() => {
                    a.run()
                    setHover('')
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    a.toggle?.()
                  }}
                >
                  <span className="hud-art">
                    <Icon
                      w={w}
                      row={a.row || { icon: 'replaceabletextures/commandbuttons/btn' + a.icon + '.dds' }}
                    />
                    {a.cooldown && <strong>{a.cooldown}</strong>}
                    {a.hot && <kbd>{a.hot}</kbd>}
                    {a.stock != null && <kbd>{a.stock}</kbd>}
                  </span>
                  <span className="hud-caption">
                    <b>{a.name}</b>
                    {(a.note || a.reason) && <small>{a.cooldown ? '冷却中' : a.reason || a.note}</small>}
                  </span>
                </button>
                {a.upgrade && (
                  <button
                    className="hud-plus"
                    title={'学习' + a.name}
                    aria-label={'学习' + a.name}
                    onClick={a.upgrade}
                  >
                    +
                  </button>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <div className="hud-help">
          <MousePointer2 size={21} />
          <span>
            {o.dead
              ? o.row?.type === '英雄' && o.player === 0 && !o.temporary
                ? '英雄已阵亡。点击左上角头像选择祭坛复活。'
                : '此单位已死亡'
              : o.site
                ? '选中工人，右键工地可以参加施工。'
                : mine(o) || isTree(o)
                  ? '选中工人并右键资源即可采集。'
                  : '当前对象没有可用指令。'}
          </span>
        </div>
      )}
      {tip && (
        <div className="hud-tip" role="tooltip">
          <b>
            {tip.label && !tip.hot ? tip.label : tip.name} {tip.hot && <kbd>{tip.hot}</kbd>}
          </b>
          {tip.info && <span>{tip.info}</span>}
          {tip.reason && <em>{tip.reason}</em>}
          {tip.description && <p>{tip.description}</p>}
          {tip.upgrade && <span>点击 + 学习或提升技能等级</span>}
        </div>
      )}
    </section>
  )
}
export function BattlePanel({ w, o, Icon, player }) {
  return (
    <div className="hud-panel">
      <UnitCard w={w} o={o} Icon={Icon} player={player} />
      <UnitDetails w={w} o={o} Icon={Icon} />
      <CommandGrid key={o.key + ':' + !!w.run.buildMenu} w={w} o={o} Icon={Icon} />
    </div>
  )
}
