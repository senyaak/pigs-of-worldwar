// WHAT THE BATTLE HANDS BACK when it is put away: the verdict, side 0's fallen
// by roster slot, and the promotion points picked up.

import { handling } from '../../../../lib/game/events'
import type { BattleBus } from '../../../../lib/game/events'
import { clipForClosing } from '../../../../lib/game/tutorial'
import type { UiCore } from './core'
import { sergeant } from './tutorial'

/** The deaths, the points and the end of the mission, off the bus. `putAway`
 * puts the battle away (./open.ts, `leave`); it is handed in, so that this
 * file loads without the screen. */
export const listenRecord = (core: UiCore, bus: BattleBus, putAway: () => void): void => {
  const { state } = core
  bus.on(
    handling({
      // **A pig of OURS went down.** Its squad index is its slot in the
      // save's roster — side 0 fields `squad.slice(0, fieldedAt(position))`
      // in roster order — and the ORDER of this list is what `fell` encodes
      // (lib/game/roster.ts). The KILLS are not counted here: they are the
      // engine's scoreboard, read when the battle is put away (./open.ts,
      // `leave`).
      killed: ({ pig }) => {
        const one = state.game?.players[0]?.pigs.find((p) => p.id === pig)
        if (one && !state.fallen.includes(one.index)) state.fallen.push(one.index)
      },
      promotionPoint: ({ id }) => {
        if (!state.points.includes(id)) state.points.push(id)
      },
      // **THE LAST DUMMY IS DOWN.** The sergeant signs off — one of two lines,
      // by how many turns it took (lib/game/tutorial.ts) — over the beat the
      // engine holds the battle in.
      missionOver: ({ won, turns }) => {
        state.verdict = won ? 'won' : 'lost'
        state.endedItself = true
        if (won) sergeant(core, clipForClosing(turns))
      },
      // …and that beat has run out: the battle goes away, exactly as the LEAVE
      // button puts it away (lib/game/endOfGame.ts).
      //
      // NOT on the spot, though. This arrives from inside `engine.update`,
      // which is called from the middle of the scene's own frame — and the
      // rest of that frame still draws the thing `leave` would have disposed.
      // A microtask runs as soon as the frame's stack is empty and before the
      // next one, which is exactly late enough.
      missionEnded: () => queueMicrotask(putAway)
    })
  )
}
