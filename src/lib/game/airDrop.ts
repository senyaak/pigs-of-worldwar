// Crates coming down under canopies, because the map's script said so.
//
// The script places a waiting object by switching it on where it stands —
// unless its BODY TYPE is 0x135b, which is what the pickup constructor writes
// (exe 0x4641bd). Those the placer lifts **0xC00 above the thing that
// signalled** and lets fall (0x4aa64a..0x4aa693). So a bridge appears and a
// crate arrives, and which it is comes out of the record rather than out of a
// choice made here. `script/notes.md`.
//
// `[exe]` `weapons/jetpack-shove-airborne.md` § 3. The canopy is the one a pig
// comes down under (`parachute.ts`), but a crate's lasts 45 frames alone
// (`[crate+0xB0]`, 0x464501, 0x466152): then it is finished and the crate falls
// the rest of the way under plain gravity (0x464D18 → 0x466170). The crate is
// still PARACHUTING after that, `[crate+0x84]` at 1, until its first touch of
// anything, the ground included. That touch puffs and thuds (0x4665B1..0x466649,
// 0x4662E8..0x4663F2) and lowers the flag, so one touched in the air lands in
// silence, as any crate thrown by a blast does (lib/game/wokenCrates.ts).
//
// The canopy is a breakable, finished as any other is: it goes in effect 0x3E,
// the picture of a thing breaking (0x4A8985 → 0x48D750, 0x48D909..0x48D963).
//
// The list is here rather than in the renderer because the battle WAITS on it:
// the beat after a blow does not end while anything is still in the air, and
// the camera sits on whatever is coming down. Game space, Y-down.

import { FRAME_SECONDS, PLAIN_GRAVITY } from './ballistics'
import { DRAG_TAU } from './airStep'
import { cutChute, fallDrop, hangAt, landDrop } from './parachute'
import type { DropState } from './parachute'
import type { Point } from './pose'
import type { Emit } from './events'

/** How many exe frames a crate's canopy lasts (0x464501, 0x466152). */
export const CANOPY_FRAMES = 45

/** One crate on its way down. */
export interface Descent {
  /** The map record's id — what the renderer moves. */
  id: number
  drop: DropState
  /** Where it will come to rest. */
  ground: number
  /** Exe frames its canopy has left, `[crate+0xB0]`. */
  canopy: number
  /** Nothing has touched it since it was sent, `[crate+0x84]`: its first touch
   * puffs, thuds and lowers this, canopy or no canopy. */
  parachuting: boolean
}

export interface AirDropWorld {
  /** Where this record comes to rest, or null if the map has no such object. */
  groundOf: (id: number) => number | null
  /** Where it stands, horizontally — the camera frames the descent there. */
  at: (id: number) => Point | null
}

export interface AirDrops {
  /**
   * Send one record down from `lift` above `fromY`. The placer's crate
   * starts `DROP_HEIGHT` over the y of whatever signalled — the exe reads the
   * FINISHER's height and not the crate's own ground, so a dummy broken on a
   * rise drops its crate from higher up; a crate a command MADE starts
   * `HELD_LIFT` over its own resting place (lib/game/crateTurn.ts).
   */
  send(id: number, fromY: number, lift: number): void
  /** One frame of every descent. */
  update(delta: number): void
  /** How many are still in the air. */
  falling(): number
  /** Every descent, for a renderer to lift its art to. */
  live(): readonly Descent[]
  /**
   * Which one is the first still coming down and where, for the camera to sit on
   * — null when the sky is empty.
   */
  watching(): (Point & Pick<Descent, 'id'>) | null
  /**
   * A body has TOUCHED this crate on its way down: a puff and a thud, the
   * canopy finished if it still has one, and the crate falls the rest of the way
   * (the pickup class's contact slot 0x4664F0, the block 0x4665B1..0x46664E that
   * asks nothing of the toucher's type: canopy finished 0x4665CA, flag down
   * 0x4665D6, gravity on 0x4665DD, puff 0x46661E, thud 0x466649). Nothing for a
   * crate already down or touched before. True when it was the first touch.
   */
  touched(id: number): boolean
  /** This crate has been taken out of the air: its descent is over, with no
   * landing (0x466690; lib/game/scenery.ts, `metInPassing`). */
  taken(id: number): void
  /** …and this one has gone up with nothing having touched it, a drum whose fuse ran out
   * (0x46515A, 0x46516D): no puff, no thud, and its canopy is never told to finish. It
   * hangs where it was for the rest of the battle, a defect of the exe
   * (docs/facts/exe-fixes.md). */
  burntOut(id: number): void
  /**
   * Put every descent on its ground NOW, landing and all.
   *
   * The remake's own, and it has one caller: jumping the training ground's
   * script to a step (lib/game/training.ts) breaks nine records in one go, and
   * nine canopies coming down from 0xC00 is half a minute of watching the sky.
   * It ends each descent exactly where `update` would have — the same
   * `crateLanded`, so the collision world, the art and the thud all follow — and
   * each canopy goes where it hangs.
   */
  land(): void
  clear(): void
}

