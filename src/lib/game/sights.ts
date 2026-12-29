// Pointing the weapon, and looking down it.
//
// One state with five pieces that only ever move together: whether the aim
// view is held, the angle itself, the sniper's zoom, the sideways ramp the
// scope borrows off the aim, and the joystick's stick down the sights. Split
// up they were variables in the battle's frame with the ordering between them
// written out by hand; together they are one thing the frame asks once.
//
// `aim.ts` is the angle's own rules, `zoom.ts` the magnification and
// `scopeStick.ts` the stick's arm. This is where they meet.
//
// **There is no tremor.** The sights hold still with no stick, and with one
// at rest: the stick's dead centre is wide on the PC, so a resting stick
// reads 0 (`frontend/analog-input.md` § The local player's controller), and
// every other place a tremor could live was searched and cleared
// (`weapons/fire/aim-view-input.md` § What ELSE that handler does).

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
import type { KeyPairs } from './controls'
import { NOTHING_HIT } from './scopeRay'
import { createZoom, magnification, updateZoom, zoomFraction, zoomedStep, zoomsIn } from './zoom'
import { FRAME_SECONDS } from './ballistics'
import { isGun } from './projectile'
import { scopeStick } from './scopeStick'
import type { ScopeRamps } from './scopeStick'
import { STILL_STICK } from './stick'
import type { StickBytes } from './stick'
import { weaponOf } from './weapons'

export interface SightsFrame {
  /** What the acting pig has in hand. */
  holding: number | null
  /** `Pig::MayAct` on the acting pig (lib/game/battle/mayAct.ts): refused,
   * nothing moves the aim (0x46A803) and a gun is not looked down
   * (0x492DF1). */
  mayAct: boolean
  /** Whether a shot is in progress: the sights stop for it. */
  firing: boolean
  /** The turn keys, which drive the scope sideways rather than the pig. */
  turning: number
  /** Whether any of the four walk keys is down, a pair that cancels
   * included: the input word's bits 0xF, which keep the stick from being
   * read down the sights (0x495E7A). */
  walkKeys: boolean
  /** Which pairs of them are held together: down the sights such a pair moves
   * nothing and leaves its axis's ramp as it was, for whichever key is left
   * (0x495B30..0x495B3B, 0x495CC0..0x495CC8). */
  pairs: KeyPairs
  /** The stick's bytes this pass, `[game+0x444]` (lib/game/stick.ts). */
  stick: StickBytes
  delta: number
  /**
   * The MOUNT's elevation range, when the weapon is bolted to one — a
   * pillbox's ±512 against the pig's own ±1023 (lib/game/buildings.ts,
   * `barrelRange`). Absent or null for a pig on its feet, which is every
   * other frame in the game.
   */
  barrel?: readonly [number, number] | null
  /** Whether the pig sits in a vehicle or a building, whose aim is the mount's
   * (0x46A8A4..0x46A8D5): a weapon that does not aim is put to 0 only on foot.
   * Absent for a pig on its feet, as `barrel` is. */
  inside?: boolean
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
  /** Which way the keys that aim are pushing: -1 down, 0 nothing, +1 up. Down
   * the sights they are BACK and FORWARD (lib/game/controls.ts). */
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
  /** The aim moved up by `units` at once, through the same clamps: the kick of
   * 8 RIFLE BURST (0x479CBD). Who may be moved is the caller's to ask. */
  kick(units: number, holding: number | null): void
  /** A new weapon is in hand: it comes up pointing where its own record says —
   * a rifle level, a grenade already lobbing at 45°, and on foot one whose
   * record does not aim at 0. The exe puts that one to 0 at its draw's end
   * (`ai/late-drop.md` § The fire's pitch step, 0x46E7E0..0x46E7EE, 0x46A942);
   * it is so here from the draw's start, `Pig::MayAct` keeping every reader of
   * the aim out of the draw. `inside` as in `SightsFrame`. */
  rearm(holding: number | null, barrel?: readonly [number, number] | null, inside?: boolean): void
  /**
   * How far the pig TURNS this frame on the sights' account: the scope's own
   * sideways step from the turn keys, plus what the stick turned it by.
   *
   * Two calls rather than one. This runs BEFORE the walk, and `advance` runs
   * at the end of the frame, after the zoom has crept — which is where the
   * stick's pass reads it (0x495E75 before 0x495E87) — so the stick's turn
   * is the one the LAST `advance` worked out, and a shot fired mid-frame
   * leaves along the angle the player last saw.
   */
  turnStep(frame: Omit<SightsFrame, 'ray' | 'walkKeys' | 'stick'>): number
  /** The end of the frame: the aim itself, the zoom, and the stick's pass. */
  advance(frame: SightsFrame): void
  /** Where the weapon points, engine units. One number, read by the camera,
   * the barrel and the dial alike. */
  angle(): number
  /**
   * The change the last `advance` handed the aim from the keys, the stick and
   * the analogue byte, before any clamp — what `Pig::ChangeAimAngle` passes
   * on to the mount the pig sits in (0x46A8A4), and what raises a gun's aim
   * keys (lib/game/gunMotor.ts). 0 when nothing moved it.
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

export function createSights(): Sights {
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
  /** Where it points (lib/game/aim.ts). */
  let aim: AimState = createAim(null)
  /** The sideways ramp the scope borrows off the aim, so left and right move
   * at the rate up and down do. */
  const scopeTurn = { rate: 0 }
  const zoom = createZoom()
  /** The rifle cam's two accumulators as the stick's half of its arm keeps
   * them, `[game+0x300]` and `[game+0x304]` (lib/game/scopeStick.ts). */
  const ramps: ScopeRamps = { aim: 0, turn: 0 }
  /** The stick's bytes of the last exe pass, `[game+0x44C]`: kept every
   * pass, the sights up or not, as each arm's tail copies them (0x4905EC). */
  let lastStick: StickBytes = STILL_STICK
  /** The part of an exe pass stepped since the stick's last pass. */
  let owed = 0
  /** What the stick turned the pig by in the last `advance`, paid out by
   * the next `turnStep`. */
  let stickTurned = 0

