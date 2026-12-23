// How a KIND-2 screen — SELECT TEAM, MULTI-PLAYER — is BUILT in front of the
// player, and taken apart again. Every seed, every spring and every launcher
// below is the exe's, read in `frontend/select-team-machinery.md` (disasm
// repo) and proved tick by tick by `frontend/select-team-motion.py` beside it.
//
// It is not the main menu's drive (ui/drive.ts). Six numbers move here, each
// on a spring of its own, and the update arm (0x424065) steps them all every
// tick for as long as the screen is up:
//
// - the RACK, x and y, swings in from the lower right first;
// - the RIGHT-HAND GROUP (the shut info shelf, the folded YES/NO box, the two
//   pipes) slides in from the right in the same ticks;
// - the PANEL ARMS drift down from above, the slow one;
// - the PIG on its turntable pops up from below;
// - and the CONSOLE waits for the rack: it rises from below only once both of
//   the rack's numbers are home (0x4241D8..0x4241E2), rattling the cog and
//   throwing sparks while it is fast.
//
// Leaving for a screen outside the family (0x425663, then 0x4257D1) the
// console drops and the pig sinks; only once the pig is gone do the arms,
// the group and the rack leave, all at once. The family's own leave (to kinds
// 2, 3, 4, 11 and 12) and kind 17's are read too, and are not built: no route
// of the remake's leaves a kind-2 record for one of those kinds.
//
// All of it is in the frontend's own units (1024×820), folded to pixels by
// the helpers at the bottom, which are the draw code's own arithmetic.

import { launch, springSilent, still } from './springs'
import type { Launch, Motion, Spring } from './springs'

/** What a kind-2 screen is doing. `gone` is the tick the exe hands over on;
 * `here` is the console settled — the remake's gate on choosing, the same
 * one the main menu has (ui/drive.ts). */
export type KindTwoPhase = 'arriving' | 'here' | 'leaving' | 'gone'

/** Where everything starts, from outside the family: the generic enter
 * seeds the console from kind 2's entry of 0x4C0A18 (0x41B3DC) and the
 * family's enter arm the rest (0x41B5F4). */
export const SEEDS = {
  /** `[0x512950]`, the console — kind 2's y, 546. */
  console: 546,
  /** `[0x512954]`, the panel arms (0x41B7C1). */
  arms: -150,
  /** `[0x512CDC]`, the right-hand group (0x41B75B). */
  group: 1224,
  /** `[0x512CD8]` and `[0x512958]`, the rack (0x41B7F5, 0x41B809). */
  trackX: 1044,
  trackY: 1640,
  /** `[0x5129DC]`, the pig and its stand (0x41B6C1). */
  pig: 1500
}

/** Where the pig and its stand come to rest (0x424369's target). */
export const PIG_HOME = 600

/** The update's springs, every one called with no sound (0x424065 on). */
const ARMS_IN: Spring = { gain: 3, damping: 30, cap: 6 } // 0x424135
const GROUP_IN: Spring = { gain: 13, damping: 30, cap: 30 } // 0x424177
const TRACK_X_IN: Spring = { gain: 10, damping: 12, cap: 20 } // 0x4241A6
const TRACK_Y_IN: Spring = { gain: 6, damping: 15, cap: 10 } // 0x4241C8
const CONSOLE_IN: Spring = { gain: 10, damping: 15, cap: 15 } // 0x4241FF
/** Its velocity cell `[0x512CD0]` is zeroed every tick (0x424127). */
const PIG_IN: Spring = { gain: 10, damping: 14, cap: 70 } // 0x424369

/** The leave's launchers (0x4256C6, 0x4258F5, 0x425805..0x425897). */
const PIG_OUT: Launch = { accel: 10, cap: 200 }
const CONSOLE_OUT: Launch = { accel: 14, cap: 80 }
const ARMS_OUT: Launch = { accel: 4, cap: 80 }
const GROUP_OUT: Launch = { accel: 15, cap: 90 }
const TRACK_X_OUT: Launch = { accel: 6, cap: 30 }
const TRACK_Y_OUT: Launch = { accel: 6, cap: 80 }

