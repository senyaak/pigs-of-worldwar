// What a FLYING pig's contact with the ground does besides bounce: the rungs of
// the exe's impact handler, 0x470d10 (`movement/landing.md`).
//
// Every rung asks the one arrival speed, truncated to a whole exe unit a frame
// (0x4ae390 sets the FPU to chop), so "over 75" starts at 76. The two rungs that
// move the body, the eject under 50 and the bounce at 25, are in `fly`
// (lib/game/locomotion.ts), the bounce's kick here (`bounceKick`); these three
// are what is seen, heard and felt:
//
// - over 75 a ring of dust, and over 25 the thud, both behind one gate:
//   `[pig+0x1b2]`, a byte the pig update counts up every frame and the thud
//   zeroes, must be over 2. So a chain of contacts is heard every third frame at
//   most. The byte wraps at 256 and shuts the gate for three frames in each lap;
//   that accident is not kept.
// - with the thud the ground's scuff, on a landscape contact only (0x4711b3): an
//   object's contact has the thud alone.
// - over 70 the pig is winded by 60, gate or no gate.
//
// Before the ladder, on a wet tile, the handler's WATER ARM (0x470d8a..0x470fc7),
// which leaves past every rung: a skip at 120 that is not plunging, or a squeal
// and the settle. `fly` takes the arm and `answerWater` makes its noise.
//
// A PLAIN fall or jump climbs none of this: it lands through `Pig::Land`
// (0x470910), whose ring, sound and scuff `answerPlain` announces.
//
// Pure: a pig, a locomotion state, an emit.

import { Approach, approachOf } from './approach'
import { FIXED, FRAME_SECONDS, RESTITUTION_MIN, fromExeSpeed } from './ballistics'
import type { Velocity } from './ballistics'
import type { Emit } from './events'
import { exert } from './exertion'
import type { Pig } from './game'
import type { LocomotionState } from './locomotion'
import type { Rand } from './random'
import { ANGLE_UNITS, headingOfYaw } from './targeting'

/** The dust starts past 75 (0x471052). */
export const DUST_SPEED = fromExeSpeed(0x4b + 1)
/** The thud starts past 25 (0x471158), so a contact of exactly 25 bounces in
 * silence: the fork's own 25 includes it (0x4711d8). */
export const THUD_SPEED = fromExeSpeed(0x19 + 1)
/** Winded past 70 (0x471325). */
export const WINDED_SPEED = fromExeSpeed(0x46 + 1)

/** `[pig+0x1b2] > 2`: three of the pig update's frames, the clock the wedge and
 * the flying conversion count on too (0x46cbd7). */
export const THUD_QUIET_SECONDS = 3 * FRAME_SECONDS

/** What that costs: 60 on the counter (0x47132b), held in its clamp
 * (lib/game/exertion.ts). */
export const LANDING_EXERTION = 0x3c

/** The thud's loudness: a tenth of the arrival, up to 60 (0x471166..0x471181). */
export const thudVolume = (speed: number): number =>
  Math.min(0x3c, Math.floor((speed * FRAME_SECONDS) / 10))

/** What a bounce comes off, for the kick. */
export enum KickOff {
  /** An object's top: the handler's first argument is 0 (0x471256). */
  Object,
  /** The landscape, the spot free. */
  Free,
  /** The landscape, the spot blocked (`Map::IsBlocked`, 0x4712A9). */
  Blocked
}

const NO_KICK: Velocity = { x: 0, y: 0, z: 0 }

/**
 * The bounce arm's kick, a velocity in units a second (0x471247..0x471305):
 * `((arrival >> 3) * restitution) >> 12` exe units a frame, the arrival the
 * truncated one every rung asks and the restitution the PIG's own, in 4096ths,
 * before the touch changes it. It is added through the add primitive 0x4a9260,
 * on top of what the contact response left.
 *
 * None at or under 0xCC (0x471247), and none off an object's top (0x471256).
 *
 * Straight up off a free spot. Off a BLOCKED one it leans up to 15/4096 of a turn
 * off the vertical, on a bearing of its own: two draws, the bearing first (0x4712B4)
 * and the lean after it (0x4712BF), made before the speed is worked out, so a kick
 * that comes to nothing has them too.
 */
export function bounceKick(arrival: number, restitution: number, off: KickOff, rand: Rand): Velocity {
  const bounciness = Math.round(restitution * FIXED)
  if (off === KickOff.Object || bounciness <= RESTITUTION_MIN * FIXED) return NO_KICK
  const blocked = off === KickOff.Blocked
  const heading = headingOfYaw(blocked ? rand() & 0xfff : 0)
  const lean = ((blocked ? rand() & 0xf : 0) * 2 * Math.PI) / ANGLE_UNITS
  const exe = Math.trunc(arrival * FRAME_SECONDS)
  const speed = fromExeSpeed(((exe >> 3) * bounciness) >> 12)
  const level = Math.sin(lean) * speed
  return { x: Math.sin(heading) * level, y: -Math.cos(lean) * speed, z: Math.cos(heading) * level }
}