export function createAirDrops(world: AirDropWorld, emit: Emit): AirDrops {
  const live: Descent[] = []

  /** A crate in the air or down, at the height it has got to. */
  const standing = (id: number, y: number): Point => {
    const at = world.at(id)
    return { x: at?.x ?? 0, y, z: at?.z ?? 0 }
  }

  /** The canopy finished, where it hangs: on the crate's own point
   * (0x464C27..0x464CF6). */
  const letGo = (one: Descent): void => {
    if (!one.drop.chute) return
    cutChute(one.drop)
    emit({ kind: 'crateCut', id: one.id, at: standing(one.id, one.drop.y) })
  }

  /** What the first touch of anything makes, the ground's slot 0x466200 and any
   * body's 0x4664F0 alike. False when it is not the first. */
  const firstTouch = (one: Descent): boolean => {
    if (!one.parachuting) return false
    one.parachuting = false
    letGo(one)
    emit({ kind: 'crateThud', id: one.id, at: standing(one.id, one.drop.y) })
    return true
  }

  /** One descent over: off the list, and everything told where it came down. */
  const landed = (one: Descent): void => {
    firstTouch(one)
    emit({ kind: 'crateLanded', id: one.id })
  }

  /** The step's fall: under the canopy as a pig's, then under the gravity every
   * body but a pig gets, 10 a frame squared with the integrator's drag of a 128th
   * (0x46617A → 0x4AA0EC, 0x410DE0). The count goes down after the fall, as the
   * pickup's update runs after the world's step (0x464D07). */
  const fall = (one: Descent, delta: number): void => {
    const { drop } = one
    if (drop.chute) fallDrop(drop, delta)
    else {
      drop.vy += (PLAIN_GRAVITY - drop.vy / DRAG_TAU) * delta
      drop.y += drop.vy * delta
    }
    if (drop.y >= one.ground) {
      landDrop(drop, one.ground)
      return
    }
    one.canopy -= delta / FRAME_SECONDS
    if (one.canopy <= 1e-9) letGo(one)
  }

  /** Off the list, with no landing. */
  const over = (id: number): Descent | null => {
    const index = live.findIndex((descent) => descent.id === id)
    return index < 0 ? null : live.splice(index, 1)[0]
  }

  return {
    send(id, fromY, lift) {
      const ground = world.groundOf(id)
      if (ground === null) return
      live.push({
        id,
        drop: hangAt(fromY - lift),
        ground,
        canopy: CANOPY_FRAMES,
        parachuting: true
      })
      emit({ kind: 'crateSent', id })
    },
    update(delta) {
      for (let i = live.length - 1; i >= 0; i--) {
        const one = live[i]
        fall(one, delta)
        if (!one.drop.landed) continue
        live.splice(i, 1)
        landed(one)
      }
    },
    falling: () => live.length,
    live: () => live,
    watching() {
      const first = live[0]
      if (!first) return null
      const at = world.at(first.id)
      if (!at) return null
      return { id: first.id, x: at.x, y: first.drop.y, z: at.z }
    },
    touched(id) {
      const one = live.find((descent) => descent.id === id)
      return one !== undefined && firstTouch(one)
    },
    taken(id) {
      over(id)
    },
    burntOut(id) {
      const one = over(id)
      if (one?.drop.chute) emit({ kind: 'canopyLeft', id, at: standing(id, one.drop.y) })
    },
    land() {
      for (const one of live.splice(0, live.length)) {
        letGo(one)
        landDrop(one.drop, one.ground)
        landed(one)
      }
    },
    clear() {
      live.length = 0
    }
  }
}
