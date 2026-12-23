// DRIVING INTO SOMEBODY — the one thing a vehicle does that a building cannot.
//
// The manual states both halves and the exe splits them on the kind:
//
// > Be careful who you drive into when you are in a tank, because friend or foe
// > it'll give them a nasty knock.
//
// > The troop carriers can be handy for picking up a group of your chums…
// > just drive into one of your team-mates and he will oblige by jumping in
// > with you.
//
// `Pig::OnHit`'s arm for a body of type 0x1358 (0x478061) is the gate, and it
// is four refusals before anything happens: the pig hit must not BE the driver,
// the driver must be in a vehicle, it must be THIS vehicle, and
// **`[veh+0xC0]` — the motion register — must be non-zero.** A parked vehicle
// touches nobody. Then it switches on the kind through the five-entry table at
// 0x478580, and the split is exactly capacity: AMLAUNCH and CARRY, the two that
// hold ten, take 0x4781F3; AM_TANK, BOAT and TANK take 0x4780BB.
//
// The carriers' arm takes the driver's own side aboard, and every pig it refuses
// goes to the same knock as the tank's (0x4782ED..0x47844B). Both knocks take a
// disguise off first (0x4780BB, 0x4782ED), and neither meets one: a hidden pig's
// body is out of the sweep (0x47D3B6, lib/game/battle/bodies.ts).
//
// Pure, game space, Y-down.

import { DEAD_BELOW, hurtPig, isDead } from './health'
import { fromExeSpeed } from './ballistics'
import { originY } from './body'
import { vehicleCarries } from './vehicles'
import type { Pig } from './game'
import type { Emit } from './events'
import type { Velocity } from './tumble'
import type { Revival } from './revival'

/**
 * **Twenty points**, which is a rifle round — `push 0xA00` into the pig's own
 * `vtable+0x34` at 0x4781A5, in the engine's 128ths.
 */
export const RAM_DAMAGE = 2560

/**
 * …and the throw behind it: `0x4781C9` pushes **0x78 = 120** units a frame at
 * **0x200**, forty-five degrees up, along the bearing from the hull to the pig.
 *
 * For scale, a rifle bullet's own shove is 48 and a knife's 125. Being run
 * over is very nearly the hardest single knock in the game that is not a
 * blast.
 */
export const RAM_SHOVE = fromExeSpeed(120)

/** The angle it throws at, in the 4096-unit circle — 0x200 is 45°. */
export const RAM_RISE = 0x200

export interface RamWorld {
  training: boolean
  /** Throw a pig — the blast's own hook, and the same one (lib/game/tumble.ts). */
  fling?: (pig: Pig, velocity: Velocity) => void
  /** Get a dead pig up for the throw (lib/game/revival.ts). OPTIONAL as `fling`
   * is, which it goes with. */
  revive?: Revival['revive']
  /** Start the pig's climb INTO the vehicle (lib/game/ejectPig.ts, `climbIn`). */
  board?: (pig: Pig) => void
  /**
   * Whether this pig is on the DRIVER's own side.
   *
   * A predicate rather than a field, because this engine keeps the side on the
   * player and not on the pig — where the exe has `[pig+0x194]` to compare
   * (0x4781F9). Only a carrier asks: a tank knocks **friend or foe**.
   */
  friendly?: (pig: Pig) => boolean
  /** The damage this pig took since the last wound pass, `[pig+0x1AC]`
   * (lib/game/reaction.ts). Only a carrier asks. */
  taken?: (pig: Pig) => number
}

/** What one frame of a MOVING hull did to whoever it touched. */
export interface RamOutcome {
  /** Pigs knocked flying, with what they took. */
  struck: number[]
  /** …and pigs a carrier picked up, on their climb aboard. */
  boarded: number[]
}