/** The ladder's three rungs, for the contact `fly` recorded (`LocomotionState`). */
export function answerLanding(
  pig: Pig,
  state: LocomotionState,
  landed: NonNullable<LocomotionState['impact']>,
  emit: Emit
): void {
  if (landed.speed >= THUD_SPEED && state.thudQuiet <= 0) {
    state.thudQuiet = THUD_QUIET_SECONDS
    emit({
      kind: 'thudded',
      at: { ...pig.position },
      volume: thudVolume(landed.speed),
      surface: landed.onObject ? null : landed.surface,
      dust: landed.speed >= DUST_SPEED
    })
  }
  if (landed.speed >= WINDED_SPEED) {
    exert(pig, LANDING_EXERTION)
  }
}

/**
 * What a PLAIN fall or jump raises as it comes down: `Pig::Land` (0x470910),
 * which asks no speed and has no gate, so every plain landing has all three
 * (`movement/landing.md` § A plain landing is another routine):
 *
 * - the ring at the feet, effect 0x1E (0x470ae9), the flying contact's dust;
 * - I_PICKUP at 40 and pitch 150 (0x470b0c);
 * - a whole-body footstep at volume 60, `Pig::Footstep(0, 0x3c, 1, 0)`
 *   (0x470b19): the ground's file over the sand, and the hoof's puff at the feet
 *   (`effects/hoof-puff.md`).
 *
 * The footstep's third argument, 1, reaches the controller's slot 7 for the
 * human at this machine, which starts a side pattern nothing on the PC shows
 * (`effects/hoof-puff.md`): nothing to build. The surface is the tile's, which
 * is what the footstep's switch reads (0x475010, lib/game/footsteps.ts).
 *
 * A plain fall into WET water is not `Pig::Land`'s: the landscape callback sends
 * it to 0x470B80 (`water/notes.md`), and `fly` makes no `impact` there.
 */
export function answerPlain(
  pig: Pig,
  landed: NonNullable<LocomotionState['impact']>,
  emit: Emit
): void {
  emit({ kind: 'landed', pig: pig.id, at: { ...pig.position }, surface: landed.surface, dropped: false })
}

/** …and the same ring, sound and footstep from 0x471A10 (0x471B35, 0x471B58, 0x471B65):
 * a canopy lost on something, or an airship's drop touching its first thing. */
export function answerDropped(pig: Pig, surface: number, emit: Emit): void {
  emit({ kind: 'landed', pig: pig.id, at: { ...pig.position }, surface, dropped: true })
}

/** Which way the water arm went (0x470ecd..0x470ee1). */
export enum WaterArm {
  /** Off the water again: the spray, FT_MUD and the kick. */
  Skip,
  /** Into it: a squeal and the settle. */
  Settle
}

/** The skip starts at 120 a frame: `cmp bp,78h ; jb` on the arrival, a whole
 * exe unit (0x470edd), so 119.9 is 119 and settles. */
export const WATER_SKIP_SPEED = fromExeSpeed(0x78)

/** The kick is the arrival over this, a whole number: `imul 0x66666667 ; sar
 * edx,1` with the sign's carry, a signed divide by five (0x470f62..0x470f7c). */
export const WATER_SKIP_SHARE = 5

/**
 * Whether a flying contact on a wet tile SKIPS: its approach class is not
 * plunging (the handler's third argument, the byte 0x409c10 reads, tested at
 * 0x470ed1) and its arrival, truncated, is 120 or more (0x470edd). A contact
 * coming down steeper than 45° goes in however hard it arrives
 * (`weapons/fire/contact-speed-and-class.md`); the class asks the velocity
 * before the response, `v` here.
 */
export const skipsOffWater = (v: Velocity, arrival: number): boolean =>
  approachOf(v) !== Approach.Plunging && Math.trunc(arrival * FRAME_SECONDS) >= 0x78

/** The skip's kick straight up, in units a second: a fifth of the truncated
 * arrival, a whole exe unit, added through 0x4a9260 at pitch 0x400
 * (0x470f62..0x470f86). */
export const waterSkipKick = (arrival: number): number =>
  fromExeSpeed(Math.trunc(Math.trunc(arrival * FRAME_SECONDS) / WATER_SKIP_SHARE))

/**
 * What the water arm `fly` recorded sounds and looks like
 * (`LocomotionState.waterArm`). Clears the record.
 *
 * - The skip: effect 0xE where the pig is (0x470f1d) and sound 0x12, FT_MUD, at
 *   volume 60 and pitch 100 (0x470f42).
 * - The settle: a squeal, `0x59 + (rand & 1)` at 60/100 (0x470fa7..0x470fb9).
 *
 * Neither is behind the thud's gate: the arm leaves before it (0x471332).
 */
export function answerWater(pig: Pig, state: LocomotionState, emit: Emit): void {
  const arm = state.waterArm
  if (arm === null) return
  state.waterArm = null
  emit({ kind: arm === WaterArm.Skip ? 'pigSkipped' : 'pigSettledWet', pig: pig.id, at: { ...pig.position } })
}
