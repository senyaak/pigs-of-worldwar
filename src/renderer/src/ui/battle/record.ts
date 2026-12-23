// WHAT THE BATTLE HANDS BACK when it is put away: the verdict and side 0's
// fallen by roster slot. Side 0's medal tallies are read off its pigs as the
// battle is put away (./open.ts, `leave`; lib/game/medalTally.ts).

import { handling } from '../../../../lib/game/events'
import type { BattleBus, PigId } from '../../../../lib/game/events'
import type { Pig } from '../../../../lib/game/game'
import { clipForClosing } from '../../../../lib/game/tutorial'
import type { UiCore } from './core'
import { sergeant } from './tutorial'

/** The deaths and the end of the mission, off the bus. `putAway`
 * puts the battle away (./open.ts, `leave`); it is handed in, so that this
 * file loads without the screen; and so is `another`, which puts it away for a
 * new level (./open.ts, `generateAnother`). */
export const listenRecord = (core: UiCore, bus: BattleBus, putAway: () => void, another: () => void): void => {
  const { state } = core
  /** The pig, when it is one of side 0's: the player's, in the campaign. */
  const ours = (id: PigId): Pig | undefined => state.game?.players[0]?.pigs.find((p) => p.id === id)
  /**
   * **A pig of OURS went down.** Its squad index is its slot in the save's
   * roster — side 0 fields `squad.slice(0, fieldedAt(position))` in roster
   * order — and the ORDER of this list is what `fell` encodes
   * (lib/game/roster.ts). The KILLS are not counted here: they are the
   * engine's scoreboard, read when the battle is put away (./open.ts, `leave`).
   */
  const down = ({ pig }: { pig: PigId }): void => {
    const one = ours(pig)
    if (one && !state.fallen.includes(one.index)) state.fallen.push(one.index)
  }
  bus.on(
    handling({
      killed: down,
      // …and one taken off the field gets its order of death too: 51 SUICIDE's
      // arm copies the team's count onto the pig and puts it up (0x47CC8A,
      // `weapons/suicide.md`), as the death kind 4 does (0x46830C).
      pigRemoved: down,
      // **THE LAST DUMMY IS DOWN.** The sergeant signs off — one of two lines,
      // by how many turns it took (lib/game/tutorial.ts) — over the beat the
      // engine holds the battle in.
      missionOver: ({ won, end, turns }) => {
        state.verdict = won ? 'won' : 'lost'
        state.ended = end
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
      missionEnded: () => queueMicrotask(putAway),
      // …and GENERATE ANOTHER's, from inside the frame's reading of the keys.
      generateAnother: () => queueMicrotask(another)
    })
  )
}
