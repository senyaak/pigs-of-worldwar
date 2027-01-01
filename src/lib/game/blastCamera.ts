// CAMERA MODE 2 IN THE BATTLE: what puts it up, what it reads of the field
// each frame, and the keys that turn it by hand (lib/game/blastView.ts is the
// handler itself).
//
// Read in `weapons/fire/follow-camera.md` and `weapons/suicide.md` (the
// disasm repo):
//
// - 51 SUICIDE's arm, at the end of its clip, hands the camera the blast's
//   effect (0x49EC20 at 0x47CC4D), asks for mode 2 (0x49F740 at 0x47CC67)
//   and sets the probe's reach to 4000 (0x49F6D0 at 0x47CC77). The camera then
//   stands where the press view, mode 0x10, left it: close and low behind
//   the pig, looking at it (lib/game/pressCamera.ts, lib/game/pressView.ts);
// - 56 SHOCKWAVE's arm asks for mode 2 (0x49F740 at 0x47CD26) from the same
//   press view and hands the camera nothing, so its subject stays the acting
//   pig, which the burst leaves standing, and the probe's reach stays row 2's
//   (`weapons/fire/shockwave-camera.md`);
// - a strike airship's bomb the camera rode, at its burst or the end of its
//   sink, hands the camera a marker where it ended (0x49EC20 at 0x434212,
//   0x435878) and asks for mode 2 (0x49F740 at 0x434221, 0x435886)
//   (`objects/airship-camera.md` § The burst, § When the third bomb comes
//   down on water). The camera then stands where mode 1 left it, at the
//   strike's seat, turned on the bomb (lib/game/strikeCamera.ts);
// - a TNT the camera was on as the clock ran out, ended, hands it on the same
//   way (0x4357F9..0x435886, lib/game/chargeCamera.ts), and a turn the clock
//   ends with nothing in the pig's hand asks for mode 2 on the pig
//   (0x49445E, lib/game/battle/runOut.ts). Both start from where the SCREEN's
//   camera stands, which the battle is told (`setLens`);
// - a blade's hit asks for mode 2 on the pig struck, dead or alive, unless mode 2
//   has the camera already (0x4760A2..0x4760BB, lib/game/strikes.ts), from there too;
// - a shot the camera rode asks for it on a marker as it ends, and a MADNESS
//   canister on the last pig it caught (lib/game/shotCamera.ts);
// - some guns' hits ask for it on the pig hit (0x478995..0x4789A8,
//   lib/game/battle/hitCamera.ts);
// - the camera is updated once a frame after the frame's steps (0x49FEA0 at
//   0x47FC3E), the battle clock running in hundredths
//   (`scale/frame-rate.md` § The battle clock);
// - the sights input 0x495690 runs while the aim-view key is held in the
//   turn's end wait (0x495275, 0x495375), before the camera's update, and in
//   camera mode 2 its arm 0x49647C turns and tilts the view by hand.
//
// The camera is the battle's, so it is stepped here one exe frame at a time,
// `FRAME_SECONDS`, like the targeting view (lib/game/homingAim.ts), and the
// renderer puts its lens where this one stands (three/chase.ts, `target`).
//
// What the remake's world gives for what the picker reads of a pig's body
// (§ The picker): a body on the physics' awake list is a pig in flight
// (`aloft`, the remake's only moving bodies — lib/game/tumble.ts); how far
// it moved in the last step is its body's move over the last camera frame;
// its speed is its flight's velocity, a frame; state 8 is `gone`; state 2 is
// walking home (lib/game/walkHome.ts).
//
// Pure, game space (Y-down), like the rest of lib/game; the view's own frame
// is height-up, and the two meet here.

