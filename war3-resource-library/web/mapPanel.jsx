import { useState } from 'react'
import { dropLabel } from './loot.js'
import {
  MousePointer2,
  Mountain,
  Swords,
  Pickaxe,
  Backpack,
  Trees,
  Play,
  Pause,
  SquarePen,
  MonitorPlay,
  RotateCcw,
  Copy,
  Trash2,
  Move,
  RotateCw,
  Search,
  Volume2,
  VolumeX,
  LocateFixed,
  ChevronLeft,
  Flag,
  Box,
} from 'lucide-react'
import { categories, cellPos } from '../shared/placements.js'
import { endpoint, resolveTexture } from '../shared/catalog.js'
import { clamp } from '../shared/terrain.js'
import { colors } from './mapScene.js'
import { visible } from './vision.js'
import { BattlePanel } from './battlePanel.jsx'
import { heroesOf, revivalAt } from './heroes.js'
import { factions } from './economy.js'
import { setAutomation } from './runAI.js'
import { formations } from './navigation.js'
import './mapPanel.css'

const races = {
  human: '人族',
  orc: '兽族',
  undead: '亡灵',
  nightelf: '暗夜精灵',
  creeps: '野怪',
  other: '其他',
  naga: '娜迦',
  demon: '恶魔',
  common: '通用',
  neutral: '中立',
}
const tools = [
  ['select', '选择', 'V', MousePointer2],
  ['terrain', '地形', 'T', Mountain],
  ['units', '单位', 'U', Swords],
  ['destructibles', '可破坏物', 'D', Pickaxe],
  ['items', '物品', 'I', Backpack],
  ['doodads', '装饰物', 'O', Trees],
]
const player = (i) =>
  i < 12 ? '玩家 ' + (i + 1) : ['中立敌对', '中立受害者', '中立额外', '中立被动'][i - 12] || '玩家 ' + (i + 1)
