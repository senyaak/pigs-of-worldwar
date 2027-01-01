// WHAT HURTS A PICKUP: a crate brought under a point goes up where it lies, a drum
// catches and burns, and goes up in its turn.
//
// `[exe]` `objects/pickup-damage.md` (the disasm repo). A pickup's own TakeDamage
// 0x4647B0, slot +0x34 of its class, takes the amount off its health in 128ths, with no
// cut to points, no number, no noise and nobody credited:
//
// - a PROMOTION POINT takes nothing (0x4647CE);
// - one left with a point or more only has the less (0x4647E5);
// - a CRATE under it goes up at once (0x464801; lib/game/crateBlast.ts);
// - a DRUM under it catches: the flash, effect 0x13 (0x464887), and a count of 25 and
//   `rand() & 15` more (0x46488C..0x464895). One already counting is left to its count
//   (0x46484A).
//
// A weapon or a health crate has 30 points and a drum 20 (0x4641EC, 0x4641F5). Two ways
// lead there: a round of the kinds that hurt a vehicle (0x43831E..0x43832D,
// lib/game/hullDamage.ts), each its whole row, and a blast (0x4667A0..0x4667CE), its
// falloff over the pickup's own size. A blade's sweep asks for no pickup at all.
//
// **The count** is the pickup's own byte, run by its update (0x464F01..0x465173), and
// whatever counts holds the turn's waits (`[0x537FC0]`, 0x464F0C). A drum that has
// caught shakes where it is, a DRUM alone (0x464F53..0x464FE7), and on one frame in
// eight throws a spark with sound 27 (0x465017..0x46511B; lib/game/litDrum.ts). At its
// end a drum goes up, whatever it has left, and anything else is only woken (0x465140).
//
// The same byte is what a NUDGE from under it writes, 2 to 9 (0x4A9DF9,
// lib/game/nudge.ts): a crate then falls, and a drum goes up unhurt.
//
// **When a blast's hurt lands.** A blast sweeps once, as it is made, and its push is
// given there; the contact waits for the next frame's pump, after the bodies have moved
// (0x4A8955), and the falloff is measured then. So one crate sets off the next a frame
// later, and all those within its reach together.
//
// A gas's and the heal's touch come the same way and take nothing (0x4667AA..0x4667C0); what
// any blast's does to one on its way down is a touch's (0x4665B1; lib/game/sweptPickups.ts).
//
// One sinking in water is past its count: its update ends before it (0x4648F2), so a
// drum that sinks alight never goes up.
//
// In a death match one that ends comes back whole (0x464696, 0x46469F), and its count
// with it: the reset leaves that byte alone, and the update does not run while it waits
// (0x4648CE..0x4648DD). So a drum a vehicle set off while it burned comes back with the
// rest of its fuse, and goes up on the way down, neither shaking nor throwing sparks.
//
// Pure, game space (Y-down), stepped in whole exe frames.

import type { MapObject } from '../formats/pog'
import { FRAME_SECONDS } from './ballistics'
import { isDrum } from './crateBlast'
import type { Emit } from './events'
import { blastFalloff, falloffRange } from './grenade'
import { SPARK_CHANCE, SPARK_JITTER, SPARK_PITCH, SPARK_SPREAD } from './litDrum'
import type { Spark } from './litDrum'
import { createCountdowns, nudges } from './nudge'
import type { Mover } from './nudge'
import type { Oriented } from './orientedBox'
import { DAMAGE_UNIT } from './projectile'
import type { Point } from './pose'
import type { Rand } from './random'
import { PickupModel } from './pickupModel'
import type { HurtfulBlast } from './sweptPickups'
import { ANGLE_UNITS } from './targeting'

/** What each starts with, in 128ths (0x4641EC, 0x4641F5). */
export const CRATE_HEALTH = 0xf00
export const DRUM_HEALTH = 0xa00

/** The most a pickup goes with: under a point (0x4647E5). */
const SPENT = DAMAGE_UNIT - 1

/** A lit drum's count: 25, and `rand() & 15` more (0x46488C..0x464895). */
const FUSE_LEAST = 0x19
const FUSE_MORE = 0x0f

/** A lit DRUM moves by `rand() & 31` less 16 on each axis a frame (0x464F53). */
const SHAKE = 0x1f
const SHAKE_BACK = 0x10

export interface HurtPickupWorld {
  /** Which pickup on the map this is, or null for one no longer there. */
  model(id: MapObject['id']): PickupModel | null
  /** Its box where it now is, on the ground or in the air. */
  box(id: MapObject['id']): Oriented
  /** Those asleep on the ground, which a nudge finds (0x4A9D30). */
  asleep(): readonly MapObject['id'][]
  /** A blast has touched it, on the ground or under its canopy. */
  touched(id: MapObject['id']): void
  /** It is sinking in water. */
  sinking(id: MapObject['id']): boolean
  /** It waits, hidden and out of the world, for its handover
   * (lib/game/crateHandovers.ts). */
  waiting(id: MapObject['id']): boolean
  /** Put its middle here, awake or not. */
  shift(id: MapObject['id'], to: Point): void
  /** It is woken where it lies (0x4A9720). */
  wake(id: MapObject['id']): void
  /** It goes up: off the map, and its blast (lib/game/crateBlast.ts). */
  blow(id: MapObject['id']): void
  /** …its count run out, with nothing having hurt it (0x46515A): nudged from below, or
   * back in a death match with the rest of its fuse. */
  burnOut(id: MapObject['id']): void
  /** Throw a spark, effect 0x0A, whose height and heading `roll` draws. The effect's slot
   * is asked for ahead of them (0x465099, 0x4650AF): with none to have, nothing is rolled. */
  spark(roll: () => Spark): void
  /** The battle's stream as the exe's `rand()`. */
  rand: Rand
}