import { FRAME_SECONDS } from './ballistics'
import {
  BURST_SLOTS,
  EMPTY_SLOTS,
  HIT_SLOTS,
  lookByHand,
  openBlastView,
  POP_SLOTS,
  ROW_REACH,
  stepBlastView,
  SubjectKind,
  SUICIDE_REACH
} from './blastView'
import type { BlastPig, BlastView, LatchSlots } from './blastView'
import { originY } from './body'
import type { Throw } from './cameraShake'
import type { Pig } from './game'
import type { TargetPose } from './homingAim'
import type { Point } from './pose'
import { pressEase, pressLook, pressSpot } from './pressCamera'
import type { GroundAt, PressCut, Spot } from './pressCamera'
import { pressHoldSeconds } from './pressView'
import { SKILL } from './skills'
import type { StickBytes } from './stick'
import { yawOfHeading } from './targeting'
import { BLADE_REST, bearingPitch, ftol, restingCamera } from './targetView'
import type { Velocity } from './tumble'

/** The battle clock's hundredths in one exe frame (`[0x520878]`, real time in
 * hundredths, `scale/frame-rate.md`; a frame is `FRAME_SECONDS`). */
export const CLOCK_TICK = Math.round(FRAME_SECONDS * 100)

export interface BlastCameraWorld {
  /** Every pig, in the order the exe's list holds them (`[0x51EE18]`). */
  pigs(): readonly Pig[]
  /** The collision ground under a point, Y-down (`Map::SampleHeight`
   * 0x4A5140, what the handler and its probe sample). */
  height(x: number, z: number): number
  /** The visible surface, Y-down — what the press view stands off
   * (three/chase.ts, `press`). */
  surface(x: number, z: number): number
  /** Whether this pig is in flight: its body on the awake list. */
  aloft(pig: Pig): boolean
  /** Its flight's velocity, a second (lib/game/battle/flight.ts `motionOf`). */
  motion(pig: Pig): Velocity
  /** Whether it is walking home from past the edge (lib/game/walkHome.ts). */
  walkingHome(pig: Pig): boolean
  /** Whether it is inside a building or vehicle: the press view keeps twice
   * the distance then (lib/game/rowDistance.ts). */
  inside(pig: Pig): boolean
  /** Where a pause's end cut the acting pig's press view to, or null when none
   * did (lib/game/battle/cameraBack.ts). */
  pressCut(): PressCut | null
}

/** The keys as the sights input reads them, this step. */
export interface BlastLook {
  /** The aim-view key (input bits 0x100 / 0x1000, 0x495275). */
  sighting: boolean
  /** The walk keys: +1 forward is UP (bit 1), −1 back DOWN (bit 2)… */
  walk: number
  /** …the turn keys: −1 LEFT (bit 4), +1 RIGHT (bit 8)… */
  turn: number
  /** …and whether any of the four is down, a pair that cancels included. */
  walkKeys: boolean
  /** The stick's bytes this pass (lib/game/stick.ts). */
  stick: StickBytes
}

