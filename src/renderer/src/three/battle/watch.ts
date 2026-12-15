// THE CAMERA ON ONE PIG: which of the rig's views it is watched from, and
// whether its own model is drawn while it is.

import { unseen } from '../../../../lib/game/snapshot'
import { aimRadians } from '../../../../lib/game/aim'
import { barrelCamFor } from '../../../../lib/game/barrelCam'
import { originY } from '../../../../lib/game/body'
import { weaponLayer } from '../../../../lib/game/controls'
import { HandRow } from '../../../../lib/game/handRow'
import { StrikeLook } from '../../../../lib/game/strikeCamera'
import { cutSpot } from '../../../../lib/game/subjectCut'
import { DYING_DRIFT, DYING_DRIFT_MAX, HAND_VIEW } from '../chase'
import type { View } from '../chase'
import type { Soldier } from '../squad'
import type { SceneCore } from './core'
import { drawnAt, drawnStance, pigShot } from './drawn'
import { scopeEye } from './scopeEye'
import { inFlight } from './subject'

/** Camera mode 3's cut: 1000 out in front of the pig, looking at its body. The
 * body is the pig's origin, as the press view takes it (docs/facts/camera.md);
 * lib/game/subjectCut.ts carries the read. */
const cutTo = (core: SceneCore, soldier: Soldier, delta: number | null): void => {
  const stance = drawnStance(core, soldier)
  const body = { x: stance.x, y: -originY(stance.y, soldier.pig.body), z: stance.z }
  // The collision ground, `Map::SampleHeight` (0x4A5140), up-positive.
  const eye = cutSpot(body, stance.heading, (x, z) => -core.query.height(x, z))
  core.chase.seat({ x: eye.x, y: -eye.y, z: eye.z }, { x: body.x, y: -body.y, z: body.z }, delta)
  soldier.node.visible = true
  core.state.lastView = 'cut'
}

/**
 * Camera and marker onto a pig, wherever it happens to be standing — or
 * hanging: a pig still on its canopy is watched from the front, face on,
 * and one mid-swing from the side, which is the original's own camera mode
 * for a hand-to-hand attack and the only thing that uses it (three/chase).
 */
