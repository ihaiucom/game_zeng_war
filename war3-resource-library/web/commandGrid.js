// Slots are zero-based in a four-column command card. Reserve the return-goods
// slot even when the worker is empty-handed so other actions never move.
export function commandPages(list, worker = false) {
  if (!list.length) return [[]]
  const pinned = list.filter((a) => a.slot != null)
  if (!pinned.length && !worker) {
    return Array.from({ length: Math.ceil(list.length / 12) }, (_, i) => list.slice(i * 12, i * 12 + 12))
  }
  const first = Array(12).fill(null)
  for (const a of pinned) first[a.slot] = a
  const pages = [first]
  let page = first
  for (const action of list) {
    if (action.slot != null) continue
    let index = page.findIndex((v, i) => !v && !(worker && page === first && i === 11))
    if (index < 0) {
      page = Array(12).fill(null)
      if (first[8]?.hot === 'B') page[8] = first[8]
      pages.push(page)
      index = 0
    }
    page[index] = action
  }
  return pages
}
