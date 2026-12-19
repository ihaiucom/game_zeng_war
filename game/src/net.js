// Automatic retries belong to this tab. A closed tab can be recovered explicitly
// on the same device. Neither the invite URL nor the public roster carries a token.
export class Team {
  constructor(onEvent, game = 'frost', key = 'frostwatch') {
    this.game = game
    this.key = key + '.team.v1'
    this.onEvent = onEvent
    this.retry = 0
    try {
      this.ticket = JSON.parse(sessionStorage.getItem(this.key))
    } catch {}
    this.players = []
  }
  remember(ticket) {
    try {
      if (ticket) localStorage.setItem(this.key, JSON.stringify(ticket))
      else if (this.recent()?.token === this.ticket?.token) localStorage.removeItem(this.key)
    } catch {}
    this.ticket = ticket
    try {
      if (ticket) sessionStorage.setItem(this.key, JSON.stringify(ticket))
      else sessionStorage.removeItem(this.key)
    } catch {}
  }
  recent() {
    try {
      const entry = JSON.parse(localStorage.getItem(this.key))
      if (entry?.kind === 'resume' && /^\d{6}$/.test(entry.code) && /^[a-f0-9]{48}$/.test(entry.token))
        return entry
    } catch {}
  }
  recover() {
    const entry = this.recent()
    if (!entry) return
    this.remember(entry)
    this.connect()
  }
  connect(hello = this.ticket) {
    if (!hello) return
    this.pending = hello
    clearTimeout(this.timer)
    const old = this.socket
    const ws = (this.socket = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/team',
    ))
    old?.close()
    this.onEvent({ kind: 'connecting' })
    let watchdog = setTimeout(() => ws.close(), 6000)
    ws.onopen = () => {
      if (this.socket === ws) ws.send(JSON.stringify({ ...hello, game: this.game }))
    }
    ws.onmessage = (e) => {
      if (this.socket !== ws) return
      const m = JSON.parse(e.data)
      if (m.kind === 'welcome') {
        clearTimeout(watchdog)
        this.pending = null
        this.retry = 0
        this.remember({ kind: 'resume', code: m.code, token: m.token })
        this.seat = m.seat
      }
      if (m.kind === 'players') this.players = m.players
      if (m.fatal) this.leave(false)
      this.onEvent(m)
    }
    ws.onclose = (e) => {
      clearTimeout(watchdog)
      if (this.socket !== ws) return
      if (!this.ticket || e.code === 4001) {
        if (e.code === 4001) this.ticket = null
        this.leave(false)
        this.onEvent({
          kind: 'error',
          message: e.code === 4001 ? '席位已在其他标签页恢复' : '未能连接组队服务',
          fatal: true,
        })
        return
      }
      this.onEvent({ kind: 'retry' })
      this.timer = setTimeout(() => this.connect(), Math.min(8000, 500 * 2 ** this.retry++))
    }
  }
  suspend() {
    clearTimeout(this.timer)
    const ws = this.socket
    this.socket = null
    ws?.close()
  }
  resume() {
    if (!this.socket) this.connect(this.ticket ?? this.pending)
  }
  send(cmd) {
    if (this.socket?.readyState === 1) this.socket.send(JSON.stringify({ kind: 'command', cmd }))
    else this.onEvent({ kind: 'error', message: '正在重连，请稍候' })
  }
  leave(release = true) {
    this.pending = null
    clearTimeout(this.timer)
    if (release && this.socket?.readyState === 1) this.socket.send('{"kind":"leave"}')
    this.socket?.close()
    this.socket = null
    this.remember(null)
    this.players = []
  }
}
