// THE COMPUTER'S WAY INTO A BUILDING OR A VEHICLE — kinds 0x80 and 0x200 of
// the executor, the arms 0x444FE0 and 0x4451C0, each read whole
// (`ai/executor-arms.md` § The arms, 0x444FE0..0x445121 and
// 0x4451C0..0x4452B6).
//
// What the player sees: a computer pig that has chosen a building or a
// vehicle asks for its door (61 BUILDING INOUT, 60 VEHICLE INOUT) without a
// step when the door scan already names it (`objects/door-scan.md`), and
// otherwise walks to it. Once in a gun or a pillbox it turns to face its
// target and thinks again; in a tent or a shelter it gives that target up;
// once in a vehicle it turns to face its target and thinks again about its
// shots.
//
// Pure: the plan's mount and what the pig is in or near in, the arm's answer
// out. Carrying the answer out — the walk (lib/game/walkOrder.ts), the facing,
// the re-think, the door — is the brain's.

import { Kind } from './lister'
import type { MountClass } from './mounts'

// The building kinds in the remake's count (lib/game/buildings.ts), the exe's
// `[B+0xD4]` plus one.
const BIG_GUN = 1
const PILLBOX = 4

/** The door of a building, 61 BUILDING INOUT: the arm's 0x3D020000
 * (0x445072). */
export const BUILDING_DOOR = 61

/** …and of a vehicle, 60 VEHICLE INOUT: 0x3C020000 (0x445222). */
export const VEHICLE_DOOR = 60

/** The re-think a pig in its gun or pillbox makes once it faces: kinds 1,
 * 2, 0x40 and 0x2000 (0x44503F). */
export const IN_GUN_MASK = 0x2043

/** …and a pig in a vehicle: kind 1, the shots (0x4451ED). */
export const IN_VEHICLE_MASK = 0x1

/** The plan's building or vehicle, as the arm reads it. */
export interface BoardMount {
  /** Which one: the record's `+8`. */
  id: number
  /** A building's 1..6 (lib/game/buildings.ts) or a vehicle's 0..6. */
  kind: number
  /** Its place, game space. */
  x: number
  z: number
  /** Its body's shape `+0xC`, made whole (lib/game/roofTest.ts,
   * `Footprint['radius']`). */
  radius: number
}

/** What the arm is asked. */
export interface BoardAsk {
  /** The plan's kind: 0x80 into a building, 0x200 into a vehicle. */
  kind: Kind.IntoBuilding | Kind.IntoVehicle
  /** Which building or vehicle the plan names: the record's `+8`. */
  named: BoardMount['id']
  /** It, as it stands; null when it has been destroyed since the think. The
   * record keeps the pointer of an object the world step has deleted
   * (`ai/plan-mount-freed.md` § The pointer outlives the object). */
  mount: BoardMount | null
  /** What the pig sits in, `[pig+0x2EC]` 4 or 3 and `[pig+0x170]`; null on
   * foot. */
  seat: { mount: MountClass; id: number } | null
  /** The door scan's building `[pig+0x314]` and vehicle `[pig+0x310]`
   * (`objects/door-scan.md`), or null. */
  doorBuilding: number | null
  doorVehicle: number | null
  /** Something in hand, `[game+0x458]` not 0. */
  holding: boolean
}

/** What the arm answers. */
export type BoardAnswer =
  /** The give-up 0x449FC0(0): the next target. */
  | { kind: 'giveUp' }
  /** Turn to face the target (0x448860(record, 0)); faced, take the head of
   * the enemy list as target when `head` (0x448F70(pig, 1)), and re-think
   * with `mask`. */
  | { kind: 'face'; head: boolean; mask: number }
  /** Ask for the door: `skill` taken, no walk and no FIRE. */
  | { kind: 'door'; skill: typeof BUILDING_DOOR | typeof VEHICLE_DOOR }
  /** Answer 0: nothing this step, the plan kept. */
  | { kind: 'wait' }
  /** The walk 0x444920 to the mount's own place, `keep` the mount
   * (`[ai+0x108]`), with `radius`; with `thereDrops` its "there" is −2, the
   * plan dropped for the next, else the walk's answer is handed back. */
  | { kind: 'walk'; to: { x: number; z: number }; radius: number; keep: number; thereDrops: boolean }
  /** The walk to a mount destroyed since the think: its goal and radius read
   * out of the freed object (0x445086..0x445103, 0x445236..0x445291). On the
   * PC the walk refuses every goal, so the arm answers −2 and the plan is
   * dropped for the next (`ai/plan-mount-freed.md` § The walk's answer on the
   * PC does not depend on the goal). */
  | { kind: 'freed' }

