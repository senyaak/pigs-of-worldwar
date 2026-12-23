// EVERYTHING THE FRAME LOOKS LIKE, read back off the battle once it has run.

import { unseen } from '../../../../lib/game/snapshot'
import { lobOf } from '../../../../lib/game/grenade'
import { weaponModelName } from '../../../../lib/game/weapons'
import { magnifiedFieldOfView } from '../fieldOfView'
import type { SceneCore } from './core'
import { drawnAt, pigShot, stanceAt } from './drawn'
import { followSubject } from './subject'
import { survey } from './survey'

/**
 * Everything the frame LOOKS like, read back off the battle once it has run.
 *
 * Every branch the engine takes — the drop, the beat after a blow, an
 * ordinary frame — ends up watching the SAME pig, the acting one, so the
 * camera is placed once here rather than at each of the engine's own exits.
 */
export const show = (core: SceneCore, delta: number): void => {
  const {
    host,
    query,
    sounds,
    squad,
    dropInArt,
    marker,
    chase,
    engine,
    weapons,
    openFov,
    state
  } = core
  const arriving = state.now.pigs.filter((one) => one.arriving)
  // The pigs coming down: each where its own descent has got to. Silently —
  // the opening's canopies open with no sound (lib/game/dropIn.ts).
  dropInArt.draw(arriving, (one) => drawnAt(core, `drop:${one.id}`, one))
  // …and the turn clock's tick over its last fifteen seconds
  // (audio/clockTick.ts).
  sounds.clockTick(state.now.clockTick)
  // …and a GAS canister streaming, poison or freeze: the hiss runs while one
  // is live and a doused one (fuse −1) has gone quiet (lib/game/gas.ts).
  sounds.gasHissing(
    state.now.lobs.filter((one) => lobOf(one.skill)?.gas !== undefined && one.fuse >= 0).map((one) => one.id)
  )
  // …and the battle's own steps, which is what places the sounds that move
  // again (audio/ears.ts) and what the war beyond the map's edge counts, that
  // nothing on the field causes and so nothing announces (audio/ambience.ts).
  // They hold while the battle does — and run on through the end of the
  // game's beat, as the exe's mode 2 does.
  sounds.stepped(state.now.step)
  // The acting pig's body — none once the pig is off the field with its turn
  // still running, a removed one's (lib/game/health.ts, `remove`) or a dead
  // one's whose dying has played out. Everything else goes on being drawn.
  const active = squad.of(state.now.acting)
  if (active === undefined) marker.hide()
  // The acting pig stands where the locomotion state says, through the START OF
  // TURN card too: a wall may throw it from under that (lib/game/battle/flight.ts,
  // `wallAtTurnStart`). One still on its canopy is the drop's to draw — and one
  // thrown off another as it came down is in a flight again, while the rest of
  // the drop goes on.
  const placed = !state.now.dropping || state.now.loco.airborne !== null
  if (active !== undefined && placed && !state.now.over && pigShot(core, active.pig.id)?.arriving !== true) {
    // BETWEEN the last two steps. The rules move in fixed quanta and the
    // screen does not, so what is drawn is the pig partway from where it
    // stood to where it now stands (lib/game/engine.ts, STEP_SECONDS). The
    // pig itself is not moved by this — `place` draws (three/squad.ts).
    const at = stanceAt(core, engine.alpha())
    active.place(at.x, at.y, at.z, at.heading)
    marker.moveTo(at.x, query.height(at.x, at.z), at.z)
  }
  if (!state.now.dropping && !state.now.starting && !state.now.over) {
    // The camera stops holding the moment the player drives (three/chase.ts).
    chase.hold(
      state.now.loco.airborne?.bouncing === true || state.now.loco.airborne?.ejected === true,
      state.now.driving,
      delta
    )
    sounds.follow(state.now.loco, state.now.loco.swimming)
    // The model is not in the hand until the getting-it-out clip has run.
    for (const soldier of squad.members) {
      const reaching = soldier === active && state.now.readying > 0
      const held = pigShot(core, soldier.pig.id)?.holding ?? null
      weapons.show(soldier.mesh, reaching ? null : weaponModelName(held))
    }
  }
  // **THE MISSION IS OVER: EVERY PIG PUTS ITS WEAPON DOWN.** Play: "анимация
  // победы играется в позе вытащенного оружия — все оружия надо убрать у всех
  // свинов." The engine empties the hands (lib/game/battle.ts), but the block
  // above that takes the model off the arm does not run once the battle is in
  // its ending — so the mesh stayed where it was.
  if (state.now.ending) {
    for (const soldier of squad.members) weapons.show(soldier.mesh, null)
  }
  // …and every pig in a building — or under a DISGUISE — is gone from the
  // picture, acting or not. The other direction matters too: this loop
  // only ever CLEARED visibility, and the sole writer of true was the
  // watch, for the acting pig — so a pig that shed its disguise while not
  // acting stayed invisible for good. The snapshot's word is written both
  // ways now, with the acting pig left to the watch (the scope view hides
  // it deliberately).
  for (const soldier of squad.members) {
    const shot = pigShot(core, soldier.pig.id)
    if (!shot) continue
    if (unseen(shot)) soldier.node.visible = false
    else if (soldier.pig.id !== state.now.acting) soldier.node.visible = true
  }
  // EVERY pig that is not being drawn by somebody else follows its own
  // body. This loop was corpses-only — "nothing else places a pig that is
  // not acting" — and that line WAS the bug play hunted across a whole
  // session: a blast throws a LIVING non-acting pig 1700 units in the
  // engine (the tumbles write its position every step), the bounce clip
  // plays, and the mesh stood where the squad was built — "он на месте
  // катился". The engine's word on where a body is is this snapshot, for
  // the living exactly as for the dead. Two exceptions keep their own
  // painters: the interpolated acting placement above (alpha between
  // steps), and a pig still on its parachute, which the drop draws.
  for (const one of state.now.pigs) {
    if (one.arriving) continue
    if (one.id === state.now.acting && !one.dead) continue
    squad.of(one.id)?.place(one.x, one.y, one.z, one.heading)
  }
  // A magnified view really is magnified: the library's focal grows by its
  // live zoom over 15, and the engine glides that as the library does
  // (lib/game/zoom.ts, three/fieldOfView.ts).
  const magnified = magnifiedFieldOfView(openFov, state.now.magnify)
  if (Math.abs(host.camera.fov - magnified) > 1e-4) {
    host.camera.fov = magnified
    host.camera.updateProjectionMatrix()
  }
  // Under the PREGAME CARD the camera is on nobody's pig but flies as the
  // pause's does (`SetMode(7, 0)`, 0x496C47), and the acting pig is drawn as any.
  if (state.now.pregame === null) {
    followSubject(core, active, delta)
    return
  }
  const shot = active === undefined ? undefined : pigShot(core, active.pig.id)
  if (active !== undefined && shot !== undefined) active.node.visible = !unseen(shot)
  survey(core, delta)
}
