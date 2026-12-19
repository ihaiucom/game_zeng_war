export { create, step, command, snapshot, roster } from '../src/elements/engine.js'
export const defer = (w, cmd) => w.phase === 'battle' && ['move', 'dir', 'lock'].includes(cmd.action)
