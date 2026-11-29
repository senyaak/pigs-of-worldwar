// WHAT A TURNING GUN MEETS — the pigs it bats away, and the things that stop it.
//
// `[exe]` `objects/buildings.md` § It turns whole: after a BIG_GUN or a PILLBOX
// has turned (0x4402B0), the overlap sweep 0x406AD0 runs round its own collision
// box at the new yaw (0x4403F0), and every body it finds is one of three:
//
// - a PIG (0x1357): one not already flying takes twenty points (0x44044E),
//   which a corpse does not feel (0x467AC9); every one is thrown 0x40 a frame
//   at 0x200 along the bearing from the building (0x44050C), and squeals,
//   P_SQUEA2 at volume and pitch 100 (0x440531);
// - a projectile (0x135D) or the world's own body (0x440411): nothing;
// - anything else: the turn is BLOCKED (0x44053F), and the old yaw is put back
//   (0x440571).
//
// A blocker only raises a flag: the walk goes on to the end of the list
// (0x440544..0x440554), so every pig the sweep found is thrown whether or not
// something stops the turn, and the order of the list does not matter.
//
// Pure, game space, Y-down.

import { fromExeSpeed } from './ballistics'
import { flingVelocity } from './tumble'
import type { Velocity } from './tumble'
import { PIG_HEIGHT, PIG_RADIUS, penetrates } from './obstacles'
import type { Obstacle } from './obstacles'
import { hurtPig, isDead } from './health'
import { originY } from './body'
import type { Pig } from './game'
import type { Emit } from './events'

/** Twenty points: `push 0xA00` into TakeDamage at 0x44045B, in the engine's 128ths. */
export const BAT_DAMAGE = 0xa00

/** The throw: 0x40 a frame at 0x200, 45° up (0x440503..0x440508). */
export const BAT_SHOVE = fromExeSpeed(0x40)

/** What one frame of a turning gun did to what was round it. */
export interface BatOutcome {
  /** Pigs thrown, standing or flying. */
  batted: Pig['id'][]
  /** Whether anything but a pig, a projectile or the world was in the way. */
  blocked: boolean
}

export interface GunSweepWorld {
  /** Every pig on the map. */
  pigs: () => readonly Pig[]
  /**
   * Whether this pig's body is OUT of the physics, so the sweep never finds
   * it: the turn hands 0x406AD0 no list of its own (0x4403BD..0x4403C6), so
   * the candidates come from 0x406660, which drops every body with
   * `[body+0x44] & 1` (0x406A3C..0x406A42, `movement/sweep.md` § The
   * candidates) — a pig inside a building or a vehicle (0x46A3F4, 0x46A0ED),
   * the gunner among them, one hidden under a disguise (0x47D3B0), a corpse
   * whose dying plays (state 7, set on the way in at 0x46F6F4) and a pig gone
   * from the map (state 8, 0x4682D5).
   */
  outOfReach: (pig: Pig) => boolean
  /** Whether this pig is already flying — `[body+0x46] & 0x2000` and a
   * velocity at `[body+0x84]` (0x440425..0x44044E). */
  flying: (pig: Pig) => boolean
  /** Every other solid thing near the gun: the map's boxes, the crates, the
   * vehicles and the other buildings, never the gun itself. */
  others: (gun: Obstacle) => readonly Obstacle[]
  /** Throw a pig (lib/game/tumble.ts). */
  fling: (pig: Pig, velocity: Velocity) => void
  training: boolean
  /** The pig at the gun, whose blow it is. */
  turner: Pig['id']
}

/** Whether a pig's body and the box share any point: the footprint as a circle
 * of `PIG_RADIUS`, the height as the pig's own, feet up. */
export function batReaches(box: Obstacle, pig: Pig): boolean {
  const feet = pig.position.y
  // Y counts down: the box spans top (smaller) .. bottom, the pig feet − height .. feet.
  if (feet <= box.top || feet - PIG_HEIGHT >= box.bottom) return false
  return penetrates(box, pig.position.x, pig.position.z, PIG_RADIUS)
}

/** Whether two upright boxes overlap — separating axes on the four edge
 * directions, the height as a range. Touching is not overlapping. */
export function boxesOverlap(a: Obstacle, b: Obstacle): boolean {
  if (a.bottom <= b.top || b.bottom <= a.top) return false
  // A box's +x points along (cos turn, −sin turn) and its +z along (sin turn,
  // cos turn) in game (x, z) (lib/game/obstacles.ts).
  const axes = (box: Obstacle): { x: number; z: number; half: number }[] => [
    { x: Math.cos(box.turn), z: -Math.sin(box.turn), half: box.halfX },
    { x: Math.sin(box.turn), z: Math.cos(box.turn), half: box.halfZ }
  ]
  const ofA = axes(a)
  const ofB = axes(b)
  const dx = b.x - a.x
  const dz = b.z - a.z
  for (const axis of [...ofA, ...ofB]) {
    const reach = (edges: { x: number; z: number; half: number }[]): number =>
      edges.reduce((sum, edge) => sum + edge.half * Math.abs(edge.x * axis.x + edge.z * axis.z), 0)
    if (Math.abs(dx * axis.x + dz * axis.z) >= reach(ofA) + reach(ofB)) return false
  }
  return true
}

/**
 * Sweep the gun's box at its NEW yaw: bat away every pig in it, and say
 * whether anything else stops the turn. The caller keeps the old yaw when it
 * does; the pigs thrown stay thrown either way.
 */
export function sweepTurn(swept: Obstacle, world: GunSweepWorld, emit: Emit): BatOutcome {
  const out: BatOutcome = { batted: [], blocked: false }
  for (const pig of world.pigs()) {
    if (world.outOfReach(pig) || !batReaches(swept, pig)) continue
    const at = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
    // A corpse still riding its blow (state 6) is in the sweep like any pig —
    // the loop tests no state — but loses nothing: TakeDamage returns at once
    // in states 6..8 (`damage/notes.md`, 0x467AC9), so it is thrown and
    // squeals, and no number rises.
    if (!world.flying(pig) && !isDead(pig)) {
      const points = BAT_DAMAGE / 128
      const outcome = hurtPig(pig, points, world.training, emit)
      // TakeDamage's second argument is 0 (0x440459), a blow; the squeal is
      // the bat's own, below.
      emit({ kind: 'damaged', at, amount: points, pig: pig.id, blow: true, ownSound: true })
      if (outcome === 'died' || outcome === 'gibbed')
        emit({ kind: 'killed', pig: pig.id, by: world.turner, gibbed: outcome === 'gibbed' })
    }
    // The bearing from the building's centre to the pig (0x4404F7), which is
    // `flingVelocity`'s: heading 0 faces +Z and x is its sine.
    world.fling(
      pig,
      flingVelocity(BAT_SHOVE, Math.atan2(pig.position.x - swept.x, pig.position.z - swept.z))
    )
    emit({ kind: 'batted', pig: pig.id, at })
    out.batted.push(pig.id)
  }
  out.blocked = world.others(swept).some((other) => boxesOverlap(swept, other))
  return out
}
