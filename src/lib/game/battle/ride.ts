// THE JETPACK'S PILOT, seen from the battle: while the jetpack has the acting
// pig — on the pack, or under its canopy — nobody walks it, and what the
// battle keeps of it follows where the jetpack puts it (lib/game/jetpack.ts).

import type { Pig } from '../game'
import { PilotPhase } from '../jetpack'
import { ANIM } from '../locomotion'
import type { BattleCore } from './core'
import { footingAt } from './handover'

/**
 * Bring the battle's own copy of the acting pig — `state.loco`, which is what
 * the scene draws it from — up to where the jetpack has it, and give the pig
 * back to the walk the frame the jetpack lets go.
 *
 * Thrown off a pack that came down, the pig is already in a flight of its own
 * (`fling` from where it was, lib/game/battle/flight.ts) and that is left to
 * run. Down off the canopy — or let go of by a pack the water put out — it
 * stands on its own feet from where it is.
 */
export const syncRider = (core: BattleCore): void => {
  const { game, jetpack, state } = core
  const acting = game.currentPig
  if (jetpack.holds(acting)) {
    state.riding = true
    state.loco.x = acting.position.x
    state.loco.y = acting.position.y
    state.loco.z = acting.position.z
    state.loco.heading = acting.heading
    state.loco.airborne = null
    state.loco.getUp = 0
    return
  }
  if (!state.riding) return
  state.riding = false
  if (state.loco.airborne !== null) return
  state.loco = footingAt(core, acting)
}

/**
 * The jetpack's frame: true while it has the acting pig, and then nothing
 * after it runs — no walk, no hands. The pig is out of the physics for the
 * ride (`[[pig+0x18]+0x44] |= 1`, 0x47C872) and under the parachute force on
 * the canopy, and neither is the walk's to drive.
 */
export const rideBeat = (core: BattleCore, acting: Pig): boolean => {
  const { anim, jetpack } = core
  syncRider(core)
  const pilot = jetpack.state().pilot
  if (pilot === null || pilot.pig !== acting.id) return false
  // What it wears for as long as it lasts: clip 38 on the pack (0x47C89C),
  // clip 82 on the canopy (0x4716C0). Asking for the one already on is free.
  anim.setClip(acting, pilot.phase === PilotPhase.Riding ? ANIM.EJECTED : ANIM.PARACHUTE)
  return true
}