export interface PickupDamage {
  /** A round or a droplet has hit it for this much, in 128ths. */
  hit(id: MapObject['id'], amount: number): void
  /** A blast has touched it: told, and hurt if it hurts, on the next exe frame. */
  struck(id: MapObject['id'], blast: HurtfulBlast | null): void
  /** Something under it has broken, woken or dropped away. */
  nudged(mover: Mover): void
  /** Whether any is counting down, which holds the turn's waits. */
  counting(): boolean
  update(delta: number): void
}

export function createPickupDamage(world: HurtPickupWorld, emit: Emit): PickupDamage {
  const { rand } = world
  /** What each one hurt has left; the rest are whole. */
  const health = new Map<MapObject['id'], number>()
  /** `[obj+0x32]` of each. */
  const counts = createCountdowns<MapObject['id']>(rand)
  /** The contacts the next pump hands over. */
  let queued: { id: MapObject['id']; blast: HurtfulBlast | null }[] = []
  /** Real time not stepped yet. */
  let carry = 0

  const hit = (id: MapObject['id'], amount: number): void => {
    const model = world.model(id)
    if (model === null || model === PickupModel.Medal) return
    const left = (health.get(id) ?? (isDrum(model) ? DRUM_HEALTH : CRATE_HEALTH)) - amount
    health.set(id, left > SPENT ? left : 0)
    if (left > SPENT) return
    if (!isDrum(model)) {
      world.blow(id)
      return
    }
    if (counts.running().includes(id)) return
    const { x, y, z } = world.box(id).centre
    emit({ kind: 'drumLit', id, at: { x, y, z } })
    counts.set(id, FUSE_LEAST + (rand() & FUSE_MORE))
  }

  /** The pump: a blast's hurt, measured to where the pickup now is. */
  const deliver = ({ id, blast }: (typeof queued)[number]): void => {
    if (world.model(id) === null || world.waiting(id)) return
    world.touched(id)
    if (blast === null) return
    const { centre, half } = world.box(id)
    const away = Math.hypot(centre.x - blast.at.x, centre.y - blast.at.y, centre.z - blast.at.z)
    hit(id, blastFalloff(blast.damage, away, falloffRange(blast.radius, half)))
  }

  /** One frame of a drum alight: it shakes, and may spark. */
  const burn = (id: MapObject['id'], model: PickupModel): void => {
    if (model === PickupModel.Drum) {
      const { x, y, z } = world.box(id).centre
      const shaken = (at: number): number => Math.trunc(at) + (rand() & SHAKE) - SHAKE_BACK
      world.shift(id, { x: shaken(x), y: shaken(y), z: shaken(z) })
    }
    if ((rand() & SPARK_CHANCE) !== 0) return
    const { x, y, z } = world.box(id).centre
    const at = { x: Math.trunc(x), y: Math.trunc(y), z: Math.trunc(z) }
    world.spark(() => {
      // The heading is rolled ahead of the height (0x4650C6, 0x4650D4).
      const yaw = rand() & (ANGLE_UNITS - 1)
      const up = (rand() & (2 * SPARK_SPREAD - 1)) - SPARK_SPREAD
      return { at: { ...at, y: at.y + up }, yaw }
    })
    // Its noise is the drum's own, and comes with a spark that had no slot too (0x4650F3).
    emit({ kind: 'drumSparked', at, pitch: SPARK_PITCH + (rand() & SPARK_JITTER) })
  }

  /** The count's arm of one's own update. */
  const count = (id: MapObject['id']): void => {
    const model = world.model(id)
    if (model === null || world.sinking(id) || world.waiting(id)) return
    if (isDrum(model) && health.get(id) === 0) burn(id, model)
    if (!counts.due(id)) return
    if (!isDrum(model)) world.wake(id)
    // What made it catch had touched it.
    else if (health.get(id) === 0) world.blow(id)
    else world.burnOut(id)
  }

  /** One that has gone is forgotten: the proving ground's come back whole. So do a
   * death match's, which keep their count. */
  const prune = (): void => {
    for (const id of new Set([...health.keys(), ...counts.running()])) {
      const there = world.model(id) !== null
      if (there && !world.waiting(id)) continue
      health.delete(id)
      if (!there) counts.forget(id)
    }
  }

  return {
    hit,
    struck: (id, blast) => void queued.push({ id, blast }),
    nudged(mover) {
      for (const id of world.asleep()) if (nudges(mover, world.box(id))) counts.arm(id)
    },
    counting: () => counts.running().some((id) => world.model(id) !== null && !world.sinking(id) && !world.waiting(id)),
    update(delta) {
      prune()
      if (queued.length === 0 && counts.running().length === 0) {
        carry = 0
        return
      }
      carry += delta
      while (carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        // What goes up in here is swept now and hurts what it reached on the next.
        const now = queued
        queued = []
        now.forEach(deliver)
        // In the order they were made, the exe's walk's.
        counts
          .running()
          .sort((a, b) => a - b)
          .forEach(count)
      }
    }
  }
}
