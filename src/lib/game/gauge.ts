// The POWER GAUGE: how hard a thing is thrown.
//
// Twenty-three skills have one and every gun does not. The flag is byte
// `+0x14` of the weapon's own 80-byte record at 0x4d7300 — already read into
// `Weapon.power` (lib/game/weapons.ts) — and it is 1 on the grenade family
// (19–27), 29–34, 39–44, 47 and 48.
//
// The fire button splits on it at 0x493796:
//
// - **with a gauge**, a fresh press starts `[game+0x4e4]` charging **0x50 a
//   frame toward 0xfff** (0x493812) and the throw happens on RELEASE — or on
//   its own the moment the charge tops out (0x493b39). The 0x50 comes whole,
//   once an exe frame: on the press's own frame and on each held one after,
//   never on the release's (0x493812..0x493822, 0x493ad8..0x493ae1;
//   0x4937b7 → 0x493b46; `ai/fire.md` § 6, where the charge lands);
// - **without one**, the press writes `[game+0x4e4] = 1` and fires in the same
//   breath (0x493a98).
//
// The charge then rides all the way to the projectile: `Pig::Fire` parks it at
// `[pig+0x300]` (0x469371), the shot pushes it into the projectile
// constructor (0x47a298) and the constructor makes it the flight speed —
// `row.speed * charge >> 12` (0x432159 onward). So the gauge is a fraction of
// the weapon's own top speed and nothing else.
//
// Between the press and `Pig::Fire` sits the fire routine 0x493e40, which
// floors the charge at a quarter (`GAUGE_FLOOR` below) and then lets each
// skill's arm hand it on — or replace it: the guns, the pillbox's two, both
// mortars and the jetpack get a full 0xFFF whatever the press wrote
// (`weapons/fire/gauge.md` § 2). And the floor stops at `Pig::Fire`: the
// laid charges' shot arms make their projectile with a charge of their own,
// `LAID_CHARGE` below.
//
// Pure, in seconds. `weapons/fire.md`.

import { FRAME_SECONDS } from './ballistics'

/** What a full charge reads — `[game+0x4e4]`'s ceiling, 0x493812. */
export const GAUGE_FULL = 0xfff

/** What one exe frame adds. */
export const GAUGE_STEP = 0x50

/**
 * …so a gauge fills in this many frames, and 0xfff/0x50 is not a whole number:
 * the 52nd frame is the one that tops it out.
 *
 * In SECONDS that is the battle's step, `FRAME_SECONDS`: **2.08 s**.
 */
export const GAUGE_FRAMES = Math.ceil(GAUGE_FULL / GAUGE_STEP)
export const GAUGE_SECONDS = GAUGE_FRAMES * FRAME_SECONDS

/** A charge in progress. Null anywhere else — nothing is holding the button. */
export interface Gauge {
  /** 0..`GAUGE_FULL`, the exe's own scale. */
  power: number
  /** Whether it has already reached the top and thrown. A gauge that tops out
   * fires by itself, and the button is then held over nothing until it is
   * let go. */
  spent: boolean
  /** Seconds from the start of the next update to the next exe frame's
   * step: 0 at the press, whose own frame adds one. */
  due: number
}

export const beginGauge = (): Gauge => ({ power: 0, spent: false, due: 0 })

/**
 * One engine step of charging, `delta` seconds, the button held: a whole
 * `GAUGE_STEP` on every exe frame that starts in it, the press's own first.
 * An exe frame is 2.4 of the engine's steps (docs/facts/time.md), so the
 * gauge stands still between its steps.
 *
 * True on the step it TOPS OUT, which is one of the two ways a throw
 * happens — the other is the button coming up, and that is the caller's to
 * notice: that step adds nothing.
 */
export function chargeGauge(gauge: Gauge, delta: number): boolean {
  if (gauge.spent) return false
  // Each exe frame that starts inside this step adds its 0x50.
  while (gauge.due < delta) {
    gauge.due += FRAME_SECONDS
    gauge.power += GAUGE_STEP
    if (gauge.power >= GAUGE_FULL) {
      gauge.power = GAUGE_FULL
      gauge.spent = true
      return true
    }
  }
  gauge.due -= delta
  return false
}

/** How full it is, 0..1 — what the dashboard draws and nothing else. */
export const gaugeFraction = (gauge: Gauge): number => gauge.power / GAUGE_FULL

/**
 * What a LAID charge is made with — the MINE, the AP MINE, TNT and 38 — and
 * it is nothing at all.
 *
 * The fire routine's floor (below) does reach `Pig::Fire` for them, but the
 * shot routine's arms for 35/36 and 37/38 hand the projectile constructor a
 * literal 0 in place of the parked charge, and a pitch of 0 with it
 * (`weapons/laid-charge-rest.md`, 0x47B336 and 0x47B3EC; the pitch 0x47B33D
 * and 0x47B3F3). So `row.speed * 0 >> 12` is 0 (0x432159..0x432173): all four
 * are born with no speed, drop and stop where they first touch, and never
 * slide or roll.
 */
export const LAID_CHARGE = 0

/**
 * The least charge that ever leaves the fire routine: a QUARTER.
 *
 * The routine 0x493e40 opens with `if (charge < 0x400) charge = 0x400`
 * (0x493e58..0x493e6b, unsigned) before any of its arms looks at the charge
 * (`weapons/fire/gauge.md` § 2). So a gauge let go the frame it started
 * throws at a quarter of the weapon's top speed, not onto the thrower's
 * trotters, and a no-gauge press's 1 is raised to the same quarter.
 */
export const GAUGE_FLOOR = 0x400

/** The charge as the fire routine hands it on: floored at `GAUGE_FLOOR`,
 * and untouched above it. */
export const leavesWith = (charge: number): number =>
  charge < GAUGE_FLOOR ? GAUGE_FLOOR : charge

/** The constructor's shift: a charge is in 4096ths of the row's speed. */
export const CHARGE_SHIFT = 12

/**
 * The speed a projectile is born with, in exe units a frame: the
 * constructor's `row.speed * charge >> 12`, rounded toward zero
 * (`weapons/fire/gauge.md` § 3, 0x432159..0x43216D).
 *
 * A SHIFT by 12, not a divide by `GAUGE_FULL`: a full charge, 0xFFF, is one
 * short of 4096, so a row of 300 at full flies at **299** and a 500 at 499,
 * while a quarter, 0x400, gives a 300 row exactly 75.
 */
export const launchSpeed = (rowSpeed: number, charge: number): number =>
  Math.trunc((rowSpeed * charge) / (1 << CHARGE_SHIFT))