  return {
    setHeld(want) {
      // Letting go always clears the refusal; holding it down never lifts it.
      if (!want) refused = false
      held = want && !refused
    },
    refuse() {
      held = false
      refused = true
      // …and leaving the rifle cam puts the zoom back at once
      // (lib/game/zoom.ts), a turn ended in it included, which sees no `advance`.
      updateZoom(zoom, 0, false, NOTHING_HIT)
    },
    push(direction) {
      push = direction
    },
    nudge(units) {
      nudged += units
    },
    kick(units, holding) {
      aim.angle = clampAim(holding, aim.angle + units)
    },
    rearm(holding, barrel = null, inside = false) {
      aim = createAim(holding, barrel)
      if (!inside && !weaponOf(holding).aims) aim.angle = 0
    },
    turnStep({ holding, mayAct, firing, turning, pairs, delta }) {
      const sighted = held && mayAct && isGun(holding)
      // Down the sights the two axes move together, which means running the
      // turn through the aim's own ramp: the pad gives the turn a flat 0x40 the
      // moment the key goes down and the aim a ramp to 0x20, so sideways would
      // otherwise be twice as fast and instant.
      const scoping = sighted && !firing
      const swung = scoping && !pairs.turn
        ? zoomsIn(holding)
          ? zoomedStep(zoom, rampedStep(scopeTurn, turning, delta), SIGHT_RAMP)
          : rampedStep(scopeTurn, turning, delta)
        : 0
      if (!scoping) scopeTurn.rate = 0
      // …and the stick's, as the last `advance` left it.
      const turned = scoping ? stickTurned : 0
      stickTurned = 0
      return swung + turned
    },
    advance({ holding, mayAct, firing, walkKeys, pairs, stick, delta, barrel = null, inside = false, ray }) {
      const sighted = held && mayAct && isGun(holding)
      // NOTHING moves the sights of a pig that may not act. `Pig::ChangeAimAngle`
      // (0x46a7f0) calls `Pig::MayAct` before it does anything and bails when
      // it is false: through a draw, a landing, the water, and from the press
      // until the attack — play: "будто секунду в сторону движения прицела
      // продолжал двигаться".
      const weapon = weaponOf(holding)
      handed =
        sighted && pairs.walk
          ? 0
          : updateAim(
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
      // On foot any change asked of a weapon that does not aim puts it to 0
      // (0x46A8E0, 0x46A942): one got out of a mount with, whose aim the mount
      // had, included.
      if (!inside && mayAct && !weapon.aims && (push !== 0 || nudged !== 0)) aim.angle = 0
      nudged = 0

      const frames = delta / FRAME_SECONDS
      updateZoom(zoom, frames, sighted && zoomsIn(holding), ray)

      // THE STICK, one exe pass at a time, after the zoom has crept as the
      // arm does it (0x495E75, then 0x495E87): down the rifle or barrel cam,
      // on a pass no walk key is down (0x495E7A), it aims and turns by its
      // own rule (lib/game/scopeStick.ts). A walk key down writes the
      // accumulator its axis shares with the stick (0x495B5A, 0x495DB8), so
      // the stick's ramp goes on from the key's.
      const scoping = sighted && !firing
      owed += frames
      for (; owed >= 1; owed -= 1) {
        const last = lastStick
        lastStick = stick
        if (!scoping) continue
        if (walkKeys) {
          if (push !== 0) ramps.aim = Math.floor(aim.rate)
          if (scopeTurn.rate !== 0) ramps.turn = Math.floor(scopeTurn.rate)
          continue
        }
        const step = scopeStick(ramps, stick, last, zoomsIn(holding) ? zoom.value : null)
        aim.angle = clampAim(holding, aim.angle + step.aim, barrel)
        handed += step.aim
        stickTurned += step.turn
      }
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
