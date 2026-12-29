// THE CAMERA AS THE PREGAME CARD CLOSES on PLAY THIS LEVEL, until the first turn
// begins (`turns/pregame-card.md` § PLAY THIS LEVEL, § The camera with no pig).
//
// - No pig under a canopy: it cuts to the opening pig, which is the ordinary
//   chase's to do, and nothing is held here.
// - A pig under one: it glides onto that pig from the map's middle
//   (lib/game/openingGlide.ts).
// - **The flight was looking at the very pig it is handed: it has none.** The
//   picture stands still from where the build left the camera, the map's middle
//   at height 0, level, facing +x, until the first turn takes it. An exe defect,
//   built as the exe has it (docs/facts/exe-fixes.md).

import { FRAME_SECONDS } from '../../../../lib/game/ballistics'
import { drawnPose, stepOn, steppedFrom } from '../../../../lib/game/cameraSteps'
import type { Stepped } from '../../../../lib/game/cameraSteps'
import type { Pig } from '../../../../lib/game/game'
import { NO_LOOK } from '../../../../lib/game/handLook'
import { BUILT_CAMERA } from '../../../../lib/game/mapFlight'
import { openOpeningGlide, stepOpeningGlide } from '../../../../lib/game/openingGlide'
import type { GlideSubject, OpeningGlide } from '../../../../lib/game/openingGlide'
import type { BattleSnapshot } from '../../../../lib/game/snapshot'
import type { Soldier } from '../squad'
import type { SceneCore } from './core'
import { drawActing, pigShot } from './drawn'
import { bodySpot, flownOver, groundOf } from './survey'

export interface OpeningView {
  /** The glide and the pig it is on, or none: the camera has no pig. */
  glide: { pig: Pig['id']; steps: Stepped<OpeningGlide> } | null
  /** Seconds it has been on screen. */
  shown: number
}

/** A picture is an exe frame; a clock of floats may fall a hair short of one. */
const HAIR = 1e-6

const subjectOf = (core: SceneCore, id: Pig['id']): GlideSubject | null => {
  const pig = pigShot(core, id)
  if (pig === undefined) return null
  return {
    body: bodySpot(pig),
    heading: pig.heading,
    fallen: pig.dead,
    inside: pigShot(core, core.state.now.acting)?.sheltered === true,
    hanging: pig.arriving
  }
}

/** PLAY THIS LEVEL has been taken: whom the camera is handed (0x49695C..0x4969E6)
 * and whether it gets the pig. `card` is the battle as the card last had it. */
export const closeCard = (core: SceneCore, card: BattleSnapshot): void => {
  const { state } = core
  // The flight's pig: a card closed before a picture of it has the first.
  const watched = state.flight?.now.watching ?? flownOver(card)[0]?.id
  state.flight = null
  const hanging = card.pigs.filter((pig) => pig.underCanopy)
  const falling = hanging.find((pig) => pig.id === card.acting) ?? hanging[0]
  const handed = falling?.id ?? card.acting
  // `SetSubject` of the subject it has returns at once, and leaving the flight
  // puts back the subject from before it, none (0x49EC4E, 0x49F86C).
  if (handed === watched) {
    state.opening = { glide: null, shown: 0 }
    return
  }
  const subject = falling === undefined ? null : subjectOf(core, handed)
  if (subject === null) return
  state.opening = {
    glide: { pig: handed, steps: steppedFrom(openOpeningGlide(subject, groundOf(core), NO_LOOK)) },
    shown: 0
  }
}

/** A pause over it is closed: the glide is a cut from here on, and a camera with
 * no pig still has none (0x491F61, 0x49219E). */
export const openingAfterPause = (core: SceneCore): void => {
  const glide = core.state.opening?.glide
  if (!glide) return
  const subject = subjectOf(core, glide.pig)
  if (subject === null) return
  const now = { ...glide.steps.now, held: true }
  stepOpeningGlide(now, subject, groundOf(core))
  glide.steps = steppedFrom(now)
}

/** Put the camera where the opening has it; false once the first turn has taken
 * it, with the cut behind its pig (0x490C50..0x490C83, 0x490D2E..0x490D5A). */
export const watchOpening = (core: SceneCore, active: Soldier | undefined, delta: number): boolean => {
  const { chase, state } = core
  const { opening } = state
  if (opening === null) return false
  // One picture at the least: the turn machine gives the camera back in the next
  // pass (0x490CDB..0x490D5A).
  if (!state.now.dropping && opening.shown + HAIR >= FRAME_SECONDS) {
    state.opening = null
    chase.reset()
    return false
  }
  const { glide } = opening
  if (glide === null) {
    chase.target(BUILT_CAMERA, delta)
    state.lastView = 'rest'
  } else {
    const subject = subjectOf(core, glide.pig)
    if (subject !== null) {
      stepOn(glide.steps, opening.shown === 0 ? 0 : delta / FRAME_SECONDS, (view) =>
        stepOpeningGlide(view, subject, groundOf(core))
      )
    }
    const { held } = glide.steps.now
    chase.target(held ? glide.steps.now : drawnPose(glide.steps), delta)
    state.lastView = held ? 'cut' : 'face'
  }
  opening.shown += delta
  drawActing(core, active)
  return true
}
