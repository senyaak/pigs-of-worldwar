// THE BEAT AFTER A BLOW: the camera on the spot, and the script step a broken
// thing owes paid once everything it set going has stopped
// (lib/game/aftermath.ts). The turn clock is the hold's, not this beat's
// (lib/game/clockHold.ts).

import { advanceAftermath, SETTLE, SETTLE_KEPT, watchAftermath } from '../aftermath'
import type { Aftermath } from '../aftermath'
import { crateTurnTakesCamera } from '../crateTurn'
import type { Pig } from '../game'
import { isDead } from '../health'
import { ANIM } from '../locomotion'
import { dressBurst, standsInBurst } from './burst'
import type { BattleCore } from './core'
import { flyOn } from './flight'
import { restHands } from './hands'
import { syncRider } from './ride'
import { settling } from './waits'

/**
 * Pay it, once everything the break set going has stopped.
 *
 * ONE THING AT A TIME. The script's next step waits for the thing that
 * triggered it to finish — play's rule for the whole game, "ждёшь конца одной
 * анимации и включаешь другую". `effects.busy()`, not `smoke() === 0`: the
 * break effect's burst does not fire until its third frame, so counting puffs
 * said "finished" on the very frame the dummy broke.
 */
export const payScriptStep = (core: BattleCore): void => {
  const { game, scenery, anim, swings, effects, state } = core
  if (state.pending.length === 0) return
  if (swings.running() || anim.animating(game.currentPig) || effects.busy()) return
  for (const owed of state.pending.splice(0)) scenery.advance(owed.id, owed.y)
}

/**
 * **HOW MUCH QUIET THE WAIT ASKS FOR**, by `[game+0x518]` as it stands on this
 * frame (0x4952BC..0x4952D3, `turns/aftermath.md`): fifteen frames with it up, one
 * with it down.
 *
 * It is UP once the turn is over, whoever ended it, until the next turn (0x48F533):
 * the shot's record, which copies its "watch the hurt" (0x494340); `Game::EndTurn`
 * (0x4944BC), called for a blow on the acting pig (0x467C6B) and for its death of
 * any cause (0x467D4F, 0x47320F); the clock running out inside a blow (0x49004E).
 * All but the death are `spent`.
 *
 * It is DOWN in the turn being played. A shot that keeps the turn copies a 0
 * (`HURT_UNWATCHED`, lib/game/clockHold.ts), and the settle beat, the one thing that
 * opens this wait there, lowers it itself (0x495435..0x495450), a flag left up by
 * the clock run out in a mine's clip included.
 */
const quietAsked = ({ state }: BattleCore, acting: Pig): number =>
  state.spent || isDead(acting) ? SETTLE : SETTLE_KEPT

/** The wait's camera on what moves, once a step. */
const follow = ({ airDrops, corpses, everyone }: BattleCore, aftermath: Aftermath): void => {
  // The pig a crate turn left the chase on: nothing takes it off
  // (lib/game/crateTurn.ts).
  if (aftermath.keeps !== null) {
    const kept = everyone().find((pig) => pig.id === aftermath.keeps)
    if (kept === undefined) console.warn(`aftermathBeat: pig ${aftermath.keeps} is not on the list`)
    else watchAftermath(aftermath, kept.position, `pig:${kept.id}`)
    return
  }
  // Follow the crate down; a spot with nothing coming stays the spot.
  const crate = airDrops.watching()
  if (crate) watchAftermath(aftermath, crate, `crate:${crate.id}`)
  // …and a body through its death: mode 15 watches the dying pig
  // (lib/game/corpses.ts, `watching`).
  const body = corpses.watching()
  if (body) watchAftermath(aftermath, body, `pig:${body.id}`)
}

/**
 * The beat after a blow, while it runs; true while it has the frame.
 *
 * `standing` is the wait there was as this step began. One opened inside the step
 * counts no quiet frame in it: the settle beat only writes the mode
 * (0x495450), and the wait's list is first run by the mode machine's next step
 * (0x47FB35 before 0x47FBD4, `scale/frame-rate.md`).
 */