/** Where the leave takes each: the pig to 2000, the console to kind 2's y
 * plus one, the rest back to their seeds but the rack, which goes to
 * (1074, 820). */
const PIG_GONE = 2000
const CONSOLE_GONE = SEEDS.console + 1
const TRACK_GONE = { x: 1074, y: 820 }
/** The console must be past this before the rest may go (0x4257D6). */
const CONSOLE_CLEAR = 150

/** The rumble's own counter `[0x512A1C]`, which the generic enter parks out
 * of reach (0x41B449); playing sound 5 zeroes it (0x420071). */
const RUMBLE_PARKED = 1000

/** The console throws sparks on a tick its velocity cell `[0x512C34]` is below
 * this, signed: up is negative (0x424241). */
const SPARKS_BELOW = -2

export interface KindTwoDrive {
  /** One frontend tick: the update arm while arriving or here, the leave arm
   * while leaving. */
  tick(): void
  phase(): KindTwoPhase
  /** Whether everything has come to rest — the arms, the slow one, last. */
  settled(): boolean
  /** Come in again from the seeds. */
  restart(): void
  /** Start taking the screen apart. Watch `phase()` for `gone`. */
  leave(): void
  /** Whether sound 5, the cog, plays this tick — at volume 20. */
  rumbled(): boolean
  /** Whether the console throws its sparks this tick (ui/particles/sparks.ts):
   * it rose faster than 2. Never on the leave, whose arm throws none. */
  sparked(): boolean
  /** The six numbers as they stand, in the frontend's own units. */
  cells(): KindTwoCells
}

export interface KindTwoCells {
  console: number
  arms: number
  group: number
  trackX: number
  trackY: number
  pig: number
}

/**
 * A kind-2 screen's motion. `pigShown` is the pig display `[0x513038]`:
 * on for SELECT TEAM, never for MULTI-PLAYER (`docs/facts/menu.md`). The pig's
 * number moves on both; the display only decides whether it is parked a unit
 * short of 2000 on the tick it gets there (0x4256D6..0x4256E3).
 */