function Icon({ w, row }) {
  const tex = row?.id !== 'sloc' && row?.icon && resolveTexture(w.db.textureIndex, row.icon)
  return tex ? (
    <img className="mt-icon" loading="lazy" alt="" src={endpoint('thumb', tex.file)} />
  ) : (
    <span className="mt-icon">{row?.id === 'sloc' ? <Flag size={17} /> : <Box size={17} />}</span>
  )
}
export function HeroRoster({ w }) {
  const heroes = heroesOf(w.run)
  if (!heroes.length) return null
  return (
    <div className="rt-heroes" aria-label="己方英雄">
      {heroes.map((h, i) => {
        const hot = i < 3 ? 'F' + (i + 1) : ''
        const { task, active } = h.dead ? revivalAt(w.run, h) : {}
        const state = task
          ? active
            ? Math.ceil(task.seconds - task.elapsed) + ' 秒'
            : '排队中'
          : h.dead
            ? '阵亡'
            : ''
        const label = h.row.name + ' · ' + h.level + ' 级' + (hot ? ' · ' + hot : '')
        return (
          <button
            type="button"
            key={h.key}
            aria-label={label + (state ? ' · ' + state : '')}
            aria-pressed={w.selected.has(h.key)}
            title={
              label +
              '\n' +
              (h.dead
                ? (task ? '复活中，' : '已阵亡，') + '单击选择祭坛，双击定位祭坛'
                : w.run.aim?.item
                  ? '左键指定物品目标，右键取消'
                  : '单击选中，双击定位。右键跟随或设置集结点，Shift + 右键追加跟随。')
            }
            className={h.dead ? 'fallen' : ''}
            onClick={(e) => w.hero(h, e.detail === 2)}
            onContextMenu={(e) => {
              e.preventDefault()
              e.stopPropagation()
              w.heroOrder(h, e.shiftKey)
            }}
          >
            <div>
              <Icon row={h.row} w={w} />
              {hot && <kbd>{hot}</kbd>}
              <b>{h.level}</b>
              {state && <strong>{state}</strong>}
            </div>
            <span>
              <i style={{ width: (task ? task.elapsed / task.seconds : h.hp / h.max) * 100 + '%' }} />
            </span>
            <span>
              <i style={{ width: (!h.dead && h.maximumMana ? h.mana / h.maximumMana : 0) * 100 + '%' }} />
            </span>
          </button>
        )
      })}
    </div>
  )
}
function Owner({ value, change }) {
  return (
    <label className="mt-player">
      <i style={{ background: colors[value] }} />
      <select aria-label="所属玩家" value={value} onChange={(e) => change(+e.target.value)}>
        {colors.map((c, i) => (
          <option key={i} value={i}>
            {player(i)}
          </option>
        ))}
      </select>
    </label>
  )
}
export function ToolBar({ w, ready, expand }) {
  const run = w.run
  return (
    <div className="mt-bar">
      {!run ? (
        <div className="mt-tools">
          {tools.map(([key, label, hot, Icon]) => (
            <button
              key={key}
              title={label + ' (' + hot + ')'}
              disabled={!ready}
              onClick={() => {
                w.setTab(key)
                expand()
              }}
              className={w.tab === key ? 'te-on' : ''}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
          {w.doc.objects.some((o) => o.id === 'sloc') && (
            <label title="为没有预放单位的出生点添加主基地和工人。更换开局会在重新运行时生效。">
              开局
              <select
                aria-label="开局"
                value={w.opening}
                onChange={(e) => {
                  w.opening = e.target.value
                  e.target.blur()
                  w.update()
                }}
              >
                {Object.entries(factions).map(([key, f]) => (
                  <option key={key} value={key}>
                    {f.name}
                  </option>
                ))}
                <option value="placed">仅预放</option>
              </select>
            </label>
          )}
        </div>
      ) : (
        <div className="mt-tools">
          <b className="mt-live">{run.paused ? '已暂停' : '运行中'}</b>
          <time>
            {Math.floor(run.time / 60)}:{String(Math.floor(run.time % 60)).padStart(2, '0')}
          </time>
          <button onClick={w.togglePause}>
            {run.paused ? <Play size={15} /> : <Pause size={15} />}
            {run.paused ? '继续' : '暂停'}
          </button>
          <button onClick={w.restart}>
            <RotateCcw size={15} />
            重新运行
          </button>
          <select
            aria-label="运行速度"
            value={run.speed}
            onChange={(e) => {
              run.speed = +e.target.value
              w.update()
            }}
          >
            {[0.5, 1, 1.5, 2, 4, 8].map((v) => (
              <option value={v} key={v}>
                {v} ×
              </option>
            ))}
          </select>
          <label title="下次移动按行进方向列队，短射程在前，长射程靠后。">
            队形
            <select
              aria-label="队形"
              value={run.formation}
              onChange={(e) => {
                run.formation = e.target.value
                e.target.blur()
                w.update()
              }}
            >
              {Object.entries(formations).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <button
            aria-pressed={run.paths}
            className={run.paths ? 'te-on' : ''}
            onClick={() => {
              run.paths = !run.paths
              w.update()
            }}
          >
            路线
          </button>
          <div className="rt-auto">
            {run.opening !== 'placed' && (
              <button
                role="switch"
                aria-checked={run.rivals}
                title="对手自动采集、建造、训练英雄、升级、打野和进攻。关闭后，已下达的指令继续执行"
                onClick={() => {
                  run.rivals = !run.rivals
                  w.update()
                }}
              >
                <i />
                对手发展
              </button>
            )}
            {run.banks[0]?.start && (
              <button
                role="switch"
                aria-checked={run.fog}
                title="仅显示玩家 1 当前视野内的单位，保留已探索的地形"
                onClick={() => {
                  run.fog = !run.fog
                  w.update()
                }}
              >
                <i />
                迷雾
              </button>
            )}
            {[
              ['autoSkills', '自动施法', '所有阵营按战况使用已学技能，可在技能栏单独关闭'],
              ['autoLearn', '施法时加点', '开启自动施法后，在运行中为各方英雄分配剩余技能点，不写回地图'],
              ['autoAttack', '自动索敌', '各方单位自动索敌、受击反击并支援附近友军，关闭后仍可手动攻击'],
            ].map(([key, label, title]) => (
              <button
                key={key}
                role="switch"
                aria-checked={run[key]}
                title={title}
                onClick={() => setAutomation(w, key, !run[key])}
              >
                <i />
                {label}
              </button>
            ))}
            <select
              aria-label="索敌范围"
              title="附近模式限制追击距离，全图模式仍限制野怪追击。坚守只攻击射程内目标"
              disabled={!run.autoAttack}
              value={run.pursue ? 'map' : 'near'}
              onChange={(e) => {
                setAutomation(w, 'pursue', e.target.value === 'map')
                e.target.blur()
              }}
            >
              <option value="near">附近</option>
              <option value="map">全图</option>
            </select>
          </div>
        </div>
      )}
      <span className="te-spacer" />
      <button
        title={w.sound ? '关闭地图声音' : '开启地图声音'}
        onClick={() => {
          w.sound = !w.sound
          w.update()
        }}
      >
        {w.sound ? <Volume2 size={16} /> : <VolumeX size={16} />}
      </button>
      <button
        className="mt-client"
        disabled={!ready || w.launching}
        onClick={w.test}
        title="使用本机 War3 窗口化测试当前布置，不执行导入的脚本"
      >
        <MonitorPlay size={16} />
        {w.launching ? '正在生成…' : '客户端测试'}
      </button>
      <button
        className={run ? 'te-gold' : 'mt-run'}
        title="切换编辑和运行模式 F6"
        disabled={!ready}
        onClick={() => {
          w.toggleRun()
          expand()
        }}
      >
        {run ? <SquarePen size={16} /> : <Play size={16} fill="currentColor" />}
        {run ? '返回编辑' : w.last ? '继续运行' : '运行'}
        <kbd>F6</kbd>
      </button>
    </div>
  )
}
function Num({ label, value, onChange, min = -100000, max = 100000, step = 1 }) {
  const [text, set] = useState(null)
  function commit(e) {
    if (text !== null && text !== '' && Number.isFinite(+text)) {
      const n = clamp(Math.round(+text / step) * step, min, max)
      if (Math.abs(value - n) > 1e-6) onChange(n)
    }
    set(null)
  }
  return (
    <label>
      {label}
      <input
        aria-label={label}
        type="number"
        min={min}
        max={max}
        step={step}
        value={text ?? +value.toFixed(2)}
        onChange={(e) => set(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.target.blur()
          if (e.key === 'Escape') set(null)
        }}
      />
    </label>
  )
}
function Snap({ w }) {
  return (
    <label>
      吸附
      <select
        value={w.snap}
        onChange={(e) => {
          w.snap = +e.target.value
          w.update()
        }}
      >
        {[1, 16, 32, 64, 128].map((n) => (
          <option key={n} value={n}>
            {n === 1 ? '自由' : n + ' 单位'}
          </option>
        ))}
      </select>
    </label>
  )
}
function Palette({ w }) {
  const kind = w.tab,
    all = w.db[kind],
    scene = kind === 'destructibles' || kind === 'doodads'
  const [query, search] = useState(''),
    [type, filter] = useState(''),
    [race, group] = useState(''),
    [limit, more] = useState(70)
  const matches = all.filter(
    (r) =>
      (!type || r.type === type) &&
      (!race || r.race === race || r.tiles?.includes(race)) &&
      (!query || [r.name, r.alias, r.id].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  )
  const pick = w.pick
  return (
    <>
      <div className="te-title">
        <b>{categories[kind]}面板</b>
        <small>{matches.length}</small>
        {kind === 'units' && (
          <Owner
            value={w.player}
            change={(p) => {
              w.player = p
              w.update()
            }}
          />
        )}
      </div>
      <div className="mt-filter">
        <label>
          <Search size={15} />
          <input
            aria-label="搜索对象"
            placeholder={'搜索' + categories[kind] + '名称或 ID'}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <div>
          {(scene || kind === 'units') && (
            <select aria-label="阵营或地形" value={race} onChange={(e) => group(e.target.value)}>
              <option value="">{scene ? '全部地形' : '全部种族'}</option>
              {[...new Set(all.flatMap((r) => (scene ? r.tiles : r.race)).filter(Boolean))].map((v) => (
                <option key={v} value={v}>
                  {races[v] || v}
                </option>
              ))}
            </select>
          )}
          <select aria-label="对象类型" value={type} onChange={(e) => filter(e.target.value)}>
            <option value="">全部类型</option>
            {[...new Set(all.map((r) => r.type).filter(Boolean))].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
      </div>
      <div
        className="te-scroll mt-list"
        key={query + race + type}
        onScroll={(e) => {
          const c = e.currentTarget
          if (c.scrollHeight - c.scrollTop - c.clientHeight < 150) more((n) => n + 60)
        }}
      >
        {matches.slice(0, limit).map((row) => (
          <button
            key={row.id}
            title={row.name + ' · ' + row.id}
            className={row === pick ? 'te-on' : ''}
            onClick={() => w.pickType(row)}
          >
            <Icon w={w} row={row} />
            <span>
              {row.name}
              <small>
                {races[row.race] || row.type} · {row.id}
              </small>
            </span>
          </button>
        ))}
        {!matches.length && <small>未找到匹配对象</small>}
      </div>
      <div className="mt-footer">
        {pick && (
          <b>
            {pick.name} <small>{pick.id}</small>
          </b>
        )}
        <div className="mt-fields">
          <Snap w={w} />
          <Num
            label="朝向 °"
            value={w.angle}
            min={0}
            max={360}
            onChange={(v) => {
              w.angle = v
              w.update()
            }}
          />
        </div>
        {pick?.variants && (
          <div className="mt-fields">
            <Num
              label="变体"
              value={w.variation + 1}
              min={1}
              max={pick.variants.length}
              onChange={(v) => {
                w.variation = v - 1
                w.update()
              }}
            />
            <label>
              <input
                type="checkbox"
                checked={w.random}
                onChange={(e) => {
                  w.random = e.target.checked
                  w.update()
                }}
              />
              随机方向和变体
            </label>
          </div>
        )}
        <small>
          {pick ? '单击放置 · 拖动连刷 · 右键结束 · Ctrl 单击选择' : '选择列表中的对象后，在地图上放置'}
        </small>
      </div>
    </>
  )
}
function ItemChoice({ w, value, change, label }) {
  return (
    <select aria-label={label} value={value || ''} onChange={(e) => change(e.target.value)}>
      <option value="">空</option>
      {value && !w.db.item.has(value) && <option value={value}>{dropLabel(value)}</option>}
      {w.db.items.map((r) => (
        <option value={r.id} key={r.id}>
          {r.name} · {r.id}
        </option>
      ))}
    </select>
  )
}
function Properties({ w, o }) {
  const row = w.row(o),
    multi = w.selected.size > 1,
    unit = o.group === 'units' && o.id !== 'sloc',
    hero = unit && row?.type === '英雄'
  const [tab, choose] = useState('普通'),
    [ratio, link] = useState(true)
  const tabs = [
    '普通',
    ...(unit ? ['技能', '物品栏'] : []),
    ...(unit || o.group === 'destructibles' ? ['掉落物品'] : []),
  ]
  const field = (label, key, min, max, step = 1) => (
    <Num
      {...{ label, min, max, step }}
      value={o[key]}
      onChange={(val) =>
        w.modify((r) => {
          if (key === 'level' && hero) {
            const skills = r.skills.map((a) => {
              const levels = row.learn.includes(a.id) && w.db.skill.get(a.id)?.levels
              return levels
                ? { ...a, level: Math.min(a.level, levels.filter((l) => l.required <= val).length) }
                : a
            })
            return { level: val, skills }
          }
          return { [key]: multi ? val + r[key] - o[key] : val }
        })
      }
    />
  )
  const set = (key, value) => w.modify({ [key]: value })
  const skills = [
    ...new Set([...(row?.learn || []), ...(row?.abilities || []), ...o.skills.map((a) => a.id)]),
  ]
  const m = w.doc.terrain
  return (
    <>
      <div className="te-title">
        <button title="返回场景列表" onClick={() => w.select(null)}>
          <ChevronLeft size={16} />
        </button>
        <b>{multi ? '已选 ' + w.selected.size + ' 个对象' : '对象属性'}</b>
        <button title="定位对象" onClick={() => w.view.center(...cellPos(m, o))}>
          <LocateFixed size={16} />
        </button>
      </div>
      <div className="mt-heading">
        <Icon w={w} row={row} />
        <span>
          <b>{row?.name || o.id}</b>
          <small>
            {categories[o.group]} · {o.id} · #{o.number}
          </small>
        </span>
        <button
          title="复制一份 Ctrl+D"
          disabled={o.id === 'sloc'}
          onClick={() => {
            w.copy()
            w.paste(false)
          }}
        >
          <Copy size={16} />
        </button>
        <button title="删除 Delete" disabled={o.id === 'sloc' && !multi} onClick={w.remove}>
          <Trash2 size={16} />
        </button>
      </div>
      {!multi && tabs.length > 1 && (
        <div className="mt-tabs">
          {tabs.map((t) => (
            <button className={tab === t ? 'te-on' : ''} key={t} onClick={() => choose(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      <div className="te-scroll mt-props">
        {(tab === '普通' || multi) && (
          <>
            <section>
              <div className="mt-tabs">
                <button
                  className={!w.rotation ? 'te-on' : ''}
                  onClick={() => {
                    w.rotation = false
                    w.update()
                  }}
                >
                  <Move size={14} />
                  移动
                </button>
                <button
                  className={w.rotation ? 'te-on' : ''}
                  onClick={() => {
                    w.rotation = true
                    w.update()
                  }}
                >
                  <RotateCw size={14} />
                  旋转
                </button>
                <Snap w={w} />
              </div>
              <div className="mt-fields">
                {field('坐标 X', 'x', m.center[0], m.center[0] + m.width * 128)}
                {field('坐标 Y', 'y', m.center[1], m.center[1] + m.height * 128)}
                {field('高度偏移', 'alt', -2048, 4096)}
                {field('朝向 °', 'angle', -360, 360)}
              </div>
              <div className="mt-tabs">
                <button onClick={() => w.rotate(15)}>↶ 15°</button>
                <button onClick={() => w.rotate(-15)}>↷ 15°</button>
                <button onClick={() => set('angle', 270)}>朝南</button>
              </div>
              <div className="te-label">
                <b>缩放</b>
                <label>
                  <input type="checkbox" checked={ratio} onChange={(e) => link(e.target.checked)} />
                  等比
                </label>
              </div>
              <div className="mt-fields">
                {(ratio ? ['整体缩放'] : ['缩放 X', '缩放 Y', '缩放 Z']).map((label, i) => (
                  <Num
                    key={i}
                    {...{ label }}
                    value={o.scale[i]}
                    min={0.05}
                    max={15}
                    step={0.01}
                    onChange={(n) =>
                      w.modify((r) => ({ scale: r.scale.map((v, j) => (ratio || j === i ? n : v)) }))
                    }
                  />
                ))}
              </div>
            </section>
            {!multi && (
              <section>
                {unit && <Owner value={o.player} change={(p) => set('player', p)} />}
                <div className="mt-fields">
                  {row?.variants && (
                    <Num
                      label="模型变体"
                      min={1}
                      max={row.variants.length}
                      value={o.variation + 1}
                      onChange={(n) => set('variation', n - 1)}
                    />
                  )}
                  {hero && field('英雄等级', 'level', 1, 10)}
                  {(unit || o.group === 'destructibles') && field('生命值 %', 'life', unit ? -1 : 0, 100)}
                  {unit && field('魔法值', 'mana', -1, 100000)}
                  {unit && field('警戒范围', 'acquire', -2, 10000)}
                  {unit && ['ngol', 'ugol'].includes(o.id) && field('黄金储量', 'gold', 0, 1000000)}
                </div>
                {unit && <small>−1 使用默认属性，警戒范围 −2 为营地模式。</small>}
              </section>
            )}
            <section>
              <small>拖动模型移动，拖动金色圆点旋转。Shift 多选，拖动空白处框选。</small>
            </section>
          </>
        )}
        {!multi && tab === '技能' && (
          <section>
            {hero && field('英雄等级', 'level', 1, 10)}
            {skills.map((id) => {
              const r = w.db.skill.get(id),
                current = o.skills.find((a) => a.id === id),
                learn = row?.learn?.includes(id)
              const max =
                learn && r ? r.levels.filter((l) => l.required <= o.level).length : r?.levels.length || 1
              const change = (diff) =>
                set('skills', [
                  ...o.skills.filter((a) => a.id !== id),
                  { id, level: current?.level ?? (learn ? 0 : 1), auto: current?.auto || 0, ...diff },
                ])
              return (
                <div className="mt-skill" key={id}>
                  <Icon w={w} row={r} />
                  <div>
                    {r?.name || id}
                    <small>
                      {id}
                      {learn && r?.levels[max] ? ' · 下一级需英雄 ' + r.levels[max].required + ' 级' : ''}
                    </small>
                  </div>
                  <Num
                    label="等级"
                    min={0}
                    max={max}
                    value={current?.level ?? (learn ? 0 : 1)}
                    onChange={(n) => change({ level: n })}
                  />
                  <label>
                    <input
                      type="checkbox"
                      checked={!!current?.auto}
                      onChange={(e) => change({ auto: +e.target.checked })}
                    />
                    自动
                  </label>
                </div>
              )
            })}
            {!skills.length && <small>没有默认技能</small>}
          </section>
        )}
        {!multi && tab === '物品栏' && (
          <section>
            {Array.from({ length: 6 }, (_, slot) => (
              <label key={slot}>
                栏位 {slot + 1}
                <ItemChoice
                  w={w}
                  label={'栏位 ' + (slot + 1)}
                  value={o.inventory.find((it) => it.slot === slot)?.id}
                  change={(id) =>
                    set('inventory', [
                      ...o.inventory.filter((i) => i.slot !== slot),
                      ...(id ? [{ id, slot }] : []),
                    ])
                  }
                />
              </label>
            ))}
          </section>
        )}
        {!multi && tab === '掉落物品' && (
          <section>
            {o.drops.map((group, i) => (
              <div key={i}>
                <b>物品组 {i + 1}</b>
                {group.map((it, j) => {
                  const replace = (diff) =>
                    set(
                      'drops',
                      o.drops
                        .map((g, k) =>
                          k === i ? g.map((v, n) => (n === j ? { ...v, ...diff } : v)).filter((v) => v.id) : g
                        )
                        .filter((g) => g.length)
                    )
                  return (
                    <div className="mt-drop" key={j}>
                      <ItemChoice w={w} label="掉落物品" value={it.id} change={(id) => replace({ id })} />
                      <Num
                        label="概率 %"
                        min={0}
                        max={100}
                        value={it.chance}
                        onChange={(chance) => replace({ chance })}
                      />
                    </div>
                  )
                })}
              </div>
            ))}
            <label>
              新增掉落
              <ItemChoice
                w={w}
                label="新增掉落"
                change={(id) => id && set('drops', [...o.drops, [{ id, chance: 100 }]])}
              />
            </label>
          </section>
        )}
      </div>
    </>
  )
}
function SceneList({ w }) {
  const [q, search] = useState(''),
    [limit, more] = useState(200)
  const list = w
    .current()
    .filter(
      (o) =>
        !o.hidden &&
        !o.inside &&
        visible(w.run, o) &&
        [o.id, w.row(o)?.name].join(' ').toLowerCase().includes(q.toLowerCase())
    )
  return (
    <>
      <div className="te-title">
        <b>{w.run ? '场上对象' : '场景对象'}</b>
        <small>{list.length}</small>
      </div>
      <div className="mt-filter">
        <label>
          <Search size={15} />
          <input value={q} onChange={(e) => search(e.target.value)} placeholder="搜索已放置的对象" />
        </label>
      </div>
      <div
        className="te-scroll mt-scene"
        key={q}
        onScroll={(e) => {
          const c = e.currentTarget
          if (c.scrollHeight - c.scrollTop - c.clientHeight < 150) more((n) => n + 150)
        }}
      >
        {list.slice(0, limit).map((o) => (
          <button key={o.key} onClick={() => w.focus(o)}>
            <Icon w={w} row={w.row(o)} />
            {w.row(o)?.name || o.id}
            <small>
              {o.id}　#{o.number}
            </small>
          </button>
        ))}
      </div>
      <div className="mt-footer">
        <small>
          {w.run
            ? '选择单位，右键移动、攻击或拾取物品。'
            : '点击列表定位对象。也可以直接在场景内选择、拖动或框选。'}
        </small>
      </div>
    </>
  )
}
export function MapPanel({ w }) {
  const o = w.main()
  if (w.run && o) return <BattlePanel w={w} o={o} player={player} Icon={Icon} />
  return (
    <aside className={'te-panel mt-panel' + (w.run ? ' hud-list' : '')}>
      {w.run ? (
        <SceneList w={w} />
      ) : w.tab === 'select' ? (
        o ? (
          <Properties key={o.key} w={w} o={o} />
        ) : (
          <SceneList w={w} />
        )
      ) : (
        <Palette key={w.tab} w={w} />
      )}
    </aside>
  )
}