/** 0x4AE390 then `movsx`: a coordinate made whole and held to a signed word
 * (0x4450A7..0x4450DD, 0x445257..0x445291). */
const word = (value: number): number => (Math.trunc(value) << 16) >> 16

/** 0x43F930: a tent or a shelter answers non-zero, a gun or a pillbox 0
 * (`damage/notes.md` § 0x43F930, the table 0x43F958). */
const tentOrShelter = (kind: number): boolean => kind !== BIG_GUN && kind !== PILLBOX

/** **Kind 0x80, into a building: 0x444FE0..0x445121.** */
const intoBuilding = (ask: BoardAsk): BoardAnswer => {
  const { mount, seat, named } = ask
  // In it (state 4, `[pig+0x170]` the record's building; 0x444FEC..0x445003).
  if (seat !== null && seat.mount === 'building' && seat.id === named) {
    // The building's finish puts out every pig on its list (0x43F68F →
    // 0x46A5B0, `[pig+0x170]` = 0 at 0x46A78B), so nobody sits in one destroyed.
    if (mount === null) throw new Error(`a pig sits in building ${named}, destroyed`)
    // A tent or a shelter: the give-up (0x445005..0x44500E, 0x445057).
    if (tentOrShelter(mount.kind)) return { kind: 'giveUp' }
    // A gun or a pillbox: face (0x445013); a PILLBOX, `[B+0xD4]` 3, takes the
    // head (0x445029..0x445037); both re-think with 0x2043 (0x445047).
    return { kind: 'face', head: mount.kind === PILLBOX, mask: IN_GUN_MASK }
  }
  // The door scan names it: 61 (0x445065..0x445072).
  if (ask.doorBuilding === named) return { kind: 'door', skill: BUILDING_DOOR }
  if (mount === null) return { kind: 'freed' }
  // The walk, radius half the shape's `+0xC` (0x4450EC..0x44510C); its −1
  // becomes −2 (0x445111..0x445116).
  return {
    kind: 'walk',
    to: { x: word(mount.x), z: word(mount.z) },
    radius: (Math.trunc(mount.radius) & 0xffff) >> 1,
    keep: mount.id,
    thereDrops: true
  }
}

/** **Kind 0x200, into a vehicle: 0x4451C0..0x4452B6.** */
const intoVehicle = (ask: BoardAsk): BoardAnswer => {
  const { mount, seat, named } = ask
  // In a vehicle, any (state 3, 0x4451CF): face (0x4451DD), then re-think
  // with 1 (0x4451ED..0x4451F2). The record's vehicle is not read on this
  // path, standing or destroyed (`ai/plan-mount-freed.md` § Kind 0x200).
  if (seat !== null && seat.mount === 'vehicle') return { kind: 'face', head: false, mask: IN_VEHICLE_MASK }
  // The door scan names it: 60, or 0 with something in hand
  // (0x445200..0x445222).
  if (ask.doorVehicle === named) return ask.holding ? { kind: 'wait' } : { kind: 'door', skill: VEHICLE_DOOR }
  if (mount === null) return { kind: 'freed' }
  // The walk, radius 0 (0x445289), its answer handed back (0x4452AB).
  return { kind: 'walk', to: { x: word(mount.x), z: word(mount.z) }, radius: 0, keep: mount.id, thereDrops: false }
}

/** **The arm of a kind-0x80 or kind-0x200 plan**, one step. */
export const boardArm = (ask: BoardAsk): BoardAnswer =>
  ask.kind === Kind.IntoBuilding ? intoBuilding(ask) : intoVehicle(ask)