/**
 * Run the hull over the pigs its box TOUCHED this frame.
 *
 * Who is touched is the hull's own box against each pig's (lib/game/hullBody.ts,
 * `hullContacts`): the contacts the drive's sweep hands to each pig's
 * `OnHit` (`objects/vehicle-collision.md`, the pump 0x4A8B00 at 0x49E913).
 * The same touch takes the hull's frame back (0x49E7CE), so the hull is
 * stopped where it was while the pig is knocked or taken aboard.
 *
 * Call this only on a frame the drive RAN — a key down, the exe's own
 * `[veh+0xC0]` test (0x478092) — and that is the difference between a tank
 * and a wall: a parked hull's settle touches pigs too, and hurts none.
 * `from` is where the hull's box stood when it touched them: the knock's
 * bearing is from there to the pig.
 *
 * `driver` is the pig at the controls: it is never its own victim, and for a
 * carrier it is whose SIDE decides. The exe compares `[pig+0x194]` against the
 * driver's (0x4781F9): a carrier picks up chums and runs over the rest, where a
 * tank knocks **friend or foe**, which the manual says in those words.
 *
 * **A CORPSE STILL LYING is knocked by all five kinds**, the only dead one that
 * can be `touched` (lib/game/battle/bodies.ts, `outByDeath`): a carrier's arm
 * sends a pig in state 6 or over to the same knock whatever its side
 * (0x47820E → 0x4782ED). It loses nothing and no number shows (0x467AC9), it
 * gets up alive by the throw (`damage/dying-body.md`), and the knock ends the
 * turn like any other (0x4781DF, 0x478411).
 */
export function ramOver(
  from: { x: number; z: number },
  kind: number,
  driver: Pig,
  touched: readonly Pig[],
  world: RamWorld,
  emit: Emit
): RamOutcome {
  const out: RamOutcome = { struck: [], boarded: [] }
  const carries = vehicleCarries(kind)
  for (const pig of touched) {
    if (pig === driver) continue
    const corpse = isDead(pig)
    const at = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
    // Same side only (0x478201), and not one with less than a point left once
    // this turn's damage is taken off again (0x478214..0x478222): never a corpse,
    // which stands at none and which the exe turns away by its state (0x47820E).
    if (carries && (world.friendly?.(pig) ?? false) && pig.health - (world.taken?.(pig) ?? 0) >= DEAD_BELOW) {
      if (world.board === undefined) continue
      world.board(pig)
      out.boarded.push(pig.id)
      continue
    }
    if (corpse) {
      emit({ kind: 'squealed', at, pig: pig.id })
      world.revive?.(pig)
    } else {
      const outcome = hurtPig(pig, RAM_DAMAGE / 128, world.training, emit)
      emit({ kind: 'damaged', at, amount: RAM_DAMAGE / 128, pig: pig.id, blow: true })
      if (outcome === 'gibbed') emit({ kind: 'killed', pig: pig.id, by: driver.id, gibbed: true })
    }
    // Away from the hull, at forty-five degrees — the bearing the exe takes
    // from the vehicle to the pig.
    const dx = pig.position.x - from.x
    const dz = pig.position.z - from.z
    const away = Math.hypot(dx, dz) || 1
    const flat = Math.cos((RAM_RISE / 4096) * 2 * Math.PI) * RAM_SHOVE
    world.fling?.(pig, {
      vx: (dx / away) * flat,
      vy: -Math.sin((RAM_RISE / 4096) * 2 * Math.PI) * RAM_SHOVE,
      vz: (dz / away) * flat
    })
    out.struck.push(pig.id)
  }
  return out
}

/**
 * **Whether this frame's ram counts as the turn's BLOW** — and therefore ends
 * the turn, the way firing a weapon does.
 *
 * Play, of driving into somebody: "будет урон и конец хода — считается
 * атакой." Nothing about a ram goes through `attack.ts` — there is no skill in
 * hand, no `used` answer and the fire ladder never runs — so the rule has to
 * be stated here or it would silently not exist.
 *
 * **Picking a chum up is not a blow**, and the manual is the reason: "the
 * troop carriers can be handy for picking up a group of your chums and driving
 * them all across the map in one go." A group, in one go — so the first pickup
 * cannot be the end of the turn. `[play]` + `[manual]`.
 */
export const ramWasAttack = (out: RamOutcome): boolean => out.struck.length > 0
