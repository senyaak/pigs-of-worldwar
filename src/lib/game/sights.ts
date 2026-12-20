// Pointing the weapon, and looking down it.
//
// One state with five pieces that only ever move together: whether the aim
// view is held, the angle itself, the tremor that rides it, the sniper's zoom,
// and the sideways ramp the scope borrows off the aim. Split up they were five
// variables in the battle's frame with the ordering between them written out
// by hand; together they are one thing the frame asks once.
//
// `aim.ts` is the angle's own rules, `wobble.ts` the tremor and `zoom.ts` the
// magnification. This is where they meet.

import {
  AIM_RAMP,
  AIM_TOP,
  SIGHT_RAMP,
  SIGHT_TOP,
  clampAim,
  createAim,
  rampedStep,
  updateAim
} from './aim'
import type { AimState } from './aim'
import { createWobble, resetWobble, wobbleStep } from './wobble'
import type { Random } from './random'
import { createZoom, magnification, updateZoom, zoomFraction, zoomedStep, zoomsIn } from './zoom'
import { FRAME_SECONDS } from './ballistics'
import { isGun } from './projectile'
import { weaponOf } from './weapons'

export interface SightsFrame {
  /** What the acting pig has in hand. */
  holding: number | null
  /** `Pig::MayAct` on the acting pig (lib/game/battle/mayAct.ts): refused,
   * nothing moves the aim (0x46A803) and a gun is not looked down
   * (0x492DF1). */
  mayAct: boolean
  /** Whether a shot is in progress: the tremor FREEZES for the fuse rather
   * than being reset. */
  firing: boolean
  /** The turn keys, which drive the scope sideways rather than the pig. */
  turning: number
  delta: number
  /**
   * The MOUNT's elevation range, when the weapon is bolted to one — a
   * pillbox's ±512 against the pig's own ±1023 (lib/game/buildings.ts,
   * `barrelRange`). Absent or null for a pig on its feet, which is every
   * other frame in the game.
   */
  barrel?: readonly [number, number] | null
  /** What the scope's ray answers this frame (0x4A0550, lib/game/scopeRay.ts):
   * the distance to the first body down the sights, or `NOTHING_HIT`. Only
   * the zoom reads it (lib/game/zoom.ts). */
  ray: number
}

export interface Sights {
  /** Whether the aim view is HELD — the caller has already decided the weapon
   * allows one. */
  setHeld(held: boolean): void
  /** Drop the sights and refuse them until the key is let go. Firing does
   * this: the exe's aim camera is gated on `Pig::MayAct`, which has just gone
   * false (0x492df1). */
  refuse(): void
  /** Which way the aim keys are pushing: -1 down, 0 nothing, +1 up. */
  push(direction: number): void
  /**
   * The analogue aim byte: at the end of this frame the aim moves by exactly
   * `units`, through the same clamps as the keys. Only the computer writes
   * it — its fire's last correction onto the pitch (`ai/fire.md` § 4,
   * 0x448DBF..0x448DCA; the handler halves it twice into `ChangeAimAngle`,
   * 0x49284E..0x492865, 0x492DAF..0x492DCA); a PC pad's byte 3 is always 0
   * (lib/game/stickDrive.ts).
   */
  nudge(units: number): void
  /** A new weapon is in hand: it comes up pointing where its own record says —
   * a rifle level, a grenade already lobbing at 45°. */
  rearm(holding: number | null, barrel?: readonly [number, number] | null): void
  /**
   * How far the pig TURNS this frame on the sights' account: the scope's own
   * sideways step, plus the tremor's yaw.
   *
   * Two calls rather than one, and the order is the original's. This runs
   * BEFORE the walk, and `advance` runs at the end of the frame — so the yaw
   * a step uses is the one the LAST frame's tremor left, and a shot fired
   * mid-frame leaves along the angle the player last saw rather than one this
   * frame has already moved. Folding them together shifted both by a frame.
   */
  turnStep(frame: Omit<SightsFrame, 'ray'>): number
  /** The end of the frame: the aim itself, the tremor and the zoom. */
  advance(frame: SightsFrame): void
  /** Where the weapon points, engine units — the tremor is already IN it. One
   * number, read by the camera, the barrel and the dial alike. */
  angle(): number
  /**
   * The change the last `advance` handed the aim from the keys and the
   * analogue byte, before any clamp — what `Pig::ChangeAimAngle` passes on to
   * the mount the pig sits in (0x46A8A4), and what raises a gun's aim keys
   * (lib/game/gunMotor.ts). 0 when nothing moved it. The tremor is not in it.
   */
  handed(): number
  /** Whether the view is actually down the barrel: a gun in hand, and a pig
   * that may act (0x492DF1, 0x492E3D). One that may not gets the throw camera
   * instead (0x492E7A), which is `sighting` without this. */
  scoped(holding: number | null, mayAct: boolean): boolean
  /**
   * Whether the aim view is up AT ALL, whatever is in hand.
   *
   * The exe picks a camera mode by weapon while the aim bit is held and every
   * weapon that aims gets one (0x492dfa, and `weapons/fire.md` has the
   * branch): a GUN takes mode 0x0E "rifle cam", skills 45/46 mode 0x11 "barrel
   * cam", and **everything else — the grenade family and the bazooka — mode
   * 0x12, "TR cam"**. `scoped` is the first-person half of the same thing and
   * answers for the guns alone; this says the view has changed at all, which is
   * what the camera reads to tell the two apart (three/chase.ts).
   */
  sighting(holding: number | null): boolean
  /** How far the sniper has zoomed, in 4096ths of the zoom with nothing down
   * the sights: 0 at rest, 1 at 0x1000, more past it (lib/game/zoom.ts). */
  zoom(): number
  /** How many times the view magnifies: the library's live focal over 15,
   * gliding toward the zoom's target (lib/game/zoom.ts). */
  magnify(): number
}

