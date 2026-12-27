import { useEffect, useState, useRef, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Shield,
  Swords,
  Zap,
  Box,
  Sparkles,
  Image,
  Map as MapIcon,
  BookOpen,
  ArrowLeftRight,
  Search,
  Star,
  X,
  Plus,
  Minus,
  Heart,
  Droplet,
  Footprints,
  Crosshair,
  ChevronDown,
  ChevronRight,
  Download,
  Backpack,
  Copy,
  List,
  Play,
  Layers,
  RefreshCw,
  FileJson,
  Check,
} from 'lucide-react'
import {
  HD,
  base,
  norm,
  stem,
  endpoint,
  indexFiles,
  resolveTexture,
  resolveModel,
  statsAt,
  armorNames,
  attackNames,
  armorFactor,
} from '../shared/catalog.js'
import { Stage } from './stage.jsx'
import { demoFor } from './demo.js'
import './style.css'

const tabs = {
  units: ['单位', Swords],
  skills: ['技能', Zap],
  models: ['模型', Box],
  effects: ['特效', Sparkles],
  textures: ['贴图', Image],
  maps: ['地图', MapIcon],
  mechanics: ['机制', BookOpen],
}
const races = {
  human: '人族',
  orc: '兽族',
  nightelf: '暗夜精灵',
  undead: '亡灵',
  creeps: '野怪',
  critters: '小动物',
  demon: '恶魔',
  naga: '娜迦',
  commoner: '平民',
  other: '其他',
}
const attrs = { str: '力量', agi: '敏捷', int: '智力' }
const city = {
  center: '中心城区',
  human: '人族主城',
  nightelf: '暗夜精灵主城',
  orc: '兽族主城',
  undead: '亡灵主城',
}
const layers = { preview: '小地图', terrain: '地形高度', path: '寻路层' }
const fmt = (n) => +n.toFixed(2)
const idOf = (row) => row.id || row.file
const group = (row) => base(row.file).split('/')[0]
const nice = (row) => row.name || stem(row.file)
const itemKey = (tab, row) => tab + '|' + idOf(row)
const direct = (db, name) => resolveTexture(db.textureIndex, name, true)
const asset = (row, thumb = true) => row && endpoint(thumb ? 'thumb' : 'png', row.file)
const mapUrl = (row, layer) => endpoint('map', row.file) + (layer ? '?layer=' + layer : '')
const quality = (row) => (norm(row.file).startsWith(HD) ? '高清' : '经典')
let db
function setup(data) {
  db = data
  db.unit = new Map(db.units.map((u) => [u.id, u]))
  db.skill = new Map(db.skills.map((s) => [s.id, s]))
  db.modelIndex = indexFiles(db.models)
  db.textureIndex = indexFiles(db.textures)
  db.modelUnits = new Map()
  for (const u of db.units)
    for (const high of [false, true]) {
      const model = resolveModel(db.modelIndex, (high && u.hdModel) || u.model, high)
      if (!model) continue
      if (!db.modelUnits.has(model.file)) db.modelUnits.set(model.file, new Set())
      db.modelUnits.get(model.file).add(u)
    }
  db.links = new Map()
  for (const s of db.skills)
    for (const l of s.levels)
      for (const fx of l.effects) {
        const f = base(resolveModel(db.modelIndex, fx.file)?.file || fx.file)
        if (!db.links.has(f)) db.links.set(f, new Set())
        db.links.get(f).add(s)
      }
  db.effects = db.models.filter(
    (m) => /^(abilities|objects\/spawnmodels)\//.test(base(m.file)) || db.links.has(base(m.file))
  )
  db.effects.sort((a, b) => Number(db.links.has(base(b.file))) - Number(db.links.has(base(a.file))))
  db.maps.forEach((m) => {
    m.title = city[stem(m.file).split('_').at(-1)] || stem(m.file)
  })
  db.models.sort((a, b) => Number(/^units\//.test(b.file)) - Number(/^units\//.test(a.file)))
  db.textures.sort(
    (a, b) =>
      Number(/^replaceabletextures\/commandbuttons\//.test(b.file)) -
      Number(/^replaceabletextures\/commandbuttons\//.test(a.file))
  )
  for (const tab of Object.keys(tabs)) {
    if (tab === 'mechanics') continue
    for (const r of db[tab]) {
      const associated = r.file
        ? [...(db.links.get(base(r.file)) || []), ...(db.modelUnits.get(r.file) || [])]
            .map((x) => x.name + ' ' + x.id)
            .join(' ')
        : ''
      Object.defineProperty(r, 'search', {
        value: [r.name, r.id, r.title, r.alias, r.file, r.model, r.format, associated]
          .join(' ')
          .toLowerCase(),
        configurable: true,
      })
    }
  }
}
function Logo() {
  return (
    <div className="logo">
      <svg viewBox="0 0 48 52" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="metal" x2=".3" y2="1">
            <stop stopColor="#fff1b3" />
            <stop offset="1" stopColor="#bb8032" />
          </linearGradient>
        </defs>
        <path
          fill="url(#metal)"
          fillRule="evenodd"
          d="M24 0 31 6 46 9 42 32 35 41 24 50 13 41 6 32 2 9 17 6ZM24 5 18 9 6 12 10 31 16 39 24 45 32 39 38 31 42 12 30 9Z"
        />
        <path
          fill="url(#metal)"
          d="M9 14 19 16 16 18 19 29 24 12 29 29 32 18 29 16 39 14 36 19 30 36 27 38 24 26 21 38 18 36 12 19Z"
        />
      </svg>
      魔兽资源库
    </div>
  )
}
function Icon({ row, size = 44, tab = '', className = '' }) {
  const src =
    tab === 'maps'
      ? mapUrl(row, row.layers[0])
      : asset(tab === 'textures' ? row : direct(db, row?.icon || row?.items?.[0]?.icon))
  const Glyph = row?.id === 'AInv' ? Backpack : tabs[tab]?.[1] || Layers
  return (
    <span style={{ width: size, height: size }} className={'icon ' + className}>
      {src ? <img loading="lazy" alt="" src={src} /> : <Glyph size={size * 0.48} />}
    </span>
  )
}
function Filter({ value, change, label, choices }) {
  return (
    <label className="filter">
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
        <option value="">{label}</option>
        {choices.map(([k, name]) => (
          <option key={k} value={k}>
            {name}
          </option>
        ))}
      </select>
      <ChevronDown />
    </label>
  )
}
function Side({ tab, selected, go, favorites, close, mobile }) {
  const [q, query] = useState(''),
    [groupBy, filter] = useState(''),
    [type, kind] = useState(''),
    [star, only] = useState(false)
  const [start, from] = useState(0),
    list = useRef(),
    search = useRef()
  const rowHeight = 68,
    windowSize = 72
  const isGame = tab === 'units' || tab === 'skills'
  const groups = useMemo(
    () => [...new Set(db[tab].map((x) => (isGame ? x.race : group(x))))].map((x) => [x, races[x] || x]),
    [tab]
  )
  const types = useMemo(
    () => [...new Set(db[tab].map((x) => (isGame ? x.type : quality(x))))].map((x) => [x, x]),
    [tab]
  )
  const results = useMemo(
    () =>
      db[tab].filter(
        (r) =>
          (!q || r.search.includes(norm(q.trim()))) &&
          (!groupBy || (isGame ? r.race : group(r)) === groupBy) &&
          (!type || (isGame ? r.type : quality(r)) === type) &&
          (!star || favorites.includes(itemKey(tab, r)))
      ),
    [tab, q, groupBy, type, star, favorites]
  )
  useEffect(() => {
    list.current.scrollTop = 0
    from(0)
  }, [q, groupBy, type, star])
  useEffect(() => {
    const hot = (e) => {
      if (e.key === '/' && !['INPUT', 'SELECT'].includes(e.target.tagName)) {
        e.preventDefault()
        search.current.focus()
      }
    }
    window.addEventListener('keydown', hot)
    return () => window.removeEventListener('keydown', hot)
  }, [])
  useEffect(() => {
    const i = results.indexOf(selected)
    const el = list.current
    if (i >= 0 && el.clientHeight) {
      const top = i * rowHeight
      if (top < el.scrollTop || top + rowHeight + 8 > el.scrollTop + el.clientHeight) {
        el.scrollTop = Math.max(0, top - 2 * rowHeight)
        from(Math.max(0, Math.floor(el.scrollTop / rowHeight) - 8))
      }
    }
  }, [selected, mobile])
  return (
    <aside className="side">
      <div className="sidehead">
        <div className="row">
          <h2>{tabs[tab][0]}列表</h2>
          <span className="count">{results.length.toLocaleString()}</span>
          <span className="spacer" />
          <button className={'star ' + (star ? 'on' : '')} title="只看收藏" onClick={() => only(!star)}>
            <Star fill={star ? 'currentColor' : 'none'} />
          </button>
          <button className="mobile" onClick={close}>
            <X />
          </button>
        </div>
        <div className="search">
          <Search />
          <input
            ref={search}
            placeholder={'搜索' + tabs[tab][0] + (isGame ? '名称或 ID' : '名称或路径')}
            value={q}
            onChange={(e) => query(e.target.value)}
          />
          {q ? (
            <button onClick={() => query('')}>
              <X />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
        </div>
        {tab !== 'maps' && (
          <div className="filters">
            <Filter
              value={groupBy}
              change={filter}
              label={isGame ? '全部种族' : '全部目录'}
              choices={groups}
            />
            <Filter value={type} change={kind} label={isGame ? '全部类型' : '全部版本'} choices={types} />
          </div>
        )}
      </div>
      <div
        className="list"
        ref={list}
        onScroll={(e) => from(Math.max(0, Math.floor(e.currentTarget.scrollTop / rowHeight) - 8))}
      >
        <div
          style={{
            height: results.length * rowHeight,
            paddingTop: Math.min(start, results.length) * rowHeight,
          }}
        >
          {results.slice(start, start + windowSize).map((row) => {
            const ref =
              row.file && [...(db.links.get(base(row.file)) || []), ...(db.modelUnits.get(row.file) || [])][0]
            const name = tab === 'maps' ? row.title : isGame ? row.name : ref?.name || stem(row.file)
            const label = isGame
              ? races[row.race] + ' · ' + row.type
              : tab === 'maps'
                ? row.file
                : ref
                  ? stem(row.file)
                  : group(row)
            return (
              <button
                key={idOf(row)}
                onClick={() => {
                  go(tab, row)
                  close()
                }}
                title={row.file || row.alias}
                className={'entry ' + (row === selected ? 'selected' : '')}
              >
                <Icon row={ref || row} tab={tab} />
                <span className="entryText">
                  <b>{name}</b>
                  <small>{label}</small>
                </span>
                {favorites.includes(itemKey(tab, row)) ? (
                  <Star size={14} fill="currentColor" />
                ) : (
                  <code>{row.id || (tab === 'maps' ? row.width + '²' : quality(row))}</code>
                )}
              </button>
            )
          })}
        </div>
        {!results.length && <p className="none">{star ? '暂无匹配的收藏' : '未找到匹配资源'}</p>}
      </div>
    </aside>
  )
}
function Heading({ title, children }) {
  return (
    <div className="heading">
      <i />
      {title}
      <span />
      {children}
    </div>
  )
}
function Pair({ Icon, label, value, color }) {
  return (
    <div className="pair">
      {Icon && <Icon size={16} color={color} />}
      <span>{label}</span>
      <b>{value ?? '—'}</b>
    </div>
  )
}
function Values({ values }) {
  return (
    <div className="values">
      {Object.entries(values).map(([k, v]) => (
        <Pair key={k} label={k} value={v} />
      ))}
    </div>
  )
}
function Links({ tab, ids, go, auto = [] }) {
  return (
    <div className="links">
      {ids.map((id) => {
        const row = (tab === 'units' ? db.unit : db.skill).get(id)
        return (
          <button
            key={id}
            title={id + ' ' + (row?.description || '')}
            disabled={!row}
            onClick={() => go(tab, row)}
          >
            <Icon row={row} tab={tab} size={35} />
            <span>
              {row?.name || id}
              {auto.includes(id) && ' · 自动'}
              {!row && ' · 未定义'}
            </span>
            <ChevronRight size={15} />
          </button>
        )
      })}
    </div>
  )
}
function Unit({ row: u, go, level, change }) {
  const hero = u.type === '英雄',
    s = statsAt(u, level, db.mechanics),
    a = u.attacks[0]
  return (
    <>
      <Heading title="基础属性">
        {hero ? (
          <div className="step">
            <button title="降低等级" disabled={level <= 1} onClick={() => change(level - 1)}>
              <Minus />
            </button>
            <b>等级 {level}</b>
            <button
              title="提升等级"
              disabled={level >= db.mechanics.MaxHeroLevel}
              onClick={() => change(level + 1)}
            >
              <Plus />
            </button>
          </div>
        ) : (
          <small>等级 {u.level}</small>
        )}
      </Heading>
      <div className="vitals">
        <div>
          <Heart fill="currentColor" />
          生命值<b>{s.hp}</b>
        </div>
        <div>
          <Droplet fill="currentColor" />
          魔法值<b>{s.manan}</b>
        </div>
      </div>
      <div className="values">
        <Pair Icon={Swords} label="攻击力" value={a ? a.min + s.bonus + ' – ' + (a.max + s.bonus) : '—'} />
        <Pair Icon={Shield} label="护甲" value={fmt(s.def)} />
        <Pair Icon={Crosshair} label="射程" value={a?.range} />
        <Pair Icon={Footprints} label="移速" value={s.spd} />
      </div>
      {hero && (
        <div className="attrs">
          {Object.entries(attrs).map(([k, v]) => (
            <div key={k} title={'每级 +' + s[k + 'plus']}>
              <Icon
                row={{ icon: 'ui/widgets/console/human/infocard-heroattributes-' + k + '.dds' }}
                size={26}
              />
              {v}
              <b>{s[k]}</b>
            </div>
          ))}
        </div>
      )}
      {!!u.learn.length && (
        <>
          <Heading title="英雄技能" />
          <Links tab="skills" ids={u.learn} go={go} />
        </>
      )}
      <Heading title="默认技能" />
      {u.abilities.length || u.auto.length ? (
        <Links tab="skills" ids={[...new Set([...u.abilities, ...u.auto])]} auto={u.auto} go={go} />
      ) : (
        <small>无默认技能</small>
      )}
      <details>
        <summary>战斗与生产数据</summary>
        <Values
          values={{
            攻击类型: attackNames[a?.type],
            护甲类型: armorNames[u.armor],
            生命恢复: fmt(s.regenhp) + '/s',
            魔法恢复: fmt(s.regenmana) + '/s',
            基础间隔: a ? a.cooldown + 's' : '—',
            施法前摇: s.castpt + 's',
            白天视野: s.sight,
            夜间视野: s.nsight,
            黄金: s.goldcost,
            木材: s.lumbercost,
            人口: s.fused,
            生产时间: s.bldtm + 's',
          }}
        />
        {u.attacks.slice(1).map((w, i) => (
          <Values key={i} values={{ 副攻击: w.min + s.bonus + ' – ' + (w.max + s.bonus), 副射程: w.range }} />
        ))}
      </details>
      {!!u.train.length && (
        <>
          <Heading title="可训练" />
          <Links tab="units" ids={u.train} go={go} />
        </>
      )}
      {!!u.build.length && (
        <>
          <Heading title="可建造" />
          <Links tab="units" ids={u.build} go={go} />
        </>
      )}
    </>
  )
}
function Skill({ row: s, level, change, go, effects, effect, select, spec, show, setTargets }) {
  const l = s.levels[level - 1]
  const [targets, count] = useState(1)
  return (
    <>
      {s.levels.length > 1 && (
        <div className="levels">
          {s.levels.map((_, i) => (
            <button key={i} className={i + 1 === level ? 'on' : ''} onClick={() => change(i + 1)}>
              等级 {i + 1}
            </button>
          ))}
        </div>
      )}
      {spec && (
        <>
          <button className={'fx ' + (show ? 'on' : '')} onClick={() => select(show ? 0 : -1)}>
            <Play size={14} />
            {show ? '单项预览' : '技能演示'}
          </button>
          {show && <small>经典模型演示 · 站位和施法时序仅作示意</small>}
          {show && spec.lightning?.targetLimit > 1 && (
            <label className="demoTargets">
              演示目标
              <select
                aria-label="演示目标数量"
                value={spec.lightning.bolts.length}
                onChange={(e) => setTargets(+e.target.value)}
              >
                {Array.from({ length: Math.min(spec.lightning.targetLimit, 8) }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1} 个
                  </option>
                ))}
              </select>
              <small>本级上限 {spec.lightning.targetLimit} 个</small>
            </label>
          )}
        </>
      )}
      <Heading title="技能数值">{l.required != null && <small>需要英雄等级 {l.required}</small>}</Heading>
      <Values
        values={{
          魔法消耗: l.cost,
          冷却时间: l.cool + 's',
          施法距离: l.rng,
          作用范围: l.area,
          持续时间: l.dur + 's',
          对英雄: l.herodur + 's',
        }}
      />
      <div className="extra">
        {Object.entries(l.data).map(([k, v]) => (
          <Pair
            key={k}
            label={s.fields[k] || k}
            value={s.fields[k]?.includes('(%)') && typeof v === 'number' ? fmt(v * 100) + '%' : v}
          />
        ))}
        {s.missileSpeed > 0 && <Pair label="投射速度" value={s.missileSpeed} />}
        {(s.lightning || l.lightning) && <Pair label="闪电效果" value={s.lightning || l.lightning} />}
      </div>
      {spec?.plan && (
        <details>
          <summary>每波伤害分摊</summary>
          <label>
            范围内目标数量 · {targets}
            <input type="range" min="1" max="20" value={targets} onChange={(e) => count(+e.target.value)} />
          </label>
          <Values
            values={{
              单个单位: fmt(spec.plan.damage(targets, false)),
              单个建筑: fmt(spec.plan.damage(targets, true)),
            }}
          />
        </details>
      )}
      <Heading title="特效资源" />
      {spec?.lightning &&
        [...new Set(spec.lightning.bolts.map((b) => b.id))].map((id) => {
          const row = resolveTexture(db.textureIndex, db.mechanics.lightning?.[id]?.texture)
          return (
            row && (
              <button key={id} className="fx" onClick={() => go('textures', row)}>
                <Icon tab="textures" row={row} size={22} />
                <b>{id}</b>
                <span>{stem(row.file)}</span>
                <ChevronRight size={13} />
              </button>
            )
          )
        })}
      {effects.map((e, i) => (
        <button
          key={i}
          className={'fx ' + (effect === i ? 'on' : '')}
          title={e.file}
          onClick={() => select(i)}
        >
          <Sparkles />
          <b>{e.unused ? '备用' : e.caster ? '施法者' : e.role}</b>
          <span>{stem(e.file)}</span>
          <Play size={13} />
        </button>
      ))}
      {!effects.length && <small>未配置独立特效模型</small>}
      {l.status
        .filter((code) => s.buffs[code]?.description)
        .map((code) => (
          <p key={code}>{s.buffs[code].description}</p>
        ))}
      {!!l.summons.length && (
        <>
          <Heading title="关联单位" />
          <Links tab="units" ids={l.summons} go={go} />
        </>
      )}
      <Heading title="默认所属单位" />
      {s.owners.length ? <Links tab="units" ids={s.owners} go={go} /> : <small>没有单位直接配置该技能</small>}
      {s.items?.map((it) => (
        <p key={it.id}>
          关联物品 · {it.name}
          <br />
          {it.description}
        </p>
      ))}
    </>
  )
}
function ResourcePath({ file }) {
  const [copied, copy] = useState(false)
  return (
    <button
      className="path"
      title="复制路径"
      onClick={async () => {
        await navigator.clipboard.writeText(file)
        copy(true)
        setTimeout(() => copy(false), 1500)
      }}
    >
      <span>{file}</span>
      {copied ? <Check /> : <Copy />}
    </button>
  )
}
function ModelDetails({ model, meta, go }) {
  if (!model || !meta) return null
  return (
    <>
      <Heading title="模型资源" />
      <ResourcePath file={model.file} />
      <Values
        values={{
          顶点: meta.vertices,
          三角面: meta.triangles,
          骨骼: meta.bones,
          动画: meta.sequences.length,
          粒子发射器: meta.particles,
          飘带: meta.ribbons,
        }}
      />
      {meta.popcorn > 0 && (
        <p>此模型含 {meta.popcorn} 个 PopcornFX 发射器，当前查看器无法播放外部 PKB 效果。</p>
      )}
      <details>
        <summary>贴图引用 · {meta.textures.length}</summary>
        {meta.textures.map((t, i) => {
          const row = resolveTexture(db.textureIndex, t, quality(model) === '高清', model.file)
          return row ? (
            <button className="texlink" key={i} onClick={() => go('textures', row)}>
              <Icon tab="textures" row={row} size={30} />
              {stem(row.file)}
            </button>
          ) : (
            <p key={i}>{t.startsWith('#') ? '可替换贴图 ' + t : t + ' · 未找到'}</p>
          )
        })}
      </details>
    </>
  )
}
function Downloads({ model, row, tab }) {
  const record =
    tab === 'maps'
      ? mapUrl(row)
      : 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(row, null, 2))
  const [opened, set] = useState(false)
  const name = row.id || stem(row.file)
  return (
    <div className="downloads">
      <button className="export" onClick={() => set(!opened)}>
        <Download /> 导出资源 <ChevronDown />
      </button>
      {opened && (
        <div className="menu" onClick={() => set(false)}>
          {model &&
            !model.error &&
            [
              ['bundle', '模型与贴图包', 'zip'],
              ['model', '兼容模型', 'mdx'],
              ['mdl', '模型与动画', 'mdl'],
              ['tracks', '完整动画与网格', 'json'],
            ].map(([api, label, ext]) => (
              <a key={api} download={stem(model.file) + '.' + ext} href={endpoint(api, model.file)}>
                {label}
                <code>{ext.toUpperCase()}</code>
              </a>
            ))}
          {tab === 'textures' && (
            <a href={asset(row, false)} download={name + '.png'}>
              转换贴图<code>PNG</code>
            </a>
          )}
          {tab === 'maps' &&
            row.layers.map((l) => (
              <a key={l} href={mapUrl(row, l)} download={name + '-' + l + '.png'}>
                {layers[l]}
                <code>PNG</code>
              </a>
            ))}
          <a download={name + '.json'} href={record}>
            {tabs[tab][0]}数据<code>JSON</code>
          </a>
        </div>
      )}
    </div>
  )
}
function Detail({ row, tab, go, favorites, toggle }) {
  const [level, changeLevel] = useState(1),
    [targets, setTargets] = useState(),
    [effect, select] = useState(-1),
    [version, choose] = useState(null)
  const [metadata, setMeta] = useState(null),
    [layer, setLayer] = useState(row.layers?.[0]),
    [zoom, scale] = useState(1)
  const skill = tab === 'skills',
    unit = tab === 'units',
    map = tab === 'maps',
    texture = tab === 'textures'
  const levelData = skill && row.levels[level - 1]
  const spec = skill ? demoFor(db, row, levelData, targets) : null
  const effects = []
  if (spec?.lightning) {
    const active = spec.lightning.effects
    const files = new Set(active.map((e) => e.file))
    effects.push(...active)
    for (const e of levelData.effects) {
      if (!files.has(e.file)) effects.push({ ...e, unused: true })
      files.add(e.file)
    }
  } else if (skill) {
    effects.push(...levelData.effects)
    effects.sort((a, b) => Number(a.role === '目标') - Number(b.role === '目标'))
  }
  const show = !!spec && effect === -1
  const selected = show ? -1 : Math.max(0, effect)
  const file = unit
    ? row.model
    : skill
      ? effects[Math.max(0, selected)]?.file || spec?.anchor
      : map || texture
        ? null
        : row.file
  const alt = [resolveModel(db.modelIndex, file), resolveModel(db.modelIndex, row.hdModel || file, true)].map(
    (m, i) => (m && norm(m.file).startsWith(HD) === !!i ? m : null)
  )
  const choice = version ?? (unit || (!skill && file && quality(row) === '高清') ? 1 : 0)
  const model = alt[show ? 0 : choice] || alt[1 - (show ? 0 : choice)]
  const meta = metadata?.file === model?.file ? metadata?.data : null
  useEffect(() => {
    if (!model || model.error) return
    const cancel = new AbortController()
    fetch(endpoint('meta', model.file), { signal: cancel.signal })
      .then((r) => r.json())
      .then((data) => setMeta({ file: model.file, data }))
      .catch(() => {})
    return () => cancel.abort()
  }, [model])
  const starred = favorites.includes(itemKey(tab, row))
  const title = map ? row.title : nice(row)
  const type = unit && row.type === '英雄' ? attrs[row.primary] + '型英雄' : row.type
  const description = skill ? levelData.description : row.description
  const links = file ? [...(db.links.get(base(file)) || [])] : []
  const related = [...(db.modelUnits.get(model?.file) || [])]
  const icon = <Icon row={row.id ? row : links[0] || related[0] || row} tab={tab} size={62} />
  const change = (v) => {
    changeLevel(v)
    setTargets(undefined)
    select(-1)
  }
  return (
    <>
      <Stage
        db={db}
        row={model}
        meta={meta}
        alt={alt}
        selectVariant={choose}
        icon={icon}
        demo={show ? spec : null}
        leaveDemo={() => select(0)}
      >
        {texture || map ? (
          <div className="preview">
            {map && (
              <div className="switch">
                {row.layers.map((l) => (
                  <button key={l} className={l === layer ? 'on' : ''} onClick={() => setLayer(l)}>
                    {layers[l]}
                  </button>
                ))}
              </div>
            )}
            <div className="imageScroll">
              <img
                className={texture ? 'checkers' : 'mapImg'}
                alt={title}
                src={texture ? asset(row, false) : mapUrl(row, layer)}
                style={{
                  width:
                    'min(' +
                    zoom * 85 +
                    'cqw, ' +
                    zoom * 95 * (texture ? row.width / row.height : 1) +
                    'cqh)',
                }}
              />
            </div>
            <div className="switch">
              <button onClick={() => scale(Math.max(0.25, zoom - 0.25))}>
                <Minus />
              </button>
              <button onClick={() => scale(1)}>{Math.round(zoom * 100)}%</button>
              <button onClick={() => scale(Math.min(6, zoom + 0.25))}>
                <Plus />
              </button>
            </div>
          </div>
        ) : skill && !file ? (
          <div className="empty">
            {icon}
            <h2>{row.name}</h2>
            <span>{description || row.items?.[0]?.description || row.alias}</span>
            <small>没有独立特效模型</small>
          </div>
        ) : null}
      </Stage>
      <section className="detail">
        <div className="scroll">
          <div className="profile">
            {icon}
            <div className="identity">
              <h1>{title}</h1>
              <div>
                {row.id ? (
                  <>
                    {races[row.race]}
                    <i />
                    {type}
                    {row.campaign && ' · 战役'}
                    <code>{row.id}</code>
                  </>
                ) : map ? (
                  row.file
                ) : (
                  quality(row) + ' · ' + (row.format || 'MDX')
                )}
              </div>
            </div>
            <button
              className={'star ' + (starred ? 'on' : '')}
              onClick={toggle}
              title={starred ? '取消收藏' : '收藏'}
            >
              <Star fill={starred ? 'currentColor' : 'none'} />
            </button>
          </div>
          {description && !map ? (
            <p className="desc">{description.replace(/\n+/g, '\n')}</p>
          ) : row.id ? (
            <p>
              {skill && row.items?.length ? '物品技能，详见关联物品说明' : '源数据未提供独立说明'}
              {row.alias ? ' · ' + row.alias : ''}
            </p>
          ) : null}
          {unit && <Unit row={row} go={go} level={level} change={change} />}
          {skill && (
            <Skill
              row={row}
              level={level}
              change={change}
              go={go}
              effects={effects}
              effect={selected}
              select={select}
              spec={spec}
              show={show}
              setTargets={setTargets}
            />
          )}
          {texture && (
            <>
              <Heading title="贴图信息" />
              <Values values={{ 宽度: row.width, 高度: row.height, 格式: row.format, 版本: quality(row) }} />
              <ResourcePath file={row.file} />
            </>
          )}
          {map && (
            <>
              <Heading title="地图信息" />
              <Values
                values={{
                  地图宽度: row.width,
                  地图高度: row.height,
                  玩家: row.players,
                  地形集: row.tileset,
                  放置对象: row.units,
                  装饰物: row.doodads,
                }}
              />
              <Heading title="地表类型" />
              <p>{row.tiles.join(' · ')}</p>
              <Heading title="出生坐标" />
              {row.locations?.map((v, i) => (
                <p key={i}>{v.join(', ')}</p>
              ))}
              {layer === 'path' && <p>红色为禁止行走区域，黄色为可行走但禁止建造区域，绿色为其余区域。</p>}
              {layer === 'terrain' && <p>亮度表示地表相对高度，蓝色表示水面。</p>}
            </>
          )}
          {model && <ModelDetails model={model} meta={meta} go={go} />}
          {tab === 'models' && !!related.length && (
            <>
              <Heading title="使用此模型的单位" />
              <Links tab="units" ids={related.map((x) => x.id)} go={go} />
            </>
          )}
          {!skill && links.length > 0 && (
            <>
              <Heading title="关联技能" />
              <Links tab="skills" ids={links.map((x) => x.id)} go={go} />
            </>
          )}
        </div>
        <Downloads key={model?.file} row={row} tab={tab} model={model} />
      </section>
    </>
  )
}
function Mechanics() {
  const [amount, setAmount] = useState(100),
    [armor, setArmor] = useState(5),
    [atk, setAtk] = useState('pierce'),
    [def, setDef] = useState('small')
  const [hero, pick] = useState('Hamg')
  const defense = Object.keys(armorNames),
    c = db.mechanics
  const mult = c.damage[atk][defense.indexOf(def)],
    factor = armorFactor(+armor, c.DefenseArmor)
  const headers = ['等级', '力量', '敏捷', '智力', '生命', '魔法', '护甲', '攻击力']
  const u = db.unit.get(hero)
  return (
    <main className="rules">
      <div>
        <h1>战斗机制</h1>
        <Heading title="伤害计算" />
        <p>选择下方的攻击与护甲组合。此处仅计算类型倍率与护甲，不含技能免疫、特殊减伤和增益。</p>
        <div className="formula">
          <label>
            原始伤害
            <input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label>
            目标护甲
            <input type="number" value={armor} onChange={(e) => setArmor(e.target.value)} />
          </label>
          <span>
            {attackNames[atk]} × {armorNames[def]}
            <b>{fmt(mult * 100)}%</b>
          </span>
          <span>
            护甲倍率<b>{fmt(factor * 100)}%</b>
          </span>
          <span>
            最终伤害<b className="gold">{fmt(Math.max(0, amount) * mult * factor)}</b>
          </span>
        </div>
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>攻击 / 护甲</th>
                {Object.values(armorNames).map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Object.entries(c.damage).map(([k, v]) => (
                <tr key={k}>
                  <th>{attackNames[k]}</th>
                  {v.map((x, i) => (
                    <td key={i}>
                      <button
                        className={
                          k === atk && defense[i] === def ? 'active' : x > 1 ? 'good' : x < 1 ? 'bad' : ''
                        }
                        onClick={() => {
                          setAtk(k)
                          setDef(defense[i])
                        }}
                      >
                        {fmt(x * 100)}%
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          护甲系数取自 MiscGame.txt，当前为 {c.DefenseArmor}。非负护甲的倍率为 1 / (1 + 系数 ×
          护甲)，负护甲的倍率为 2 − (1 − 系数) 的 |护甲| 次方。
        </p>
        <Heading title="英雄成长">
          <select value={hero} onChange={(e) => pick(e.target.value)}>
            {db.units
              .filter((x) => x.type === '英雄')
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} · {x.id}
                </option>
              ))}
          </select>
        </Heading>
        <p>
          等级成长按累计增量取整。每点力量增加 {c.StrHitPointBonus} 生命，每点智力增加 {c.IntManaBonus}{' '}
          魔法，每点敏捷增加 {c.AgiDefenseBonus} 护甲。
        </p>
        <div className="table">
          <table>
            <thead>
              <tr>
                {headers.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: c.MaxHeroLevel }, (_, i) => {
                const s = statsAt(u, i + 1, c),
                  a = u.attacks[0]
                return (
                  <tr key={i}>
                    {[
                      i + 1,
                      s.str,
                      s.agi,
                      s.int,
                      s.hp,
                      s.manan,
                      fmt(s.def),
                      a ? s.bonus + a.min + ' – ' + (s.bonus + a.max) : '—',
                    ].map((v, j) => (
                      <td key={j}>{v}</td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  )
}

function Converter({ close }) {
  const [mode, choose] = useState('data'),
    [task, set] = useState({ running: false })
  const status = () =>
    fetch('/task')
      .then((r) => r.json())
      .then(set)
  useEffect(() => {
    status()
  }, [])
  useEffect(() => {
    if (task.running) {
      const id = setInterval(status, 1000)
      return () => clearInterval(id)
    }
  }, [task.running])
  async function start() {
    const r = await fetch('/convert/' + mode, { method: 'POST', headers: { 'X-War-Atlas': '1' } })
    set(await r.json())
  }
  return (
    <div className="shade" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <section className="dialog" role="dialog" aria-label="转换工具">
        <div className="row">
          <ArrowLeftRight className="gold" />
          <h2>转换工具</h2>
          <span className="spacer" />
          <button onClick={close}>
            <X />
          </button>
        </div>
        <p>
          从本地 war3.w3mod 与地图目录读取文件，结果写入 library 目录。贴图在查看时自动转换，也可批量生成。
        </p>
        <select value={mode} onChange={(e) => choose(e.target.value)} disabled={task.running}>
          <option value="data">单位、技能与机制 → JSON</option>
          <option value="models">模型、动画与特效 → 兼容 MDX + JSON</option>
          <option value="maps">地图 → JSON + PNG 图层</option>
          <option value="png">全部贴图 → PNG（占用较多磁盘与时间）</option>
          <option value="all">重建全部索引、模型与地图</option>
          <option value="audit">检查资源引用并生成图标</option>
        </select>
        <div className="row">
          <button className="export" disabled={task.running} onClick={start}>
            <RefreshCw size={16} />
            {task.running ? '转换中…' : '开始转换'}
          </button>
          {task.message && <small>{task.message}</small>}
          {!task.running && task.message && <button onClick={() => location.reload()}>刷新页面</button>}
        </div>
        <Heading title="导出数据表" />
        {['units', 'skills', 'models', 'textures', 'maps', 'mechanics'].map((t) => (
          <a key={t} download={t + '.json'} href={'/table/' + t}>
            <FileJson size={17} />
            {tabs[t][0]} <code>{db[t].length?.toLocaleString()}</code>
            <span className="spacer" />
            <Download size={15} />
          </a>
        ))}
        <a download="coverage.json" href="/table/coverage">
          <FileJson size={17} />
          资源检查报告
          <span className="spacer" />
          <Download size={15} />
        </a>
      </section>
    </div>
  )
}
function App() {
  function readHash() {
    const [kind, id] = location.hash.slice(1).split('/')
    const tab = Object.hasOwn(tabs, kind) ? kind : 'units'
    let key
    try {
      key = decodeURIComponent(id || '')
    } catch {}
    return { tab, row: tab === 'mechanics' ? null : db[tab].find((x) => idOf(x) === key) || db[tab][0] }
  }
  const [{ tab, row }, set] = useState(readHash)
  const [favorites, star] = useState(() => JSON.parse(localStorage.warFavorites || '[]'))
  const [mobile, open] = useState(false),
    [tools, modal] = useState(false)
  const visited = useRef({})
  visited.current[tab] = row
  useEffect(() => {
    const hash = () => {
      set(readHash())
      window.scrollTo(0, 0)
    }
    const key = (e) => {
      if (e.key === 'Escape') {
        modal(false)
        open(false)
      }
    }
    window.addEventListener('hashchange', hash)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('hashchange', hash)
      window.removeEventListener('keydown', key)
    }
  }, [])
  function toggle() {
    const key = itemKey(tab, row)
    const next = favorites.includes(key) ? favorites.filter((k) => k !== key) : [...favorites, key]
    star(next)
    localStorage.warFavorites = JSON.stringify(next)
  }
  function go(t, r) {
    location.hash = t + (r ? '/' + encodeURIComponent(idOf(r)) : '')
    open(false)
  }
  return (
    <>
      <header>
        <Logo />
        <nav>
          {Object.entries(tabs).map(([id, [label, Icon]]) => (
            <button
              key={id}
              className={id === tab ? 'active' : ''}
              onClick={() => go(id, visited.current[id])}
            >
              <Icon />
              {label}
            </button>
          ))}
        </nav>
        <span className="spacer" />
        <small className="status">
          <i />
          本地资源
        </small>
        <button className="convert" title="转换工具" onClick={() => modal(true)}>
          <ArrowLeftRight />
          <span>转换工具</span>
        </button>
      </header>
      {tab === 'mechanics' ? (
        <Mechanics />
      ) : (
        <main className={mobile ? 'open' : ''}>
          <button className="mobile listBtn" onClick={() => open(true)}>
            <List />
            {tabs[tab][0]}列表
          </button>
          {mobile && <div className="blocker" onClick={() => open(false)} />}
          <Side
            key={tab}
            tab={tab}
            selected={row}
            go={go}
            favorites={favorites}
            close={() => open(false)}
            mobile={mobile}
          />
          {row ? (
            <Detail
              key={itemKey(tab, row)}
              row={row}
              tab={tab}
              go={go}
              favorites={favorites}
              toggle={toggle}
            />
          ) : (
            <p className="none">没有可用资源</p>
          )}
        </main>
      )}
      {tools && <Converter close={() => modal(false)} />}
    </>
  )
}
fetch('/catalog')
  .then((r) => r.json())
  .then((data) => {
    setup(data)
    createRoot(document.querySelector('#root')).render(<App />)
  })
  .catch((e) => {
    document.querySelector('#root').textContent = '资源库读取失败 · ' + e.message
  })
