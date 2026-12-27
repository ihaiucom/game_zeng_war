import { useState } from 'react'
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
import { halt } from './mapRuntime.js'
import { setAutomation } from './runAI.js'
import { formations } from './navigation.js'
import {
  armSkill,
  active,
  blockedReason,
  canAuto,
  castRange,
  costOf,
  kindLabel,
  kindOf,
  learnSkill,
  toggles,
} from './runSkills.js'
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
        </div>
      ) : (
        <div className="mt-tools">
          <b className="mt-live">{run.paused ? '已暂停' : '运行中'}</b>
          <time>
            {Math.floor(run.time / 60)}:{String(Math.floor(run.time % 60)).padStart(2, '0')}
          </time>
          <button
            onClick={() => {
              run.paused = !run.paused
              w.update()
            }}
          >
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
            {[0.5, 1, 1.5, 2, 4].map((v) => (
              <option value={v} key={v}>
                {v} ×
              </option>
            ))}
          </select>
          <label>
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
            {[
              ['autoSkills', '自动施法', '所有阵营按战况使用已学技能，可在技能栏单独关闭'],
              ['autoLearn', '施法时加点', '开启自动施法后，在运行中为各方英雄分配剩余技能点，不写回地图'],
              ['autoAttack', '自动索敌', '各方单位自动攻击敌人，关闭后仍可手动攻击'],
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
              title="坚守只攻击射程内目标"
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
    .filter((o) => !o.hidden && [o.id, w.row(o)?.name].join(' ').toLowerCase().includes(q.toLowerCase()))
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
function RunSkills({ w, o }) {
  const sim = w.run
  const keys = o.skills.filter((s) => s.learn || active(s))
  const slots = [...keys, ...o.skills.filter((s) => !keys.includes(s) && s.id !== 'AInv')]
  const chosen = slots.find((s) => s.id === sim.detail) || slots[0]
  if (!chosen) return null
  const { level: l, skill: r } = chosen
  const detail = (s) => {
    if (sim.detail !== s.id) {
      sim.detail = s.id
      w.update()
    }
  }
  function use(s) {
    detail(s)
    if (s.learn && !s.rank) learnSkill(w, o, s)
    else if (active(s)) armSkill(w, o, s)
    else sim.aim = null
    w.update()
  }
  return (
    <section className="rt-book">
      <div className="rt-title">
        <b>技能</b>
        {o.row?.type === '英雄' && <span>可用技能点 {o.points}</span>}
      </div>
      <div className="rt-spells">
        {slots.map((s, i) => {
          const rem = Math.max(0, s.ready - sim.time),
            next = s.skill.levels[s.rank]
          const up = s.learn && next && o.points > 0 && o.level >= next.required && !o.dead
          const isOn =
            (s.auto && sim.autoSkills && canAuto(s) && s.rank) ||
            (toggles.has(s.code) && o.effects.some((e) => e.id === s.id))
          const mode = s.rank
            ? active(s)
              ? costOf(o, s) + ' 魔法'
              : kindLabel[kindOf(s)]
            : up
              ? '可学习'
              : '未学'
          return (
            <div
              key={s.id}
              className={
                'rt-cell' + (s === chosen ? ' selected' : '') + (sim.aim?.s === s || isOn ? ' enabled' : '')
              }
            >
              <button
                className={!s.rank || rem || o.mana < costOf(o, s) ? 'rt-dim' : ''}
                title={s.skill.name + ' · ' + mode}
                aria-label={s.skill.name}
                onClick={() => use(s)}
                onMouseEnter={() => {
                  if (!sim.aim) detail(s)
                }}
                onFocus={() => detail(s)}
                onContextMenu={(e) => {
                  if (canAuto(s)) {
                    e.preventDefault()
                    s.auto = !s.auto
                    w.update()
                  }
                }}
              >
                <Icon row={s.skill} w={w} />
                {i < 4 && keys.includes(s) && <kbd>{'QWER'[i]}</kbd>}
                {rem > 0 && <strong>{rem < 1 ? rem.toFixed(1) : Math.ceil(rem)}</strong>}
                <span>{s.skill.name}</span>
                <small>
                  {s.rank ? 'Lv.' + s.rank + ' · ' : ''}
                  {mode}
                </small>
              </button>
              {up && (
                <button
                  className="rt-plus"
                  aria-label={'学习' + s.skill.name}
                  onClick={() => {
                    detail(s)
                    learnSkill(w, o, s)
                  }}
                >
                  +
                </button>
              )}
            </div>
          )
        })}
      </div>
      <article className="rt-detail">
        <div className="rt-title">
          <b>
            {r.name} <small>{chosen.id}</small>
          </b>
          <span>{kindLabel[kindOf(chosen)]}</span>
        </div>
        <small>
          魔法 {l.cost}　冷却 {l.cool} 秒　距离 {castRange(chosen)}
        </small>
        <p>{l.description || r.description || '没有技能说明'}</p>
        {!chosen.rank && <small>需要英雄 {l.required || 1} 级和 1 个技能点</small>}
        {chosen.rank > 0 && active(chosen) && (
          <div className="mt-tabs">
            <button
              className="te-gold"
              disabled={!!blockedReason(sim, o, chosen)}
              onClick={() => armSkill(w, o, chosen)}
            >
              {blockedReason(sim, o, chosen) || '施放' + r.name}
            </button>
            {canAuto(chosen) && sim.autoSkills && (
              <button
                className={chosen.auto ? 'te-on' : ''}
                onClick={() => {
                  chosen.auto = !chosen.auto
                  w.update()
                }}
              >
                自动施法{chosen.auto ? '开' : '关'}
              </button>
            )}
          </div>
        )}
        {kindOf(chosen) === 'external' && <small>网页可查阅，完整效果请使用客户端测试。</small>}
        {kindOf(chosen) === 'info' && <small>此条目仅展示资料。</small>}
      </article>
    </section>
  )
}
function Squad({ w, o }) {
  const selection = w.get()
  if (selection.length <= 1) return null
  return (
    <div className="rt-squad">
      {selection.map((a) => (
        <button
          key={a.key}
          title={a.row?.name}
          className={a === o ? 'te-on' : ''}
          onClick={() => {
            w.run.primary = a.key
            w.run.detail = null
            w.command(null)
          }}
        >
          <Icon w={w} row={a.row} />
          <i style={{ width: (100 * a.hp) / a.max + '%' }} />
        </button>
      ))}
    </div>
  )
}
function RunPanel({ w, o }) {
  const row = o.row
  return (
    <>
      <div className="te-title">
        <button title="查看场上对象" onClick={() => w.select(null)}>
          <ChevronLeft size={16} />
        </button>
        <b>单位指令</b>
        <small>已选 {w.selected.size}</small>
      </div>
      <div className="te-scroll mt-props rt-props">
        <Squad w={w} o={o} />
        <div className="mt-heading">
          <Icon w={w} row={row} />
          <span>
            <b>
              {row?.name || o.id}
              {row?.type === '英雄' ? '　等级 ' + o.level : ''}
            </b>
            <small>
              {o.group === 'units' ? player(o.player) : categories[o.group]} · {o.id}
            </small>
          </span>
        </div>
        <section>
          <b>
            {o.dead
              ? '已死亡'
              : o.mods.stun
                ? '无法行动'
                : o.cast
                  ? { approach: '接近目标', windup: '施放', channel: '持续施法', recover: '收招' }[
                      o.cast.phase
                    ] +
                    ' · ' +
                    o.cast.s.skill.name
                  : o.hold
                    ? '原地防守'
                    : o.patrol
                      ? '巡逻中'
                      : { spell: '施法中', walk: '移动中', attack: '攻击中', stand: '待命' }[o.mode]}
          </b>
          <div className="mt-meter">
            <i style={{ width: (100 * o.hp) / o.max + '%' }} />
            <span>
              {Math.round(o.hp)} / {o.max}
            </span>
          </div>
          {!!o.maximumMana && (
            <div className="mt-meter mana">
              <i style={{ width: Math.min(100, (100 * o.mana) / o.maximumMana) + '%' }} />
              <span>
                {Math.floor(o.mana)} / {o.maximumMana}
              </span>
            </div>
          )}
          <small>
            坐标 {Math.round(o.x)}, {Math.round(o.y)}
          </small>
          {o.group === 'units' && (
            <div className="rt-orders">
              {Object.entries({ move: '移动 M', attack: '攻击 A', patrol: '巡逻 P' }).map(([k, v]) => (
                <button
                  key={k}
                  className={w.run.aim?.command === k ? 'te-on' : ''}
                  onClick={() => w.command(k)}
                >
                  {v}
                </button>
              ))}
              <button onClick={() => halt(w)}>停止 S</button>
              <button className={o.hold ? 'te-on' : ''} onClick={() => halt(w, true)}>
                坚守 H
              </button>
              <button onClick={() => w.view.center(...cellPos(w.doc.terrain, o))}>定位</button>
            </div>
          )}
          {!!o.effects.length && (
            <div className="rt-status">
              {o.effects.map((e) => (
                <span key={e.id}>
                  {e.name}
                  {!e.aura && Number.isFinite(e.until)
                    ? ' ' + Math.max(0, Math.ceil(e.until - w.run.time)) + 's'
                    : ''}
                </span>
              ))}
            </div>
          )}
          {o.inventory.map((it) => (
            <div className="mt-heading" key={it.slot}>
              <Icon w={w} row={w.db.item.get(it.id)} />
              {w.db.item.get(it.id)?.name || it.id}
            </div>
          ))}
        </section>
        {o.group === 'units' && <RunSkills w={w} o={o} />}
        <section>
          <b>操作</b>
          <p>
            框选或 Shift 多选，Ctrl + 数字编组，数字选组，F1 选中英雄。右键下令，空格暂停。点击技能或按 Q W E
            R 施放，右键取消。
          </p>
          <small>
            自动施法与索敌对各方单位生效。开启自动施法后，可右键技能图标单独开关。施法时加点只使用运行中的剩余技能点。
          </small>
          <small>
            F6
            返回编辑，未改动对象下次继续原有进度。重新运行会从编辑布局开始。完整技能和游戏规则可用客户端测试。
          </small>
        </section>
      </div>
    </>
  )
}
export function MapPanel({ w }) {
  const o = w.main()
  return (
    <aside className="te-panel mt-panel">
      {w.run ? (
        o ? (
          <RunPanel w={w} o={o} />
        ) : (
          <SceneList w={w} />
        )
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
