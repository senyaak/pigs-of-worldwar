// The FIRE-RAIN DROPLET: what its touch does to a pig, and what it is to the
// other projectiles it meets.
//
// `[exe]` The droplet is projectile id 409, kind 21 (0x15): 42 FIRE RAIN
// SHELL's destructor sows eight and each of 59 F-RAIN AIRSTRIKE's three fire
// bombs four (`weapons/fire/on-hit-body-switch.md`). It flies, bounces and
// lies as a lob on its own row (lib/game/grenade.ts, `DROPLET`), and burns out
// where it lies when its fuse runs out: its destructor makes nothing
// (0x4357F9). lib/game/lobs.ts flies it; this is its touch.
//
// The exe's arms for it take kind 22 (0x16) beside 21, but only 21 is a
// droplet: 22 is never built, no call of the constructor 0x431F00 handing it
// id 410 (`weapons/fire/projectile-builders.md`).
//
// - A PIG that touches one is the pig's arm 0x477DAD of `Pig::OnHitObject`
//   (`weapons/fire/contact-toss.md`): 25 points, the smoke word raised to 125,
//   and — when the pig is not in states 5..8 — it is lifted 50 and thrown 96 a
//   frame at 900/4096 of a turn along the bearing from the droplet, knocked
//   down. The droplet ends the same frame (0x477FEE, `[proj+0x31]` = 1).
//   `scorch`.
// - ANOTHER PROJECTILE that touches one goes off: its own contact handler
//   sends any kind but 21 that a droplet touches to state 6
//   (0x438401 → 0x43841E → 0x43845C, `weapons/projectile-contacts.md`
//   § Meeting another projectile). `touchesDroplet`.
// - The droplet itself ENDS on a mine or charge of kinds 38..41 (0x438429)
//   and on any body that is neither a projectile nor an effect (0x4384AD →
//   0x43853F); another projectile of any other kind leaves it burning.
//
// Pure, game space (Y-down).

import { AIM_UNITS } from './aim'
import { fromExeSpeed } from './ballistics'
import { originY } from './body'
import { bodied, lobBody, mineTouching, pigTouching } from './bodyTouch'
import type { Disguises } from './disguise'
import type { HurtCrates } from './bodyTouch'
import { boxesMet, middleBefore } from './boxesMet'
import { lobOf } from './grenade'
import type { Lob, Lobbed } from './grenade'
import { hurtPig, isDead } from './health'
import type { Pig } from './game'
import type { Hulls } from './hullDamage'
import type { Point } from './pose'
import { hitPiece } from './pieceHit'
import { DAMAGE_UNIT } from './projectile'
import type { Mines } from './mines'
import type { Obstruction } from './obstacles'
import { meetsSphere } from './projectileBody'
import type { ProjectileBody, SphereBody } from './projectileBody'
import { ROUND_SMOKE } from './hurtSmoke'
import type { Target } from './targets'
import { flingVelocity } from './tumble'
import type { Velocity } from './tumble'
import type { ProjectileKind } from './waterContact'
import type { Wrecks } from './wreck'
import type { Held } from './launchHold'
import type { Emit } from './events'

/** The droplet's kind, `id − 388` (0x431F8A). */
export const DROPLET_KIND = 21

/**
 * The kinds that are drawn as NOTHING: the constructor's arm 0x4324BB, which
 * its byte map gives the droplet's 21 and 22 (`[0x4326E8]`, `[0x4326E9]` both
 * 0), hangs the flame on it and clears `[obj+0x30]` (0x4324F2), the gate of the
 * object draw loop, so neither the model nor the shadow behind it is drawn; and
 * it hangs no other trail (`effects/fire-rain-flame.md` § The spawn). The flame
 * is lib/game/dropletFlame.ts. Kind 22 is only in the map: the exe never builds
 * one (0x431F00, `weapons/fire/projectile-builders.md`).
 */
export const UNDRAWN_KINDS: ReadonlySet<ProjectileKind> = new Set([21, 22])

/** Whether a projectile of this kind is drawn at all (`UNDRAWN_KINDS`). */
export const drawsNothing = (kind: ProjectileKind): boolean => UNDRAWN_KINDS.has(kind)

/** The bodies of the droplets among `lobs` that are in the physics — a doused
 * one is out of it while it sinks (bit 0 of `[body+0x44]`, 0x437D57..0x437D60;
 * `weapons/projectile-contacts.md`): each its sphere of 128 (0x432232,
 * lib/game/projectileCollider.ts) where it is (lib/game/bodyTouch.ts,
 * `lobBody`). */
export function dropletBodies(lobs: readonly Lobbed[]): SphereBody[] {
  const out: SphereBody[] = []
  for (const shot of lobs) {
    if (shot.doused) continue
    const row = lobOf(shot.skill)
    if (row === null || row.kind !== DROPLET_KIND) continue
    const body = lobBody(shot, row)
    if (!('sphere' in body)) {
      console.warn(`droplet: kind ${row.kind}'s collider is not a sphere`)
      continue
    }
    out.push(body)
  }
  return out
}