export function createSights(random: Random = Math.random): Sights {
  /** Whether the aim view is held down. */
  let held = false
  /**
   * Whether it has been REFUSED until the key is let go.
   *
   * Firing drops the sights, and they must not come back while the key is
   * still down — holding it through the shot would snap the scope back over the
   * flight.
   */
  let refused = false
  /** Which way the aim keys are pushing. */
  let push = 0
  /** The analogue aim byte's change, waiting for the frame's end. */
  let nudged = 0
  /** What the last `advance` handed the aim, before the clamps. */
  let handed = 0
  /** The tremor's share of the pig's TURN, as the last frame left it — the aim
   * view's handler feeds one stick axis to `Pig::Aim` and the other to the
   * turn (lib/game/wobble.ts). */
  let shivered = 0
  /** Where it points (lib/game/aim.ts). */
  let aim: AimState = createAim(null)
  /** The sideways ramp the scope borrows off the aim, so left and right move
   * at the rate up and down do. */
  const scopeTurn = { rate: 0 }
  const wobble = createWobble()
  const zoom = createZoom()

  return {
    setHeld(want) {
      // Letting go always clears the refusal; holding it down never lifts it.
      if (!want) refused = false
      held = want && !refused
    },
    refuse() {
      held = false
      refused = true
    },
    push(direction) {
      push = direction
    },
    nudge(units) {
      nudged += units
    },
    rearm(holding, barrel = null) {
      aim = createAim(holding, barrel)
    },
    turnStep({ holding, mayAct, firing, turning, delta }) {
      const sighted = held && mayAct && isGun(holding)
      // Down the sights the two axes move together, which means running the
      // turn through the aim's own ramp: the pad gives the turn a flat 0x40 the
      // moment the key goes down and the aim a ramp to 0x20, so sideways would
      // otherwise be twice as fast and instant.
      const scoping = sighted && !firing
      const swung = scoping
        ? zoomsIn(holding)
          ? zoomedStep(zoom, rampedStep(scopeTurn, turning, delta), SIGHT_RAMP)
          : rampedStep(scopeTurn, turning, delta)
        : 0
      if (!scoping) scopeTurn.rate = 0
      // …and the tremor's other axis, as the LAST frame left it.
      return swung + shivered
    },
    advance({ holding, mayAct, firing, delta, barrel = null, ray }) {
      const sighted = held && mayAct && isGun(holding)
      // NOTHING moves the sights of a pig that may not act. `Pig::ChangeAimAngle`
      // (0x46a7f0) calls `Pig::MayAct` before it does anything and bails when
      // it is false: through a draw, a landing, the water, and from the press
      // until the attack — play: "будто секунду в сторону движения прицела
      // продолжал двигаться".
      const weapon = weaponOf(holding)
      handed = updateAim(
        aim,
        holding,
        mayAct && weapon.aims ? push : 0,
        delta,
        (step) => (zoomsIn(holding) ? zoomedStep(zoom, step, SIGHT_RAMP) : step),
        // Down the sights the aim view's own arm drives it, and it is slower.
        sighted ? SIGHT_RAMP : AIM_RAMP,
        sighted ? SIGHT_TOP : AIM_TOP,
        barrel
      )
      // …and the analogue byte, on the same terms as the keys.
      if (nudged !== 0 && mayAct && weapon.aims) {
        aim.angle = clampAim(holding, aim.angle + nudged, barrel)
        handed += nudged
      }
      nudged = 0

      // The tremor steps once an ENGINE frame at 25 a second, which is
      // what makes it a jitter rather than a glide. **It FREEZES for the fuse
      // rather than being reset**: `Pig::Aim` is refused from the press until
      // the attack and the tremor arrives through it, so the sights stop dead
      // and the bullet leaves along exactly what the player last saw. Zeroing
      // it is what made the shot look a second stale.
      const frames = delta / FRAME_SECONDS
      if (sighted) {
        const shiver = wobbleStep(wobble, frames, random)
        aim.angle = clampAim(holding, aim.angle + shiver.pitch, barrel)
        shivered = shiver.yaw
      } else {
        shivered = 0
        if (!firing) resetWobble(wobble)
      }
      updateZoom(zoom, frames, sighted && zoomsIn(holding), ray)
    },
    angle: () => aim.angle,
    handed: () => handed,
    scoped: (holding, mayAct) => held && mayAct && isGun(holding),
    // Held is enough. The exe's aim branch is entered on the pad bit alone
    // (0x4928dc); `Pig::MayAct` — false with an empty hand, false from the
    // press to the attack — only picks WHICH arm, and the last arm is the TR
    // cam for anything at all (0x492e7a, `weapons/fire.md`). Play, TRENCH:
    // "клавиша G при пустой руке не двигает камеру за спину… в оригинале
    // вроде g всегда работает." It does, and now it does here.
    sighting: () => held,
    zoom: () => zoomFraction(zoom),
    magnify: () => magnification(zoom)
  }
}