export interface BlastCamera {
  /** 51 SUICIDE's arm: the camera on the blast in mode 2, from where the
   * press view on `pig` stands (0x47CC4D..0x47CC77). */
  blast(pig: Pig): void
  /** 56 SHOCKWAVE's arm: mode 2 from where the press view on `pig` stands,
   * with `pig`, still on its feet, for its subject (0x47CD26). */
  stand(pig: Pig): void
  /** A strike's bomb ended with the camera on it: a marker where it ended,
   * and mode 2, from a camera standing at `eye` and turned on `at` (game
   * space, Y-down) as mode 1 left it (0x434212..0x434221,
   * 0x435878..0x435886). */
  marker(eye: Point, at: Point): void
  /** Where the screen's camera stands and looks, told once a picture: the
   * chase is the renderer's own (three/chase.ts), and the two below go on from
   * it. It is a place to draw from and nothing the battle reads: each machine
   * has its own. A battle with no screen never tells it, and they start from
   * behind the pig, where a turn is watched from. */
  setLens(pose: TargetPose): void
  /** A blast's shake has thrown the camera by `by`, height up, with mode 2 up, frozen
   * or not: the handler goes on from the camera's own place (0x4A1330, 0x49FFFA).
   * Like the lens it is this screen's alone, and no rule reads where the view stands. */
  jolt(by: Throw): void
  /** The charge `pig` laid ended with the camera on it: a marker at its place
   * and mode 2, from where the camera stands (0x4357F9..0x435886): `cut` when
   * a pause's end put it there (lib/game/chargeCamera.ts). The entry drops the
   * marker (0x4A1452..0x4A145F), so it holds there. */
  burst(pig: Pig, cut: PressCut | null): void
  /** `Game::EndTurn`: mode 2 on `pig`, who is the subject already, from where
   * the camera stands (0x49445E). The view turns onto the middle of its box. A
   * blade's hit asks the same of the pig it struck (0x4760A2..0x4760BB). */
  follow(pig: Pig): void
  /** A MADNESS canister's end, popped or sunk: mode 2 on `pig`, the last it
   * caught, from where the ride left the camera (0x432D22, 0x437D82). The view
   * starts to turn at once, whatever it looked at (`weapons/madness-camera.md`
   * § The opening pass), unless a pig in the air or walking home more than 7009
   * away on the flat is followed first: then only when it looks more than 300 of
   * yaw or 150 of pitch off that one (`weapons/fire/follow-latch-cells.md`,
   * 0x4A1578, 0x4A185B, 0x4A1871). */
  maddened(pig: Pig): void
  /** A round of a gun that asks for no cut has hit `pig` (0x478970..0x4789B4,
   * `weapons/fire/hit-camera.md`): mode 2 with it as the subject, from where
   * the camera stands behind `shooter`. With mode 2 up already the follow and
   * the subject both go to it, and nothing else changes (0x49EC45, 0x49EC4B). */
  struck(pig: Pig, shooter: Pig): void
  /** The pig that is mode 2's subject, or null: none, the hand has dropped it,
   * or the view stands frozen. */
  subject(): Pig['id'] | null
  /** One battle step: a whole exe frame at a time, the hand first, then the
   * handler. */
  update(delta: number, look: BlastLook): void
  /**
   * The crate turn asked for the chase on a crate it may not have
   * (lib/game/crateTurn.ts): `SetSubject` refuses it in mode 2
   * (0x49EC2B..0x49EC3F), `SetMode(0, 0)` finds no subject to copy
   * (0x49FCF8..0x49FD86), and mode 0's handler with none writes nothing
   * (0x4A0EEB..0x4A0EF0). So the view stops dead where it stands, the hand
   * no longer turns it, and it stays so until `reset`
   * (`turns/crate-turn-camera.md` § The crate turn, 0x4661A0).
   */
  freeze(): void
  /** Whether mode 2 has the camera — or the view it left, frozen. */
  open(): boolean
  /** Where its camera stands and looks, or null when it is not up. */
  pose(): TargetPose | null
  /** The turn handed over, or a warp: the turn's camera takes over. */
  reset(): void
}

/** A pig's body as the camera reads it: its origin (lib/game/body.ts), height
 * up. */
const bodyOf = (pig: Pig): Spot => ({ x: pig.position.x, y: -originY(pig.position.y, pig.body), z: pig.position.z })

/** The middle of a pig's box, height up: what the exe's bodies hold and the
 * press view looks at (lib/game/pressCamera.ts, `pressLook`). */
const middleOf = (pig: Pig): Spot => pressLook({ x: pig.position.x, y: -pig.position.y, z: pig.position.z })

/** A point as the camera's handlers take it: each axis truncated. */
const whole = (p: Spot): Spot => ({ x: ftol(p.x), y: ftol(p.y), z: ftol(p.z) })

/** A game-space point (Y-down) in the view's own frame, height up. */
const upright = (p: Point): Spot => ({ x: p.x, y: -p.y, z: p.z })

