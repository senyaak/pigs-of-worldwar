// The BATTLE's step off the ENGINE's: what the exe does once a battle step —
// the ambience's routine, a riding sound placed anew — is done here once each
// time the engine has run far enough for another one (docs/facts/time.md).

import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { STEP_SECONDS } from '../../../lib/game/engine'

/** The engine steps at `STEP_SECONDS` and the exe at `FRAME_SECONDS`; both a
 * whole number a second, so the battle step an engine step count reaches is
 * whole arithmetic. */
const ENGINE_RATE = Math.round(1 / STEP_SECONDS)
const EXE_RATE = Math.round(1 / FRAME_SECONDS)

/** How many battle steps `engineSteps` of the engine's come to, 25 a second
 * (`scale/frame-rate.md`, 0x48F02B). */
export const battleSteps = (engineSteps: number): number => Math.floor((engineSteps * EXE_RATE) / ENGINE_RATE)