/** Whether a projectile's `body` touches one of `droplets` — what sets it off
 * (0x43841E → 0x43845C), by the pair test of its shape against the droplet's
 * sphere (lib/game/projectileBody.ts, `meetsSphere`). */
export const touchesDroplet = (body: ProjectileBody, droplets: readonly SphereBody[]): boolean =>
  droplets.some((droplet) => meetsSphere(body, droplet))

/** How far the touch LIFTS the pig before it throws it, exe units, up: its
 * body's height made whole, plus 0x32, back to float (0x477FA2..0x477FC7). */
export const TOSS_LIFT = 0x32
/** …the throw's speed, exe units a frame: `0x4A9100(0x60, …)` (0x477FD6). */
export const TOSS_SPEED = 0x60
/** …and its pitch, 4096ths of a turn up: `0x384`, 79.1° (0x477FD1). */
export const TOSS_PITCH = 0x384

/** The velocity the touch throws a pig with, along `bearing` (radians, this
 * engine's heading): `0x4A9100(0x60, 0x384, bearing, 0)`, a SET. */
export const tossVelocity = (bearing: number): Velocity =>
  flingVelocity(fromExeSpeed(TOSS_SPEED), bearing, (TOSS_PITCH / AIM_UNITS) * 2 * Math.PI)

/** What a droplet's touch needs of the battle. */
export interface ScorchWorld {
  /** The training ground, where a PIG cannot be killed (lib/game/health.ts). */
  training: boolean
  /** A hidden pig's DECOY takes the touch in its place (lib/game/disguise.ts).
   * Optional the way `BlastWorld.disguises` is: a bare spec has none. */
  disguises?: Disguises
  /** Whether this pig is in the AIR — the exe's state 5 (lib/game/battle.ts
   * `aloft`). Optional: a bare spec has nobody in the air. */
  aloft?: (pig: Pig) => boolean
  /** Put the pig at `from` and throw it with `velocity`, knocked down — the
   * battle's own throw seam with the flying clip 38 (0x470C70; lib/game/battle.ts
   * `fling`). Optional the way `BlastWorld.fling` is: a spec about the damage
   * alone needs no bodies to move. */
  toss?: (pig: Pig, velocity: Velocity, from: Point) => void
}

/**
 * A droplet whose body is at `from` has touched `pig`: the pig's arm 0x477DAD,
 * read whole from its first instruction to its `ret` at 0x477FF9.
 *
 * 1. `TakeDamage(row +0x0C, 0)` (0x477DC5..0x477DD6): 3200, 25 points, flat
 *    — a blow, cause 0. It does nothing to a pig in states 6, 7 or 8
 *    (0x467AC9), which the remake keeps as the dead (lib/game/blast.ts says
 *    the same of a blast).
 * 2. The smoke word to at least 125 (0x477E05..0x477E13,
 *    lib/game/hurtSmoke.ts).
 * 3. Out, when the pig is in state 5, 6, 7 or 8, or its burst flag is up
 *    (0x477E1A..0x477E4B). The damage of step 1 has just cleared that flag on
 *    any pig it reached (0x467BEE, `damage/hit-cancels-attack.md`), so it
 *    turns nobody away here. The squeal (0x477E7C..0x477EA5) is past this: a pig in
 *    the air makes none.
 * 4. Otherwise the body is lifted `TOSS_LIFT` and thrown `tossVelocity` along
 *    the bearing from the droplet to the pig (0x44E8E0 at 0x477F7E), and
 *    knocked down — state 5, clip 38 (0x470C70 at 0x477FDF).
 *
 * A DISGUISED pig is not in the physics: the droplet meets its decoy, which
 * takes the 25 and hands the pig what breaks through, with no smoke and no
 * throw (`weapons/hidden-pig-hit.md`, its table).
 *
 * `by` is the droplet's owner, credited with a kill.
 */
export function scorch(
  pig: Pig,
  from: Point,
  row: Lob,
  world: ScorchWorld,
  emit: Emit,
  by: Pig['id'] | undefined
): void {
  const body = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
  const aloft = world.aloft !== undefined && world.aloft(pig)
  const hurt = (amount: number): void => {
    const outcome = hurtPig(pig, amount, world.training, emit)
    emit({ kind: 'damaged', at: body, amount, pig: pig.id, blow: true, droplet: true, ...(aloft && { ownSound: true }) })
    if (outcome === 'gibbed') emit({ kind: 'killed', pig: pig.id, by, gibbed: true })
  }
  const points = row.damage / DAMAGE_UNIT
  if (pig.hidden && world.disguises !== undefined) {
    world.disguises.absorb(pig, points, by)
    return
  }
  const down = isDead(pig)
  if (!down) hurt(points)
  emit({ kind: 'scorched', pig: pig.id, frames: ROUND_SMOKE })
  if (down || pig.gone) return
  if (aloft) return
  if (world.toss === undefined) return
  const bearing = Math.atan2(pig.position.x - from.x, pig.position.z - from.z)
  // Up is −y in game space.
  const lifted = { x: pig.position.x, y: pig.position.y - TOSS_LIFT, z: pig.position.z }
  world.toss(pig, tossVelocity(bearing), lifted)
}