export const watch = (core: SceneCore, soldier: Soldier, delta: number | null): void => {
  const { dropInArt, chase, subject, state } = core
  const acting = soldier.pig.id === state.now.acting
  // THE GUIDED MISSILE is RIDDEN: the fire arm hands the camera the missile
  // in mode 4 (0x47ABF3, `weapons/missiles.md`), the weapon-in-hand chase, on
  // the missile rather than the pig — behind it along its own heading, from
  // whichever of mode 4's two rows the turn left in force, and looking at the
  // missile itself in both (lib/game/handRow.ts, three/chase.ts). A player's
  // missile always gets the blade row: choosing it from the menu put the old
  // weapon away (0x492A6E).
  const missile = state.now.missile
  if (missile && acting) {
    const at = drawnAt(core, 'missile', missile)
    chase.follow(
      { x: at.x, y: at.y, z: at.z, heading: missile.heading, swimming: false },
      at.y,
      0,
      delta,
      state.now.handRow === HandRow.Thrown ? 'rideThrown' : 'rideBlade'
    )
    soldier.node.visible = true
    state.lastView = 'missile'
    return
  }
  // THE HOMING MISSILE is ridden in mode 0x0A: its fire arm hands the camera
  // the missile (0x49EC20, 0x47AFE6, `weapons/missiles.md`), and the handler
  // turns by the projectile's own yaw (0x4A444F) — far back, high and 45°
  // round, looking 1024 ahead of it (lib/game/jetCamera.ts, three/chase.ts).
  const homing = state.now.homing
  if (homing && acting) {
    const at = drawnAt(core, 'homing', homing)
    chase.follow({ x: at.x, y: at.y, z: at.z, heading: homing.heading, swimming: false }, at.y, 0, delta, 'rideJet')
    soldier.node.visible = true
    state.lastView = 'rideJet'
    return
  }
  const bullet = inFlight(core)
  if (bullet && acting) {
    const at = drawnAt(core, `${state.now.ridden !== null ? 'shot' : 'lob'}:${bullet.id}`, bullet)
    const thrown = weaponLayer(pigShot(core, soldier.pig.id)?.holding ?? null) === 'lob'
    if (thrown) chase.pursue(at, Math.atan2(bullet.vx, bullet.vz), delta)
    else chase.watch(at, delta)
    soldier.node.visible = true
    state.lastView = thrown ? 'pursue' : 'watch'
    return
  }
  // A DYING pig is looked in the FACE for the length of its clip — before
  // the aftermath's ride, because the engine keeps the aftermath alive
  // under a death and play wants the face, not the point ("камера на
  // свинью С ЛИЦА"). The rig is the canopy's own face view (three/chase.ts).
  if (soldier.pig.id === subject.dyingWatch) {
    // …and it gets there by mode 3's CUT, which a dying subject takes once
    // (exe: damage/dying-camera.md § The cut, 0x4A1AB9, 0x4A1C7F).
    if (subject.dyingFor === 0) {
      cutTo(core, soldier, delta)
      subject.dyingFor = delta ?? 0
      return
    }
    // …and it BACKS AWAY while it watches — play's rule, the numbers and the
    // reasoning in three/chase.ts (`DYING_DRIFT`).
    subject.dyingFor += delta ?? 0
    chase.follow(
      drawnStance(core, soldier),
      soldier.node.position.y,
      dropInArt.riseOver(soldier.pig.id),
      delta,
      'face',
      0,
      0,
      null,
      Math.min(DYING_DRIFT_MAX, 1 + DYING_DRIFT * subject.dyingFor)
    )
    soldier.node.visible = true
    state.lastView = 'face'
    return
  }
  // A PIG THE TURN'S END LEFT BADLY HURT is looked at from in front: camera
  // mode 3's cut, made again every step for a living subject, so the camera
  // stands 1000 out along its heading and looks at its body (`cutTo`).
  if (soldier.pig.id === state.now.hurtWatch) {
    cutTo(core, soldier, delta)
    return
  }
  // A BODY A BLOW THREW is WATCHED, and the camera does not follow it —
  // it stands where it is and TURNS, the way a man watches a ball. Play,
  // 2026-08-25: "камера на свина при атаке переключается, но она меняет
  // ракурс — а на самом деле должна оставаться на месте и только
  // поворачиваться за свином." That is the exe's own mode 1 to the letter
  // (three/chase.ts, `watch`): no position is written, no spring stepped,
  // the ground floor never consulted. Following it was this repo's first
  // reading of "камера к нему прицепляется" and it was the wrong half of
  // the sentence — the camera attaches its GAZE, not its feet.
  if (subject.flungWatch !== null && soldier.pig.id === subject.flungWatch.pig) {
    chase.watch(drawnStance(core, soldier), delta)
    soldier.node.visible = true
    state.lastView = 'watch'
    return
  }
  // …and so does what the blow left behind. Mode 0 on the crate, which is
  // the ordinary chase rig with something other than a pig in it
  // (0x4661c2).
  if (state.now.aftermath && acting && !subject.sawFling) {
    chase.ride(drawnAt(core, 'aftermath', state.now.aftermath.at), soldier.pig.heading, delta)
    soldier.node.visible = true
    state.lastView = 'ride'
    return
  }
  // THE TARGETING VIEW: 34 HOMING MISSILE in hand, and the camera up over
  // the field where the engine's mode 9 has it (lib/game/homingAim.ts,
  // three/chase.ts `target`).
  if (acting && state.now.target !== null) {
    chase.target(state.now.target, delta)
    // A pig in a shelter or under a disguise is not drawn, here as anywhere.
    const shot = pigShot(core, soldier.pig.id)
    soldier.node.visible = shot === undefined || !unseen(shot)
    state.lastView = 'target'
    return
  }
  // THE PRESS VIEW: fire pressed with a mine, a charge or a hero or scout
  // skill, and the camera low round the acting pig while it acts the skill
  // out — the exe's mode 0x10, on the pig, looking at its body origin
  // (lib/game/pressView.ts says how long, three/chase.ts `press` where).
  // A blast, a death or a body thrown takes the camera off it, above.
  if (acting && state.now.pressing) {
    const stance = drawnStance(core, soldier)
    const shot = pigShot(core, soldier.pig.id)
    chase.press(
      { x: stance.x, y: originY(stance.y, soldier.pig.body), z: stance.z },
      stance.heading,
      shot !== undefined && shot.sheltered,
      delta
    )
    // A pig in a shelter or under a disguise is not drawn, here as anywhere.
    soldier.node.visible = shot === undefined || !unseen(shot)
    state.lastView = 'press'
    return
  }
  // THE BARREL CAM: the aim view held with a pillbox's 45 or 46 is the exe's
  // mode 0x11, not the rifle cam the other guns take (0x492E46,
  // `weapons/fire/barrel-cam.md`): out past the barrel's muzzle, looking the
  // way the barrel points (lib/game/barrelCam.ts, three/chase.ts `barrel`).
  // With no barrel to stand off the exe's handler returns before it moves
  // anything (0x4A3F23), and so does this.
  const sighted = acting && state.now.scoped ? pigShot(core, soldier.pig.id) : undefined
  if (sighted !== undefined && barrelCamFor(sighted.holding)) {
    const hinge = state.now.hinge
    if (hinge !== null) chase.barrel(hinge, drawnStance(core, soldier).heading, state.now.aimAngle, delta)
    // A pig in a shelter is not drawn, here as anywhere.
    soldier.node.visible = !unseen(sighted)
    state.lastView = 'barrel'
    return
  }
  // THE ACTING PIG IS WATCHED IN MODE 4, on the row stamped last — the blade
  // row from the turn's start, the thrown row once a thrown weapon is taken in
  // hand (0x493BB0's own dispatch; `HAND_VIEW`, three/chase.ts). Holding the
  // VIEW key is the TR cam, mode 0x12. **The fire button has nothing to do
  // with either of them**, and a gun changes neither — 0x493BB0 skips it
  // outright, so it is watched from whichever row it found.
  // A pig the JETPACK has — on the pack, or under the canopy it let go into —
  // is watched in mode 0x0A: the fire arm asks for it on the pig (0x47C857)
  // and the let-go asks for nothing else (lib/game/jetCamera.ts). So is the
  // pig 57 SPECIAL OPS's airship lets go: its cargo arm asks for the same
  // mode on it (0x49B1B6..0x49B1C5, lib/game/strikeCamera.ts).
  const pilot = state.now.jetpack.pilot
  const strike = state.now.strike
  const jetting =
    acting &&
    ((pilot !== null && pilot.pig === soldier.pig.id) ||
      (strike !== null && strike.look === StrikeLook.Pig && strike.pig === soldier.pig.id))
  const view: View = jetting
    ? 'jet'
    : pigShot(core, soldier.pig.id)?.underCanopy
    ? 'face'
    : acting && state.now.swinging
      ? 'melee'
      : // The aim view, held, and only for something that shoots — the exe
        // picks mode 0x0E by WEAPON (0x492dfa) and gates it on the same test
        // the melee camera is gated on, which is false through a swing.
        acting && state.now.scoped
        ? 'scope'
        : // …and the VIEW key held over anything else is the TR cam — an
          // empty hand and a blade included, the exe's own last arm
          // (lib/game/sights.ts `sighting`).
          acting && state.now.sighting
          ? 'throw'
          : acting
            ? HAND_VIEW[state.now.handRow]
            : 'chase'
  if (acting) state.lastView = view
  chase.follow(
    drawnStance(core, soldier),
    soldier.node.position.y,
    // Mode 0x0A frames by its own row alone: the canopy over a let-go pilot
    // moves nothing (lib/game/jetCamera.ts).
    view === 'jet' ? 0 : dropInArt.riseOver(soldier.pig.id),
    delta,
    view,
    // The camera looks along the AIM, tremor and all — the picture FOLLOWS the
    // sight, which is what play asked for and what makes it honest.
    aimRadians(state.now.aimAngle),
    0,
    view === 'scope' ? scopeEye(core, soldier) : null
  )
  // The pig's own body is IN the way of its own eye. Hide the acting model
  // while the scope is up — every other pig stays, because those are what
  // is being aimed at.
  soldier.node.visible = view !== 'scope'
  // …**and a pig inside a SHELTER is not drawn at all**, which is the engine's
  // own word rather than a flourish: the exe clears `[pig+0x30]`, the byte its
  // draw loop gates every object on (lib/game/indoors.ts). The camera stays
  // where it is — pointed at the building he is in.
  // …and a DISGUISED one the same way — the decoy stands in for it
  // (lib/game/hide.ts).
  const shot = pigShot(core, soldier.pig.id)
  if (shot !== undefined && unseen(shot)) soldier.node.visible = false
}