export function createBlastCamera(world: BlastCameraWorld): BlastCamera {
  let view: BlastView | null = null
  /** Mode 2 gave the view up to a crate it could not take: it stands still. */
  let frozen = false
  /** Real time not yet stepped, against `FRAME_SECONDS`. */
  let carry = 0
  /** Where each pig's body stood at the last camera frame. */
  const last = new Map<Pig['id'], Spot>()
  /** The handler's ground, height up. */
  const ground: GroundAt = (x, z) => -world.height(x, z)

  /** Which point of a pig this view follows. SHOCKWAVE's is the press view's
   * own, the middle of the box, so the handover does not tilt a view that stays
   * on the same pig; the suicide's and the strike's is the origin. */
  let pointOf: (pig: Pig) => Spot = bodyOf

  /** The screen's camera, as it was last told. */
  let lens: TargetPose | null = null
  /** …or, with no screen, the view a turn opens on: behind the pig on mode 4's
   * blade row (0x48FB2E). */
  const standing = (pig: Pig): TargetPose => {
    if (lens !== null) return lens
    const { camera, look } = restingCamera(middleOf(pig), yawOfHeading(pig.heading), BLADE_REST)
    return { camera, ...look }
  }

  /** The field as the picker reads it, this frame. */
  const read = (): BlastPig[] =>
    world.pigs().map((pig) => {
      const body = bodyOf(pig)
      const was = last.get(pig.id) ?? body
      const v = world.motion(pig)
      return {
        id: pig.id,
        at: pointOf(pig),
        awake: world.aloft(pig),
        moved: (body.x - was.x) ** 2 + (body.y - was.y) ** 2 + (body.z - was.z) ** 2,
        speed: ftol(Math.hypot(v.vx, v.vy, v.vz) * FRAME_SECONDS),
        gone: pig.gone,
        walkingHome: world.walkingHome(pig)
      }
    })

  /** The camera a pause's end cut to, `cut`, as mode 2 takes it over. */
  const cutPose = (cut: PressCut): TargetPose => ({
    camera: { ...cut.eye },
    ...bearingPitch(whole(cut.eye), whole(cut.look))
  })

  /**
   * Where the press view on `pig` has the camera after `skill`'s hold: from
   * mode 4 on the blade row behind the pig, which 51 in the hand stands in
   * (0x49F6F0(0), `weapons/fire/empty-hand-camera.md`) and 56 leaves as the
   * turn has it (lib/game/inHandSwitch.ts), glided a frame at a time for the
   * fuse and the clip (lib/game/pressView.ts), looking where the press view
   * does, at the middle of the pig (0x479860, `weapons/fire/press-camera.md`
   * § The press's branch), so mode 2 opens on the picture it left. A pause in
   * the press view cut it to a place it has stood in since, and that is then the
   * picture it left (`frontend/pause-camera.md`).
   */
  const pressed = (pig: Pig, skill: Pig['holding']): TargetPose => {
    const stood = world.pressCut()
    if (stood !== null) return cutPose(stood)
    const look = middleOf(pig)
    const surface: GroundAt = (x, z) => -world.surface(x, z)
    let eye = restingCamera(look, yawOfHeading(pig.heading), BLADE_REST).camera
    const frames = Math.round(pressHoldSeconds(skill) / FRAME_SECONDS)
    for (let frame = 0; frame < frames; frame++) {
      eye = pressEase(eye, pressSpot(eye, look, pig.heading, surface, world.inside(pig)), 1)
    }
    return { camera: eye, ...bearingPitch(whole(eye), whole(look)) }
  }

  /** Mode 2 with `pig` its subject, from `from`, the probe reaching row 2's own
   * 7500. */
  const openOn = (pig: Pig, from: TargetPose, slots: LatchSlots): void => {
    pointOf = middleOf
    view = openBlastView(from.camera, from, { kind: SubjectKind.Pig, pig: pig.id }, read(), ground, ROW_REACH, slots)
    frozen = false
    carry = 0
  }

  return {
    blast(pig) {
      pointOf = bodyOf
      const from = pressed(pig, SKILL.SUICIDE)
      // The subject is the blast's effect, not a pig (0x47CC4D).
      view = openBlastView(from.camera, from, { kind: SubjectKind.Thing }, read(), ground, SUICIDE_REACH, EMPTY_SLOTS)
      frozen = false
      carry = 0
    },
    stand(pig) {
      pointOf = middleOf
      const from = pressed(pig, SKILL.SHOCKWAVE)
      // No `SetSubject` and no reach of its own: the subject is the press
      // view's, the acting pig (0x47CD26 → 0x47CD88).
      const field = read()
      view = openBlastView(from.camera, from, { kind: SubjectKind.Pig, pig: pig.id }, field, ground, ROW_REACH, BURST_SLOTS)
      // The arm's own frame still has the camera's update to come (0x49FEA0 at
      // 0x47FC3E), and nobody the burst threw has moved by then: the physics
      // takes the push in the next step (`weapons/fire/follow-camera.md`
      // § When a thrown pig can first be picked, points 3 and 4). The remake's
      // flights move in the blast's own step, so that update is made here, on
      // the field as it stood. The turning latch is up since the opening
      // (`BURST_SLOTS`), so it takes the user before anybody can be picked.
      stepBlastView(view, field, ground)
      frozen = false
      carry = 0
    },
    marker(eye, at) {
      // Mode 1 left the camera where it stood and turned on its subject: the
      // handler takes both positions as words, 0x44E8E0 for the yaw and pitch
      // (0x4A11E9..0x4A12F6), and the camera's setter, vtable +0x48 =
      // 0x4A0220, writes them where mode 2 reads them (`[cam+0x88]`,
      // `[cam+0x8C]`; 0x4A139B, 0x4A13A1). The marker is not a pig, so mode
      // 2's entry drops it (0x4A1452..0x4A145F).
      const camera = upright(eye)
      const aim = bearingPitch(whole(camera), whole(upright(at)))
      pointOf = bodyOf
      view = openBlastView(camera, aim, { kind: SubjectKind.Thing }, read(), ground, ROW_REACH, EMPTY_SLOTS)
      frozen = false
      carry = 0
    },
    setLens(pose) {
      lens = pose
    },
    jolt(by) {
      if (view === null) return
      const { x, y, z } = view.camera
      view.camera = { x: x + by.x, y: y + by.y, z: z + by.z }
    },
    burst(pig, cut) {
      const from = cut === null ? standing(pig) : cutPose(cut)
      pointOf = middleOf
      view = openBlastView(from.camera, from, { kind: SubjectKind.Thing }, read(), ground, ROW_REACH, EMPTY_SLOTS)
      frozen = false
      carry = 0
    },
    follow(pig) {
      // The latch's two slots hold what the sound call before it left
      // (0x490049), which goes into the sound library: the machine's. Empty
      // ones put it up from every view that looks down at the pig, whose pitch
      // is near a whole turn of 4096ths.
      openOn(pig, standing(pig), EMPTY_SLOTS)
    },
    maddened(pig) {
      openOn(pig, standing(pig), POP_SLOTS)
    },
    struck(pig, shooter) {
      if (view !== null && !frozen) {
        pointOf = middleOf
        view.followed = pig.id
        view.subject = { kind: SubjectKind.Pig, pig: pig.id }
        return
      }
      openOn(pig, standing(shooter), HIT_SLOTS)
    },
    subject: () =>
      view === null || frozen || view.subject === null || view.subject.kind !== SubjectKind.Pig ? null : view.subject.pig,
    update(delta, look) {
      carry += delta
      while (carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        const pigs = read()
        if (view !== null && !frozen) {
          view.clock += CLOCK_TICK
          if (look.sighting) {
            const pad = { up: look.walk > 0, down: look.walk < 0, left: look.turn < 0, right: look.turn > 0 }
            lookByHand(view, pad, look.walkKeys, look.stick)
          }
          stepBlastView(view, pigs, ground)
        }
        for (const pig of world.pigs()) last.set(pig.id, bodyOf(pig))
      }
    },
    freeze() {
      if (view === null) console.warn('blastCamera: frozen with no view up')
      frozen = true
    },
    open: () => view !== null,
    pose: () => (view === null ? null : { camera: { ...view.camera }, yaw: view.yaw, pitch: view.pitch }),
    reset() {
      view = null
      frozen = false
    }
  }
}
