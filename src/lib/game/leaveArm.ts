// THE COMPUTER'S WAY OUT OF A BUILDING OR A VEHICLE — kinds 0x100 and 0x400
// of the executor, the arms 0x445130 and 0x4452C0, each read whole
// (`ai/executor-arms.md` § The arms, 0x445130..0x4451B4 and
// 0x4452C0..0x445344; `ai/inside.md` § Getting out).
//
// What the player sees: a computer pig that has chosen to get out asks for
// the door from where it sits — 61 BUILDING INOUT out through a building's
// roof, 60 VEHICLE INOUT off a vehicle's side — with no walk and no FIRE, and
// waits while something is in its hand. Once out it takes the walk of a shot
// for the mount it left (lib/game/leaveWalk.ts), and then thinks again the
// same turn as a pig on foot.
//
// The two arms are one code but for the state they test, 4 in a building or 3
// in a vehicle, and the skill they ask for. Neither ever answers −2.
//
// Pure: the plan's kind, what the pig sits in and its hand in, the arm's
// answer out. Carrying it out — the door, the walk, the re-think — is the
// brain's (lib/game/grunt.ts).

import { BUILDING_DOOR, VEHICLE_DOOR } from './boardArm'
import { Kind } from './lister'
import type { MountClass } from './mounts'

/** The re-think once out: kinds 1, 2, 0x40 and 0x2000, the shots, blows,
 * crates and charges of a pig on foot (0x4451A5, 0x445335). */
export const OUT_MASK = 0x2043

/** What the arm is asked. */
export interface LeaveAsk {
  /** The plan's kind: 0x100 out of a building, 0x400 out of a vehicle. */
  kind: Kind.OutOfBuilding | Kind.OutOfVehicle
  /** What the pig sits in, `[pig+0x2EC]` 4 or 3 with `[pig+0x170]`; null on
   * foot. */
  seat: { mount: MountClass } | null
  /** Something in hand, `[game+0x458]` not 0. */
  holding: boolean
}

/** What the arm answers. */
export type LeaveAnswer =
  /** Ask for the door: `skill` taken, no walk and no FIRE. */
  | { kind: 'door'; skill: typeof BUILDING_DOOR | typeof VEHICLE_DOOR }
  /** Answer 0: nothing this step, the plan kept. */
  | { kind: 'wait' }
  /** Out of it: 0x447A50(record, the mount), whose −1 re-thinks with
   * `OUT_MASK` and whose other answers are handed back
   * (lib/game/leaveWalk.ts). */
  | { kind: 'out' }

/**
 * **The arm of a kind-0x100 or kind-0x400 plan**, one step.
 *
 * Its first step, `[ai+0x108]` = `[pig+0x170]` while that is set
 * (0x445138..0x445145, 0x4452C8..0x4452D5), makes the mount the search's keep
 * for the walk out: the plan names the pig's own mount (the lister's records,
 * 0x441B58..0x441B88 and 0x441C2B..0x441C58), so the brain keeps the plan's
 * (lib/game/leaveWalk.ts).
 */
export function leaveArm(ask: LeaveAsk): LeaveAnswer {
  const state: MountClass = ask.kind === Kind.OutOfBuilding ? 'building' : 'vehicle'
  const sat = ask.seat !== null && ask.seat.mount === state
  // Nothing in hand, in that state and inside: the door, 0x3D020000 or
  // 0x3C020000 (0x44514B..0x445175, 0x4452DB..0x445305).
  if (sat && !ask.holding) return { kind: 'door', skill: state === 'building' ? BUILDING_DOOR : VEHICLE_DOOR }
  // In that state with something in hand, the door's clip among it: 0
  // (0x44517F..0x44518E, 0x44530F..0x44531E).
  if (sat) return { kind: 'wait' }
  // Out (0x445191..0x4451B2, 0x445321..0x445342).
  return { kind: 'out' }
}
