export { create, step, command, snapshot, roster, canRestart } from '../src/elements/engine.js'
export const defer = (w, cmd) => w.phase === 'battle' && ['move', 'dir', 'lock'].includes(cmd.action)
