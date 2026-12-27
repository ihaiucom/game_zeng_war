export {
  create,
  step,
  command,
  roster,
  canRestart,
  canJoin,
  snapshot,
  snapshot as forSeat,
} from '../src/chess/engine.js'
// Only the battle needs 10 Hz. Commands and transitions always broadcast immediately.
export const interval = (w) => (w.stage === 'fight' ? 2 : 20)