export function kindTwoDrive(pigShown: boolean): KindTwoDrive {
  const console_ = still(0)
  const arms = still(0)
  const group = still(0)
  const trackX = still(0)
  const trackY = still(0)
  const pig = still(PIG_HOME)
  let shown = pigShown
  let phase: KindTwoPhase = 'here'
  let rumble = RUMBLE_PARKED
  let rumbledThisTick = false
  let sparkedThisTick = false

  /** The counter steps and, past `period`, the cog plays and zeroes it. */
  const rattle = (period: number, gate: boolean): boolean => {
    rumble += 1
    if (rumble <= period || !gate) return false
    rumble = 0
    return true
  }

  /** The pig's cell is zeroed every tick, so it never carries speed. */
  const zeroed = (motion: Motion): Motion => {
    motion.velocity = 0
    return motion
  }

  const arrive = (): void => {
    springSilent(arms, 0, ARMS_IN)
    springSilent(group, 0, GROUP_IN)
    if (trackX.value !== 0 || trackY.value !== 0) {
      springSilent(trackX, 0, TRACK_X_IN)
      springSilent(trackY, 0, TRACK_Y_IN)
    }
    if (trackX.value === 0 && trackY.value === 0) {
      const settled = springSilent(console_, 0, CONSOLE_IN)
      // The cog: once the counter passes `max(1, 8 − |v|)` with the console
      // moving at all (0x424209..0x42423E).
      const speed = Math.abs(console_.velocity)
      rumbledThisTick = rattle(Math.max(1, 8 - speed), speed > 0)
      // …and the sparks after it, off the speed this tick's step has just
      // left in the cell (0x424204, 0x424241).
      sparkedThisTick = console_.velocity < SPARKS_BELOW
      if (settled && phase === 'arriving') phase = 'here'
    }
    springSilent(zeroed(pig), PIG_HOME, PIG_IN)
  }

  const depart = (): void => {
    launch(zeroed(pig), PIG_GONE, PIG_OUT)
    if (shown && pig.value === PIG_GONE) {
      // The display goes off and the number is parked a unit short, so the
      // rest wait one tick more (0x4256DE).
      shown = false
      pig.value = PIG_GONE - 1
    }
    if (console_.value <= CONSOLE_CLEAR || pig.value !== PIG_GONE) {
      launch(console_, CONSOLE_GONE, CONSOLE_OUT)
      // The cog every `(30 − |v|)/10` ticks, a negative period counting as
      // one (0x4258FF..0x42593B).
      const period = Math.trunc((30 - Math.abs(console_.velocity)) / 10)
      rumbledThisTick = rattle(period < 0 ? 1 : period, true)
      return
    }
    launch(console_, CONSOLE_GONE, CONSOLE_OUT)
    launch(arms, SEEDS.arms, ARMS_OUT)
    launch(group, SEEDS.group, GROUP_OUT)
    launch(trackX, TRACK_GONE.x, TRACK_X_OUT)
    launch(trackY, TRACK_GONE.y, TRACK_Y_OUT)
    // Done once the arms, the group and the pig are all there with the
    // display off; the console is then set back to its seed (0x4258A1..0x4258D8).
    if (arms.value === SEEDS.arms && group.value === SEEDS.group && pig.value === PIG_GONE && !shown) {
      console_.value = SEEDS.console
      phase = 'gone'
    }
  }

  return {
    tick() {
      rumbledThisTick = false
      sparkedThisTick = false
      if (phase === 'arriving' || phase === 'here') arrive()
      else if (phase === 'leaving') depart()
    },
    phase: () => phase,
    settled: () =>
      phase === 'here' &&
      console_.velocity === 0 &&
      arms.value === 0 &&
      group.value === 0 &&
      trackX.value === 0 &&
      trackY.value === 0 &&
      pig.value === PIG_HOME,
    restart() {
      console_.value = SEEDS.console
      console_.velocity = 0
      arms.value = SEEDS.arms
      arms.velocity = 0
      group.value = SEEDS.group
      group.velocity = 0
      trackX.value = SEEDS.trackX
      trackX.velocity = 0
      trackY.value = SEEDS.trackY
      trackY.velocity = 0
      pig.value = SEEDS.pig
      pig.velocity = 0
      shown = pigShown
      rumble = RUMBLE_PARKED
      phase = 'arriving'
    },
    leave() {
      if (phase === 'leaving' || phase === 'gone') return
      phase = 'leaving'
    },
    rumbled: () => rumbledThisTick,
    sparked: () => sparkedThisTick,
    cells: () => ({
      console: console_.value,
      arms: arms.value,
      group: group.value,
      trackX: trackX.value,
      trackY: trackY.value,
      pig: pig.value
    })
  }
}

/** The exe's scalers, 0x41ADB0 and 0x41ADD0: 1024 wide and 820 tall folded
 * into 640×480, truncated. */
export const scaleX = (value: number): number => Math.trunc((value * 640) / 1024)
export const scaleY = (value: number): number => Math.trunc((value * 480) / 820)

/** The console, its skirt and the carriage ride `2·⌊scaleY(E)/2⌋`, so an odd
 * pixel never reaches the screen (0x41BF3E..0x41BF52, 0x41CBFE). */
export const consoleDrop = (console: number): number => 2 * Math.trunc(scaleY(console) / 2)

/** The army plate, the lamp and the `select` frame ride `2·scaleY(E)` —
 * twice the console's travel (0x41EAE9..0x41EAFE). */
export const selectionDrop = (console: number): number => 2 * scaleY(console)

/** The carriage's picture, `selcog` + 1 of this: rebuilt from the console
 * every tick, one frame per 12.5 units of rise (0x41FC97). */
export const carriageFrame = (console: number): number => (600 + Math.trunc((12 - 2 * console) / 25)) % 6

/** The pig and its stand: `scaleY(y) − 351` on both (0x418D74..0x418DE4). */
export const pigDrop = (pig: number): number => scaleY(pig) - 351
