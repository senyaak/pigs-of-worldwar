// Pointing the weapon, and looking down it.
//
// One state with six pieces that only ever move together: whether the aim
// view is held, the angle itself, the sniper's zoom, the walk keys' two ramps
// down the sights, the joystick's stick there, and the sway. Split
// up they were variables in the battle's frame with the ordering between them
// written out by hand; together they are one thing the frame asks once.
//
// `aim.ts` is the angle's own rules, `zoom.ts` the magnification, `scopeKeys.ts`
// the walk keys' arm, `scopeStick.ts` the stick's and `sway.ts` the sway's. This
// is where they meet.
//
// `[exe]` **Down the rifle cam the sights never stand still**: the aim and the
// pig's heading each take a random step 25 times a second, larger the longer the
// view is up, and nothing takes them back (`weapons/fire/sights-sway.md`,
// 0x495470). The barrel cam and the throw camera have none, and a stick at rest
// reads 0 (`frontend/analog-input.md` § The local player's controller).

import { SIGHT_RAMP, clampAim, createAim, readyAim, updateAim } from './aim'
import type { AimState } from './aim'
import type { KeyPairs } from './controls'
import { NOTHING_HIT } from './scopeRay'
import { createZoom, magnification, updateZoom, zoomFraction, zoomedStep, zoomsIn } from './zoom'
import { FRAME_SECONDS } from './ballistics'
import { barrelCamFor } from './barrelCam'
import { isGun } from './projectile'
import type { Rand } from './random'
import { freeKeys, scopeKeys, total } from './scopeKeys'
import type { KeyHold, Request } from './scopeKeys'
import { scopeStick } from './scopeStick'
import type { ScopeRamps } from './scopeStick'
import { STILL_STICK } from './stick'
import type { StickBytes } from './stick'
import { createSway } from './sway'
import type { SwayStep } from './sway'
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
  /** Drop the sights, the key held or not. Firing does this: the shot's own pass
   * asks for the weapon-in-hand view (0x469477, 0x4694CF) and leaves the ordinary
   * mode (0x494584), the only one in which the key brings them up (0x4916F6).
   * That the held key does not bring them back is the caller's of `setHeld`
   * (lib/game/battle.ts, `setSighting`). */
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
   * 8 RIFLE BURST (0x479CBD), and the sway. Who may be moved is the caller's to
   * ask. */
  kick(units: number, holding: number | null): void
  /** A new weapon is in hand: it comes up pointing where its own record says —
   * a rifle level, a grenade already lobbing at 45°, and on foot one whose
   * record does not aim at 0. The exe puts that one to 0 at its draw's end
   * (`ai/late-drop.md` § The fire's pitch step, 0x46E7E0..0x46E7EE, 0x46A942);
   * it is so here from the draw's start, `Pig::MayAct` keeping every reader of
   * the aim out of the draw. `inside` as in `SightsFrame`. */
  rearm(holding: number | null, barrel?: readonly [number, number] | null, inside?: boolean): void
  /** The draw clip starts on foot: the aim stands where the draw itself writes it,
   * its floor not asked, so 16 GUIDED MISSILE is level (0x469137 → 0x4691A5). */
  drawBegins(holding: number | null): void
  /** …and has run out: the change of nothing it ends with asks the floor, which
   * lifts 16 to 0x200 in one step, whether or not the pig may act (0x46E7EE,
   * 0x46A7F9..0x46A801, 0x46A877..0x46A88A). */
  drawEnds(holding: number | null): void
  /**
   * What `Pig::Turn` is asked for this frame on the sights' account: the turn
   * keys' requests, then what the stick asked. A pig on its feet turns by them
   * whole (`total`, lib/game/scopeKeys.ts); a pillbox takes a quarter of each,
   * toward zero (lib/game/gunTurn.ts), which is why they come one by one.
   *
   * Two calls rather than one. This runs BEFORE the walk, and `advance` runs
   * at the end of the frame, after the zoom has crept — which is where the
   * stick's pass reads it (0x495E75 before 0x495E87) — so the stick's turn
   * is the one the LAST `advance` worked out, and a shot fired mid-frame
   * leaves along the angle the player last saw.
   */
  turnStep(frame: Omit<SightsFrame, 'ray' | 'walkKeys' | 'stick'>): Request[]
  /** The end of the frame: the aim itself, the zoom, and the stick's pass. */
  advance(frame: SightsFrame): void
  /**
   * The end of the whole battle step, after everything else in it has rolled: what
   * the sway asks of the aim and of the heading (lib/game/sway.ts), for the caller
   * to lay on. Null when the step's own `advance` left no rifle cam up, or there
   * was none: the view is down, and the next one starts afresh.
   */
  sway(delta: number, rand: Rand): SwayStep | null
  /** The view has been taken from the rifle cam and is given back: the sway starts
   * from its smallest again (0x492ECF). */
  steady(): void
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
  /** Which way the aim keys are pushing. */
  let push = 0
  /** The analogue aim byte's change, waiting for the frame's end. */
  let nudged = 0
  /** What the last `advance` handed the aim, before the clamps. */
  let handed = 0
  /** Where it points (lib/game/aim.ts). */
  let aim: AimState = createAim(null)
  const zoom = createZoom()
  /** The rifle and barrel cams' two accumulators, `[game+0x300]` and
   * `[game+0x304]`, which the walk keys and the stick share. */
  const ramps: ScopeRamps = { aim: 0, turn: 0 }
  /** The two pairs of keys as they stood on the last step. */
  const holds: Record<keyof ScopeRamps, KeyHold> = { aim: freeKeys(), turn: freeKeys() }
  /** The stick's bytes of the last exe pass, `[game+0x44C]`: kept every
   * pass, the sights up or not, as each arm's tail copies them (0x4905EC). */
  let lastStick: StickBytes = STILL_STICK
  /** The part of an exe pass stepped since the stick's last pass. */
  let owed = 0
  /** What the stick asked of the turn in the last `advance`, paid out by
   * the next `turnStep`. */
  let stickTurned: Request[] = []
  const sway = createSway()
  /** What is aimed down the rifle cam, as the last `advance` left it, until the
   * step's own `sway` takes it: a step that never gets to the hands has none. */
  let swaying: SightsFrame['holding'] = null

  /** A pass's step under the zoom of a scope that has one. */
  const zoomed = (holding: number | null, units: number): number =>
    zoomsIn(holding) ? zoomedStep(zoom, units, SIGHT_RAMP) : units

  /** One pair of keys for `delta` seconds of the sights. */
  const keyed = (
    axis: keyof ScopeRamps,
    direction: number,
    both: boolean,
    delta: number,
    holding: number | null
  ): Request[] =>
    scopeKeys(ramps, axis, holds[axis], direction, both, delta / FRAME_SECONDS).map(({ units, passes }) => ({
      units: zoomed(holding, units),
      passes
    }))

  /** An axis out of the sights: its ramp goes with the view, coming up or put
   * away (0x492ECF..0x492EE1, 0x492915..0x492936). */
  const drop = (axis: keyof ScopeRamps): void => {
    ramps[axis] = 0
    holds[axis] = freeKeys()
  }

  return {
    setHeld(want) {
      held = want
    },
    refuse() {
      held = false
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
    drawBegins(holding) {
      if (weaponOf(holding).aims) aim.angle = readyAim(holding)
    },
    drawEnds(holding) {
      aim.angle = clampAim(holding, aim.angle)
    },
    turnStep({ holding, mayAct, firing, turning, pairs, delta }) {
      const stick = stickTurned
      stickTurned = []
      if (!(held && mayAct && isGun(holding)) || firing) {
        drop('turn')
        return []
      }
      // …and the stick's, as the last `advance` left it.
      return [...keyed('turn', turning, pairs.turn, delta, holding), ...stick]
    },
    advance({ holding, mayAct, firing, walkKeys, pairs, stick, delta, barrel = null, inside = false, ray }) {
      const sighted = held && mayAct && isGun(holding)
      // NOTHING moves the sights of a pig that may not act. `Pig::ChangeAimAngle`
      // (0x46a7f0) calls `Pig::MayAct` before it does anything and bails when
      // it is false: through a draw, a landing, the water, and from the press
      // until the attack — play: "будто секунду в сторону движения прицела
      // продолжал двигаться".
      const weapon = weaponOf(holding)
      if (sighted) {
        // Down the sights the aim view's own arm drives it, and it is slower.
        aim.rate = 0
        handed = total(keyed('aim', push, pairs.walk, delta, holding))
        aim.angle = clampAim(holding, aim.angle + handed, barrel)
      } else {
        drop('aim')
        // Refused, it is left whole: the floor is not asked either.
        if (mayAct) handed = updateAim(aim, holding, weapon.aims ? push : 0, delta, barrel)
        else {
          aim.rate = 0
          handed = 0
        }
      }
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
      // own rule (lib/game/scopeStick.ts), on the ramps the keys left.
      const scoping = sighted && !firing
      swaying = scoping && !inside && !barrelCamFor(holding) ? holding : null
      owed += frames
      for (; owed >= 1; owed -= 1) {
        const last = lastStick
        lastStick = stick
        if (!scoping || walkKeys) continue
        const step = scopeStick(ramps, stick, last, zoomsIn(holding) ? zoom.value : null)
        aim.angle = clampAim(holding, aim.angle + step.aim, barrel)
        handed += step.aim
        if (step.turn !== 0) stickTurned.push({ units: step.turn, passes: 1 })
      }
    },
    sway(delta, rand) {
      const holding = swaying
      swaying = null
      if (holding === null) {
        sway.rest()
        return null
      }
      return sway.step({ holding, zoom: zoom.value }, delta / FRAME_SECONDS, rand)
    },
    steady: () => sway.rest(),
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
