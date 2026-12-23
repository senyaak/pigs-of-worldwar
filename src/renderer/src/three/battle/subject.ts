// WHO THE CAMERA IS ON when it is not simply the acting pig: the pig the turn's
// end looks at, a shot in the air, the survivors of a mission that is over.
//
// **A body a blow throws is not one of them.** The remake used to hand the
// camera to it (a `[play]` watch, until #720); the exe's camera code has no
// such move. What the exe does with a thrown pig is its follow camera, mode 2,
// taking the pig moving fastest as its second subject
// (`objects/airship-camera.md` § Mode 2 with a marker for its subject,
// 0x4A0250). That is built where the remake raises mode 2 so far, after 51
// SUICIDE, 56 SHOCKWAVE, a strike's bomb, a TNT the clock ran out over, a turn
// the clock ended with empty hands and a blade's hit (three/battle/blastWatch.ts);
// after an ordinary shot the camera rode, whose blast marker raises it too
// (`turns/crate-turn-camera.md` § The blast marker, 0x4357F9..0x435886), it is
// not built yet (#1130, senyaak/pigs-disasm#903).

import type { FlightShot } from '../../../../lib/game/snapshot'
import type { Soldier } from '../squad'
import type { SceneCore } from './core'
import { watchStrike } from './strikeWatch'
import { watchBlast } from './blastWatch'
import { watchCharge } from './chargeWatch'
import { watchVisited } from './passWatch'
import { watch } from './watch'

/**
 * The shot in the air the camera would ride, or null when nothing is flying.
 *
 * Something of the acting pig's is in the air, and the two families answer
 * differently — the whole table is `TRACKS_ITS_SHOT` in three/chase.ts. A
 * GUN asks for mode 1, which stands still and TURNS after the bullet; a
 * THROWN weapon asks for mode 0x0B, whose handler this build has lost and
 * whose row is 3000 straight behind at the flight's own height. Which BULLET
 * is the engine's call (`ridden`, lib/game/bullets.ts `head`): the newest out
 * of a muzzle, and never one of a SUPER GRENADE's fan, whose arm re-seats the
 * camera on none (lib/game/bulletFan.ts). Which LOB is the engine's own call
 * too (`tracked`, lib/game/lobs.ts `head`), because after a cluster bursts the
 * exe re-seats on the VERTICAL bomblet and that one is pushed first — play
 * caught the camera taking the tail instead and parking on the burst:
 * "при разлетании не следует за гранатками… а остаётся на месте взрыва".
 *
 */
export const inFlight = ({ state }: SceneCore): FlightShot | null =>
  state.now.firing?.phase !== 'flight'
    ? null
    : state.now.ridden !== null
      ? (state.now.bullets.find((one) => one.id === state.now.ridden) ?? null)
      : (state.now.lobs.find((one) => one.id === state.now.tracked) ?? null)

/** The camera handed to whoever outranks the acting pig this frame. `active` is
 * none when the acting pig is off the field: with nobody else to watch either,
 * the camera stands where it last stood. */
export const followSubject = (core: SceneCore, active: Soldier | undefined, delta: number): void => {
  const { squad, state } = core
  // **THE PIG THE TURN'S END LOOKS AT has the camera**, dead or badly hurt or
  // reacting to the sergeant, and keeps it until the turn moves on: the pass
  // 0x497760 comes once mode 13's wait is over (`objects/airship-camera.md`,
  // `turns/mode-machine.md` § Mode 13), so it takes it from everything the turn
  // itself put it on. So has each survivor the ending's tour comes to: the
  // exe's END OF GAME hands the camera on every two seconds and asks for the
  // same mode (0x490F70, 0x490F7F; lib/game/battle/ending.ts).
  if (watchVisited(core, active, delta)) return
  // **A STRIKE AIRSHIP has the camera** from the moment it is sent until the
  // turn is handed over: nothing in the turn's wait moves it before then
  // (`objects/airship-camera.md` § When it hands back), so a body its bombs
  // throw does not take it (lib/game/strikeCamera.ts).
  if (!state.now.ending && watchStrike(core, active, delta)) return
  // …and so does the camera a BLAST took, mode 2, after 51 SUICIDE or a blade's hit among others: a body the
  // blast throws is its own to follow (lib/game/blastCamera.ts).
  if (!state.now.ending && watchBlast(core, active, delta)) return
  // …and the TNT the turn's clock ran out over, until it goes off and hands the
  // camera to that same mode 2 (lib/game/chargeCamera.ts).
  if (!state.now.ending && watchCharge(core, active, delta)) return
  // **THE MISSION IS OVER**, and its tour has not handed the camera on yet: the
  // first pig is in the turn's own view, not mode 3 (0x48FB51). Which pig is
  // the engine's to say (lib/game/endOfGame.ts); all this does is point the
  // ordinary chase at it.
  const watched = (state.now.ending ? squad.of(state.now.ending.watching) : undefined) ?? active
  if (watched !== undefined) watch(core, watched, delta)
}
