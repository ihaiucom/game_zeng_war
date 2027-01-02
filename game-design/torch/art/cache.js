'use strict'
// HTTP 局域网与 HTTPS 站点共用同一套按文件版本。双击本地入口时保留原路径。
const TorchCache = (() => {
  const versions = JSON.parse(document.getElementById('torch-versions').textContent)
  const build = document.documentElement.dataset.build
  const sizes = JSON.parse(document.getElementById('torch-sizes').textContent)
  const legacyTags = {}
  const legacyHashes = {}
  const versionOf = (file) => versions[file] || legacyHashes[file]
  const networkURL = (file) => versions[file] ? file + '?v=' + versions[file] : file
  const images = new Map()
  const url = (file) => images.get(file) || networkURL(file)
  const budget = 96 * 1024 * 1024
  let database
  let quotaFull = false

  // 大包再存一份到 IndexedDB，保障手机重开或浏览器清理 HTTP 缓存后的复用。
  // 与存档分库，读写失败或空间不足时仍可走普通 HTTP。
  function open() {
    if (database) return database
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('torch.assets:' + new URL('.', location.href).pathname, 1)
      request.onupgradeneeded = () => request.result.createObjectStore('files')
      request.onerror = request.onblocked = () => reject()
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => db.close()
        resolve(db)
      }
    }).catch(() => null)
    return database
  }
  async function read(file, all = false) {
    const db = await open()
    if (!db) return null
    return new Promise((resolve, reject) => {
      const store = db.transaction('files').objectStore('files')
      const request = all ? store.getAll(IDBKeyRange.bound(file, file + '\uffff')) : store.get(file)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  }
  // 只有事务提交后才能计入下载进度。索引和包体总是一起写入或一起回滚。
  async function write(change) {
    const db = await open()
    if (!db) throw Error('storage')
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort = () => {
        if (tx.error?.name === 'QuotaExceededError') quotaFull = true
        reject(tx.error || Error('storage'))
      }
      change(tx.objectStore('files'))
    })
  }

  async function save(file, version, data, bulk = false) {
    if (!bulk && (quotaFull || data.byteLength > budget)) return
    const info = { file, version, bytes: data.size ?? data.byteLength }
    if (data instanceof Blob) info.image = data
    const evicted = []
    await write((store) => {
      // 每次在同一事务内检查模式，多个页面共用缓存时不互相淘汰。
      const mode = store.get('full')
      mode.onsuccess = () => {
        if (!mode.result) {
          if (bulk) return store.transaction.abort()
          const order = store.get('sizes')
          order.onsuccess = () => {
            const fifo = order.result || {}
            delete fifo[file]
            fifo[file] = info.bytes
            let total = Object.values(fifo).reduce((sum, n) => sum + n, 0)
            for (const path of Object.keys(fifo)) {
              if (total <= budget && (!build || versions[path])) continue
              total -= fifo[path]
              store.delete(path)
              store.delete('info:' + path)
              delete fifo[path]
              evicted.push(path)
            }
            store.put(fifo, 'sizes')
          }
        }
        if (!info.image) store.put({ version, data }, file)
        store.put(info, 'info:' + file)
      }
    })
    for (const path of evicted) forget(path)
    remember(info)
  }

  // 按需加载时先解析或解码。预下载的包在首次使用时也执行同样的检查。
  async function load(file, decode, options = {}) {
    const version = versions[file] || (full && legacyHashes[file])
    let timer
    const stored = await Promise.race([
      read(file).catch(() => null),
      new Promise((resolve) => { timer = setTimeout(resolve, 500) }),
    ])
    clearTimeout(timer)
    options.signal?.throwIfAborted?.()
    // 未生成版本表的静态服务通过条件请求核对单个包，304 直接读本机。
    let response, hit = version && version === stored?.version
    if (!version && stored?.version?.includes('"')) {
      response = await fetch(file, {
        ...options, headers: { 'If-None-Match': stored.version }, cache: 'no-store',
      })
      hit = response.status === 304
    }
    if (hit) {
      try {
        return await decode(stored.data)
      } catch {
        response = null
      }
    }
    response ??= await fetch(url(file), {
      ...options,
      cache: hit ? 'reload' : version ? 'force-cache' : 'no-cache',
    })
    if (response.status === 409) check(true)
    if (response.status !== 200) throw Error(file + ' ' + response.status)
    const data = await response.arrayBuffer()
    const value = await decode(data)
    const etag = response.headers.get('ETag')
    const tag = versions[file] || (etag && etag === legacyTags[file] ? legacyHashes[file] : etag)
    if (tag && !options.signal?.aborted) save(file, tag, data).catch(() => {})
    return value
  }

  // 全量下载与按需加载共用一份数据。进度由有效版本的文件索引重建，刷新后只补缺失项。
  const ready = new Set()
  let total = 0, received = 0, full = false, initialized = false
  let preparing, controller, message = '', confirmClear = false, redraw
  const available = location.protocol !== 'file:'
  const cssKey = (file) => '--cached-' + file.slice(4).replace(/[/.]/g, '-')
  function remember({ file, version, bytes, image }) {
    if (!sizes[file] || versionOf(file) !== version || bytes !== sizes[file] || ready.has(file)) return
    ready.add(file)
    received += bytes
    if (image) {
      // Blob 由浏览器托管。这里不解码图片，也不创建 GPU 纹理。
      const src = URL.createObjectURL(image)
      images.set(file, src)
      if (/\/(?:court|lava|moon|frost|storm|icons|spells|chart|\w+-thumb)\./.test(file))
        document.documentElement.style.setProperty(cssKey(file), 'url("' + src + '")')
    }
    schedule()
  }
  function forget(file) {
    if (ready.delete(file)) received -= sizes[file]
    if (images.has(file)) {
      document.documentElement.style.removeProperty(cssKey(file))
      URL.revokeObjectURL(images.get(file))
      images.delete(file)
    }
  }
  async function inspect() {
    if (!await open()) throw Error('storage')
    if (!build && !Object.keys(sizes).length) {
      const response = await fetch('art/local-list.js', { cache: 'no-cache' })
      if (!response.ok) throw Error('inventory')
      for (const [name, [bytes, tag, hash]] of Object.entries(await response.json())) {
        if (!/^art\/[\w/-]+\.(flac|webp|svg|js)$/.test(name)) throw Error('inventory')
        sizes[name] = bytes
        legacyTags[name] = tag
        legacyHashes[name] = hash
      }
    }
    total = Object.values(sizes).reduce((a, b) => a + b, 0)
    if (!total) throw Error('inventory')
    full = !!await read('full')
    const index = await read('info:', true)
    for (const info of index) remember(info)
    initialized = true
  }
  function prepare() {
    if (preparing) return preparing
    message = ''
    preparing = inspect().catch((error) => {
      preparing = null
      message = error.message === 'storage' ? '浏览器未开放本地存储，仍可按需游玩' : '无法读取资源清单，请检查网络后重试'
    }).finally(paint)
    return preparing
  }

  // 旧版只记录文件大小。首次切换全缓存时，按文件核对已有包，不重复下载。
  async function download(file, signal, previous) {
    const version = versionOf(file)
    if (previous?.[file] === sizes[file]) {
      const old = await read(file)
      if (old && (old.version === version || old.version === legacyTags[file]) && old.data?.byteLength === sizes[file]) {
        await save(file, version, old.data, true)
        return
      }
    }
    let data
    for (let attempt = 0; attempt < 2; attempt++) {
      if (signal.aborted) return
      const request = new AbortController()
      const abort = () => request.abort()
      signal.addEventListener('abort', abort)
      const timer = setTimeout(abort, 45000)
      try {
        const response = await fetch(networkURL(file), {
          signal: request.signal, priority: 'low', cache: attempt ? 'reload' : build ? 'force-cache' : 'no-cache',
        })
        if (response.status === 409) throw Error('changed')
        if (response.status !== 200) throw Error('network')
        const etag = response.headers.get('ETag')
        if ((!build && etag !== legacyTags[file]) || (build && /^W\/"[a-f0-9]{20}"$/.test(etag) && etag !== 'W/"' + version + '"'))
          throw Error('changed')
        data = /\.(webp|svg)$/.test(file) ? await response.blob() : await response.arrayBuffer()
        if ((data.size ?? data.byteLength) !== sizes[file]) throw Error('network')
        break
      } catch (error) {
        if (signal.aborted) return
        if (error.message === 'changed' || attempt) throw error
        await new Promise((resolve) => setTimeout(resolve, 800))
      } finally {
        clearTimeout(timer)
        signal.removeEventListener('abort', abort)
      }
    }
    if (!signal.aborted) await save(file, version, data, true)
  }
  async function start() {
    if (controller || !initialized || received === total) return
    confirmClear = quotaFull = false
    controller = new AbortController()
    const { signal } = controller
    message = ''
    paint()
    try {
      const previous = await read('sizes')
      await write((store) => {
        store.put(true, 'full')
        const keys = store.getAllKeys(IDBKeyRange.bound('art/', 'art/\uffff'))
        keys.onsuccess = () => {
          for (const file of keys.result) if (!sizes[file]) store.delete(file)
        }
        const meta = store.getAllKeys(IDBKeyRange.bound('info:', 'info:\uffff'))
        meta.onsuccess = () => {
          for (const key of meta.result) if (!sizes[key.slice(5)]) store.delete(key)
        }
      })
      full = true
      const files = Object.keys(sizes).filter((file) => !ready.has(file))
      let cursor = 0
      async function worker() {
        while (!signal.aborted && cursor < files.length) {
          const file = files[cursor++]
          if (!ready.has(file)) await download(file, signal, previous)
        }
      }
      await Promise.all([worker(), worker(), worker()])
    } catch (error) {
      if (!signal.aborted) {
        controller.abort()
        if (error?.message === 'changed') {
          message = '资源版本已变化，请刷新游戏后继续'
          check(true)
        } else if (quotaFull || error?.name === 'QuotaExceededError') {
          message = '存储空间不足，请腾出空间后继续'
        } else message = '下载中断，已保留进度，请重试'
      }
    } finally {
      controller = null
      paint()
    }
  }
  async function clear() {
    if (controller) return
    try {
      await write((store) => store.clear())
      for (const file of ready) forget(file)
      full = quotaFull = false
      message = ''
    } catch {
      message = '清理失败，请稍后重试'
    }
    confirmClear = false
    paint()
  }

  const mb = (bytes) => (bytes / 1e6).toFixed(1)
  const remaining = (bytes) => bytes < 100000 ? Math.ceil(bytes / 1000) + ' KB' : mb(bytes) + ' MB'
  const card = () => available ? `<section id="cacheCard" aria-label="游戏资源缓存">
    <div class="cache-title"><b>资源缓存</b><span id="cacheAmount"></span></div>
    <progress id="cacheBar" aria-label="资源下载进度"></progress>
    <div class="cache-foot"><span id="cacheStatus" role="status">正在核对资源…</span>
    <button type="button" data-do="cache:run" class="action green" disabled>一键全下载</button></div>
    <div class="cache-clean" hidden><button type="button" data-do="cache:clear">清除全量缓存</button>
    <button type="button" data-do="cache:cancel" hidden>取消</button></div>
  </section>` : ''
  function schedule() {
    if (initialized && !redraw) redraw = setTimeout(paint, 160)
  }
  function paint() {
    clearTimeout(redraw)
    redraw = null
    const el = document.getElementById('cacheCard')
    const percent = total ? Math.floor(received / total * 100) : 0
    const launch = document.getElementById('downloadLabel')
    if (launch) launch.textContent = controller ? percent + '%' : '资源'
    if (!el) return
    const done = initialized && received === total
    const button = el.querySelector('[data-do="cache:run"]')
    const clean = el.querySelector('.cache-clean')
    const bar = el.querySelector('progress')
    const status = el.querySelector('#cacheStatus')
    if (initialized) {
      bar.max = total
      bar.value = received
      el.querySelector('#cacheAmount').textContent = mb(received) + ' / ' + mb(total) + ' MB'
    }
    status.textContent = message || (!initialized ? '正在核对资源…'
      : done ? '全部 ' + ready.size + ' 个资源已缓存'
      : controller ? '正在下载 · ' + percent + '%'
      : full ? '待下载 ' + remaining(total - received)
      : '按需加载 · 建议用 Wi-Fi')
    button.disabled = done || (!initialized && !message) || confirmClear
    button.textContent = done ? '已完成' : controller ? '暂停下载' : message ? '重试' : full ? '继续下载' : '一键全下载'
    clean.hidden = !full || !!controller
    clean.firstElementChild.textContent = confirmClear ? '确认清除并恢复按需加载' : '清除全量缓存'
    clean.lastElementChild.hidden = !confirmClear
  }
  function mount() {
    confirmClear = false
    if (document.getElementById('cacheCard') && !initialized) prepare()
    paint()
  }
  function action(key) {
    if (key === 'run') {
      if (!initialized) return prepare()
      if (controller) controller.abort()
      else start()
    } else if (key === 'clear' && confirmClear) return clear()
    else confirmClear = key === 'clear'
    paint()
  }
  // 首帧使用本地贴图。存储被浏览器阻塞时不延误进入游戏。
  const restore = available ? Promise.race([
    read('full').then((enabled) => enabled && prepare()).catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 900)),
  ]) : Promise.resolve()

  let next, checking = false, lastCheck = 0
  async function check(force = false) {
    if (!build || next || checking || document.hidden || (!force && Date.now() - lastCheck < 60000)) return
    checking = true
    lastCheck = Date.now()
    try {
      const response = await fetch('version.json', { cache: 'no-cache' })
      if (!response.ok) return
      const info = await response.json()
      if (/^[a-f0-9]{20}$/.test(info.build) && info.build !== build) {
        next = info.build
        document.getElementById('updateGame').hidden = false
      }
    } catch {
      // 临时断网不影响正在进行的远征。
    } finally {
      checking = false
    }
  }
  function refresh() {
    if (!next || mode !== 'prep') return
    Adventure.save()
    const entry = new URL(location.href)
    entry.searchParams.set('build', next)
    location.replace(entry)
  }
  addEventListener('pageshow', (event) => {
    if (event.persisted || location.protocol === 'https:') check(true)
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) check()
  })
  return { url, load, check, refresh, available, card, mount, action, restore }
})()
