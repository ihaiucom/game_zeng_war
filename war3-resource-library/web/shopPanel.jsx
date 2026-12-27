import { buyItem, customers, itemAction, resale, sellItem, shopOffers, useItem } from './shop.js'
import { ScanEye } from 'lucide-react'

export function Inventory({ w, hero, shop, Icon }) {
  return (
    <div className="hud-inventory" aria-label="物品栏">
      {Array.from({ length: 6 }, (_, i) => {
        const entry = hero.inventory.find((it) => it.slot === i)
        if (!entry)
          return (
            <span key={i} title="空物品栏">
              {i + 1}
            </span>
          )
        const { row, reason, hint } = itemAction(w, hero, entry)
        const price = shop && resale(w, entry)
        const info = [
          row?.name || entry.id,
          row?.description,
          reason || (hint ? '左键后' + hint : '左键使用'),
          price ? '右键出售 · ' + price + ' 金' : '',
        ]
          .filter(Boolean)
          .join('\n')
        return (
          <button
            key={i}
            aria-label={row?.name || entry.id}
            aria-pressed={w.run.aim?.entry === entry}
            title={info}
            onClick={() => useItem(w, hero, entry)}
            onContextMenu={(e) => {
              e.preventDefault()
              if (w.run.aim?.item) w.command(null)
              else if (shop) sellItem(w, shop, hero, entry)
            }}
          >
            <Icon w={w} row={row} />
            {row?.uses > 1 && <b>{entry.charges ?? row.uses}</b>}
          </button>
        )
      })}
    </div>
  )
}
export function ShopCustomer({ w, shop, Icon }) {
  const { nearby, buyer, range } = customers(w, shop)
  return (
    <section className="hud-info">
      <div className="hud-section-title">
        购买英雄<small>范围 {range}</small>
      </div>
      {buyer ? (
        <div className="hud-info-body hud-buyer">
          <div className="hud-choose">
            <Icon w={w} row={buyer.row} />
            <select
              value={buyer.key}
              aria-label="购买英雄"
              onChange={(e) => {
                shop.buyerKey = e.target.value
                e.target.blur()
                w.update()
              }}
            >
              {nearby.map((a) => (
                <option value={a.key} key={a.key}>
                  {a.row.name} · {a.level} 级
                </option>
              ))}
            </select>
            <button title="定位购买英雄" onClick={() => w.focus(buyer)}>
              <ScanEye size={16} />
            </button>
          </div>
          <Inventory w={w} hero={buyer} shop={shop} Icon={Icon} />
          <small>物品栏 · 左键使用，右键出售</small>
        </div>
      ) : (
        <div className="hud-help">请让己方英雄靠近商店</div>
      )}
    </section>
  )
}

export function shopActions(w, shop) {
  return shopOffers(w, shop).map(({ item, buyer, reason, stock, wait }) => {
    const cost = item.gold + ' 金' + (item.wood ? ' · ' + item.wood + ' 木' : '')
    const remaining = '库存 ' + stock.count + '/' + stock.max
    const replenishment = wait > 0 ? ' · ' + wait + ' 秒后补货' : ''
    return {
      name: item.name,
      key: item.id,
      label: '购买' + item.name,
      row: item,
      reason,
      stock: stock.count,
      note: cost,
      info: cost + ' · ' + remaining + replenishment,
      description: item.description,
      run: () => buyItem(w, shop, item.id, buyer?.key),
    }
  })
}