/**
 * The kinds of mine and charge a droplet ENDS on: the other's kind − 0x15
 * indexes the byte map at 0x4385A4, and kinds 38..41 take 0x438429, which sends
 * a droplet to state 6 (`weapons/projectile-contacts.md` § Meeting another
 * projectile). The planted TNT, 52 and 53, is past the map's end and leaves
 * it burning.
 */
export const ENDS_A_DROPLET: ReadonlySet<ProjectileKind> = new Set([38, 39, 40, 41])

/** What a droplet meets on its way, beside the pigs its touch scorches. */
export interface DropletWorld extends ScorchWorld {
  pigs: () => Pig[]
  /** …and who among them has no body to touch (lib/game/bodyTouch.ts,
   * `bodied`), and the buildings, which a droplet hurts (lib/game/wreck.ts).
   * Optional the way `BlastWorld.buildings` is. */
  buildings?: Pick<Wrecks, 'sheltered' | 'hurt'>
  holds?: Held
  /** The vehicles, which it hurts the same way (lib/game/hullDamage.ts).
   * Optional the way `buildings` is. */
  hulls?: Pick<Hulls, 'hurt'>
  /** The breakable pieces, and whether the map SCRIPT has placed one yet
   * (lib/game/targets.ts, lib/game/script.ts). */
  targets: Target[]
  present: (id: Target['id']) => boolean
  /** The map's boxes, met by the droplet's own sphere of 128 (0x432232). */
  obstacles: Obstruction
  /** The crates, out of this engine's collision world (lib/game/bodyTouch.ts).
   * Optional the way `LobWorld.crates` is. */
  crates?: HurtCrates
  /** The mines laid and not yet bedded, and the touch that sets one off. */
  mines: Pick<Mines, 'laid' | 'setOff'>
}

/**
 * A droplet's contacts at one of its steps: true when it ENDS there, burning
 * out with nothing (lib/game/grenade.ts, `Lob.burnsOut`). Its own contact
 * handler, 0x4381F0, read whole:
 *
 * - a BOX the map stands for, or a CRATE — a body that is neither a projectile
 *   nor an effect — ends it (0x4384AD → 0x43853F). A building, a vehicle, a
 *   breakable piece, a crate or a drum takes its row's whole damage first
 *   (0x43832D; lib/game/wreck.ts, lib/game/hullDamage.ts, lib/game/pieceHit.ts,
 *   lib/game/pickupDamage.ts), with no sound of the touch's own (the droplet's
 *   byte of the map 0x43856C), and the crate is told it was touched
 *   (lib/game/bodyTouch.ts, `bodyMet`);
 * - a PIG is scorched (`scorch`) and the droplet goes the same frame
 *   (0x477FEE, and 0x4384AD for its own side), one whose own shot is still
 *   leaving aside (lib/game/launchHold.ts);
 * - a LAID MINE goes off where it lies, its own handler taking kind 21 to
 *   state 6 (0x43841E → 0x43845C; `Mines.setOff`), and the droplet ends on it
 *   (0x438429);
 * - another lob of a mine's kind in the air ends it the same way, and goes
 *   off on its own side of the same contact: it is handed to `strike`.
 *
 * `others` is every lob in the air, this one among them.
 */
export function dropletMeets(
  shot: Lobbed,
  /** Where its step began. */
  from: Point,
  row: Lob,
  others: readonly Lobbed[],
  world: DropletWorld,
  emit: Emit,
  strike: (other: Lobbed) => void
): boolean {
  const body = lobBody(shot, row)
  const [box] = boxesMet(world.obstacles, body, middleBefore(body, shot, from)).boxes
  if (box !== undefined) {
    world.buildings?.hurt(box.id, row.damage)
    world.hulls?.hurt(box.id, row.damage)
    const piece = world.targets.findIndex((one) => one.id === box.id)
    if (piece >= 0 && world.present(box.id)) hitPiece(world.targets, piece, row.damage / DAMAGE_UNIT, false, emit)
    world.crates?.hurt(box.id, row.damage)
    return true
  }
  if (world.crates !== undefined) {
    const crate = world.crates.touching(body)
    if (crate !== null) {
      world.crates.hurt(crate.id, row.damage)
      world.crates.touched(crate.id)
      return true
    }
  }
  const pig = pigTouching(body, bodied(world.pigs(), world.buildings, world.holds), world.disguises)
  if (pig !== null) {
    // The bearing is taken from the droplet's own place (0x44E8E0 at 0x477F7E).
    scorch(pig, { x: shot.x, y: shot.y, z: shot.z }, row, world, emit, shot.owner)
    return true
  }
  const mine = mineTouching(body, world.mines.laid())
  if (mine !== null) {
    world.mines.setOff(mine)
    return true
  }
  if (!('sphere' in body)) return false
  for (const other of others) {
    if (other === shot || other.doused) continue
    const kind = lobOf(other.skill)
    if (kind === null || !ENDS_A_DROPLET.has(kind.kind)) continue
    if (!meetsSphere(lobBody(other, kind), body)) continue
    strike(other)
    return true
  }
  return false
}

