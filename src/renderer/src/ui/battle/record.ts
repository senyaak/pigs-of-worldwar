// WHAT THE BATTLE HANDS BACK when it is put away: the verdict, side 0's fallen
// by roster slot, and the promotion points side 0 picked up.

import { handling } from '../../../../lib/game/events'
import type { BattleBus, PigId } from '../../../../lib/game/events'
import type { Pig } from '../../../../lib/game/game'
import { clipForClosing } from '../../../../lib/game/tutorial'
import type { UiCore } from './core'
import { sergeant } from './tutorial'

/** The deaths, the points and the end of the mission, off the bus. `putAway`
 * puts the battle away (./open.ts, `leave`); it is handed in, so that this
 * file loads without the screen. */
export const listenRecord = (core: UiCore, bus: BattleBus, putAway: () => void): void => {
  const { state } = core
  /** The pig, when it is one of side 0's: the player's, in the campaign. */
  const ours = (id: PigId): Pig | undefined => state.game?.players[0]?.pigs.find((p) => p.id === id)
  bus.on(
    handling({
      // **A pig of OURS went down.** Its squad index is its slot in the
      // save's roster — side 0 fields `squad.slice(0, fieldedAt(position))`
      // in roster order — and the ORDER of this list is what `fell` encodes
      // (lib/game/roster.ts). The KILLS are not counted here: they are the
      // engine's scoreboard, read when the battle is put away (./open.ts,
      // `leave`).
      killed: ({ pig }) => {
        const one = ours(pig)
        if (one && !state.fallen.includes(one.index)) state.fallen.push(one.index)
      },
      // **A point counts for the side of the pig that took it.** The exe
      // writes each pig's tally into its own roster slot (0x497A0B) and the
      // debrief adds up team 0's five alone (0x48486F..0x484897,
      // `debrief/notes.md`): a computer pig's is off the map and paid to nobody.
      promotionPoint: ({ pig, id }) => {
        if (ours(pig) && !state.points.includes(id)) state.points.push(id)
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