export const aftermathBeat = (
  core: BattleCore,
  acting: Pig,
  delta: number,
  standing: Aftermath | null = core.state.aftermath
): boolean => {
  const { anim, grenades, swings, airDrops, emit, attack, state } = core
  // …but nothing is answered at all while the blow is being shown.
  if (state.aftermath) {
    state.jumpRequested = false
    // **BUT THE HAND-DETONATOR IS: setting off what is already in the air
    // is the end of the first blow rather than a second one.** Play, of the
    // cluster: "разлётные сами только могут взорваться по времени." The five
    // bomblets are born INSIDE this beat — the canister's own burst is what
    // opens it — and `settling()` counts them, so the wait cannot end while
    // they fly and this line ate every press until the last fuse had run out
    // on its own. The gate is a shot PARKED on the pig, not the beat: the press
    // goes to `[pig+0x16C]` and, with that nil, to the pig's own controls
    // (0x494829, lib/game/lobs.ts `parked`) — which the beat swallows, an
    // AIRBURST's sub-shells still falling or not. `e2e/002/cluster.spec.ts`
    // fails without the gate; `unit/pressNoShotParked.spec.ts` on `thrown()`.
    if (grenades.parked(acting.id)) attack.begin(acting, state.holding)
    else attack.swallow()
    // The world keeps going — the crate has to reach the ground for the wait
    // to end, and the smoke off the thing that broke is what is being
    // watched — but it is the ENGINE's step that moves it, once a step, in
    // this beat as in every other (lib/game/engine.ts `step`). The exe's
    // driver runs the world step once per logic step whatever the mode
    // (`scale/frame-rate.md`, 0x47FBD4), and that walk updates each object
    // once (`objects/inside-update.md`, 0x4A8930). Stepping the effects, the
    // shots, the lobs, the air drops and the numbers here as well ran them
    // at twice their speed for as long as the beat lasted (#281,
    // unit/beatSingleStep.spec.ts).
    // …AND THE BLOW ITSELF. The wait used to freeze the pig and put IDLE on
    // it on the very frame the blow connected, which cut off the animation it
    // was gating everything else on: a bayonet strikes on frames 11-14 of a
    // 36-frame clip. The pig plays out what it was doing INSIDE the wait —
    // that is what the wait is for.
    swings.update(delta, acting)
    // …and if the blow THREW it, the flight is one of the things it plays out.
    // Frozen here, a pig hung in the air for the length of the beat and only
    // then moved, which is what play watched: "сначала взрыв… а потом толчёк."
    flyOn(core, delta)
    // …its weapon in its hand, into the water too.
    restHands(core, acting, delta)
    // …and a JETPACK's pilot still on its canopy when the pack it let go of
    // comes down (lib/game/battle/ride.ts).
    syncRider(core)
    // The shot that caused all this ends here rather than a frame late.
    attack.settled()
    // …and the step it owes, now that everything it was waiting on has had
    // this frame (`payScriptStep` is also called before the branches, for the
    // beats that never get here).
    payScriptStep(core)
    // The world, plus the three things only this wait knows about: the script
    // step it owes, the blow's own animation, and the pig playing it out.
    const held =
      state.aftermath !== standing ||
      state.pending.length > 0 ||
      swings.running() ||
      anim.animating(acting) ||
      settling(core)
    if (advanceAftermath(state.aftermath, delta, held, quietAsked(core, acting))) {
      // The laid mines become the ground before the crate turn is asked
      // (0x4952B7, 0x4952DD), and one the ground refuses goes off first: the
      // wait counts from nought again once it has.
      if (state.spent && core.mines.laid().length > 0) {
        core.mines.bedAll()
        if (core.mines.live() > 0) {
          state.aftermath.quiet = 0
          return true
        }
      }
      // **THE CRATE TURN** (lib/game/crateTurn.ts): once the quiet frames are
      // counted, a crate or a medal a command made is switched on and sent
      // down, and the wait stays (0x4952DD → 0x4661A0). The counter starts
      // again from nought (0x415430), and the descent holds it there until the
      // crate is down (`settling`, `airDrops.falling()`).
      if (core.scenery.crateTurn().length > 0) {
        state.aftermath.quiet = 0
        // The camera takes the crate in this very step: 0x4661A0 makes it the
        // subject in the pass that switches it on (0x4661B9, 0x4661C9), and
        // the chase follows it down through `airDrops.watching()` below —
        // unless the follow camera, mode 2, has the view: then it is refused,
        // and the chase takes the pig that camera has for its subject, or with
        // none the view stops where it stands (0x49EC2B..0x49EC3F,
        // 0x4A0EEB..0x4A0EF0).
        const crate = airDrops.watching()
        const subject = core.blastCamera.subject()
        const kept = subject === null ? undefined : core.everyone().find((pig) => pig.id === subject)
        if (kept !== undefined) {
          core.blastCamera.reset()
          state.aftermath.keeps = kept.id
          watchAftermath(state.aftermath, kept.position, `pig:${kept.id}`)
        } else if (!crateTurnTakesCamera(core.blastCamera.open())) core.blastCamera.freeze()
        else {
          state.aftermath.keeps = null
          // …mode 3 and a camera left with nobody among the views it takes.
          state.visited = null
          core.shotCamera.clear()
          if (crate) watchAftermath(state.aftermath, crate, `crate:${crate.id}`)
        }
        return true
      }
      // **THE CAMERA NEVER GOES BACK TO THE SHOOTER.** The exe's wait is
      // mode 13 itself and goes straight on to the pass over the hurt pigs
      // (0x495316 → 0x494570 → 0x497760), and play remembers no return:
      // "возврата к свинье в оригинале вообще нет". So when the weapon
      // SPENT the turn, the spot stays the camera's through the beat
      // at the end of it — the aftermath is left standing for the view and
      // the next pig's `focus` is what clears it. Only a blow that did NOT
      // end the turn (a mine trodden mid-walk, a training break) hands the
      // camera back, because the same pig is about to be driven again.
      if (!state.spent) {
        state.aftermath = null
        state.spotUnseen = false
        emit({ kind: 'cameraReset' })
      }
    } else {
      follow(core, state.aftermath)
      // Standing about is only what a pig does once it has finished. Asking
      // for a clip is what CANCELS a committed one, so this line
      // unconditionally was the interruption.
      // …unless it is in the AIR, where the flight owns what it wears.
      // …nor while it is MAD: the madness arm moves and dresses it
      // (lib/game/madRun.ts).
      // …nor while its own burst still turns it, whatever it wears
      // (lib/game/battle/burst.ts).
      if (!dressBurst(core, acting) && !swings.swinging() && !anim.animating(acting) && state.loco.airborne === null && !core.madRun.running(acting)) {
        // …and the ACTING pig knocked into the water inside this very wait
        // swims through it: stamping IDLE stood it on the surface for the
        // whole beat (the landing set `loco.swimming`, lib/game/locomotion.ts).
        if (state.loco.swimming) anim.setClip(acting, ANIM.SWIM)
        // …and one whose burst has rounds to come stands as it fired the first.
        else if (!standsInBurst(core, acting)) anim.setClip(acting, ANIM.IDLE)
      }
      return true
    }
  }
  return false
}
