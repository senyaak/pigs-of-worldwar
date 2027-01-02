// THE CAMERA ON A PIG A ROUND HAS HIT.
//
// Read in `weapons/fire/hit-camera.md` (the disasm repo), the block
// 0x478970..0x4789B4 of `Pig::HitByProjectile`. Every round that reaches a pig
// makes it the camera's subject, a medic dart's heal included and whatever state
// the pig is in, before the knock; the gun then says which camera that is:
//
// - 6, 7, 8, 11, 12, 17 and 18: mode 3, the cut in front of the pig, made afresh
//   every step while it lives, so the view rides with it as the shove throws it
//   (0x4789AA..0x4789B4; lib/game/passCamera.ts);
// - 9, 10, 13, 14, 45 and 46: mode 2, the follow camera, with the pig hit as its
//   subject (0x478995..0x4789A8; lib/game/blastCamera.ts, `struck`).
//
// The pig hit last has it, and it stays until the turn hands the camera on. A
// pig hit that dies before then backs the cut view off, as one the turn's end
// finds dead does; in a score game it is taken off the field, and the view stops
// where it stood (0x467228..0x46724A).

import type { Pig } from '../game'
import { HAND_LOOK, NO_LOOK } from '../handLook'
import type { Shot } from '../projectile'
import { SKILL } from '../skills'
import type { BattleCore } from './core'

/** The guns whose hit cuts to the pig: kinds 0x0C..0x0F, 0x12, 0x24 and 0x36
 * (0x47897C..0x478993). */
const CUTS_TO_THE_PIG: ReadonlySet<Shot['skill']> = new Set([6, 7, 8, 11, 12, 17, 18])

export interface HitCamera {
  /** A round of `skill` has hit `pig`, its knock still to come. `lying` when it
   * is a corpse the round has met. */
  struck(pig: Pig, skill: Shot['skill'], lying: boolean): void
  /** `pig` is taken off the field to come back later. */
  respawned(pig: Pig): void
}

export const createHitCamera = (core: BattleCore): HitCamera => {
  const { game, blastCamera, shotCamera, state } = core
  return {
    struck(pig, skill, lying) {
      const onThePig = shotCamera.view() === null
      shotCamera.handOver()
      if (!CUTS_TO_THE_PIG.has(skill)) {
        state.visited = null
        blastCamera.struck(pig, game.currentPig)
        return
      }
      blastCamera.reset()
      // With mode 3 up already the new pig is cut to as the knock has it
      // (0x49F753, 0x49EC81), a corpse got up by then like any other.
      if (state.visited === null) {
        state.hitLying = lying ? pig : null
        // Mode 4 is left with its look above the pig only by the RIFLE BURST,
        // while its count runs; once that is over, and for the others from the
        // shot, it is mode 1 that is left, with none.
        state.leftLook = skill === SKILL.RIFLE_BURST && onThePig ? HAND_LOOK : NO_LOOK
      } else if (state.visited !== pig) state.hitLying = null
      state.visited = pig
    },
    respawned(pig) {
      // …the ending's tour too: with no pig it goes on from the list's head.
      if (state.ending?.watching === pig.id) state.ending.watching = null
      if (state.visited !== pig || state.hurtWatch !== null) return
      state.visited = null
      shotCamera.letGo()
    }
  }
}
