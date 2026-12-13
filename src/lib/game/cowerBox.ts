// The BOX round a projectile: a pig one has come close to cowers until a
// projectile next goes off (`anim/idle.md` § The box, in the disasm repo).
//
// - Every projectile's update ends in 0x437650(1) (0x436933): every pig but
//   the acting one within 0x400 of the projectile on x, on y and on z has
//   `[pig+0x180]` raised (0x437775..0x4377A8); a pig outside is left as it
//   was. Only the sinking countdown and the off-map removal return before
//   that tail (0x435F8E..0x43600C, 0x436110..0x436162), so a projectile the
//   water has put out boxes nobody.
// - `Projectile::Detonate` (0x4327E0), which the world step runs for every
//   projectile it removes (0x4A8985..0x4A8990), calls 0x437650(0)
//   (0x432822): `[pig+0x180]` cleared on every pig (0x4377B1).
// - Both are skipped for the computer's ghost shot (`[proj+0xC6]`,
//   0x43765E), which the remake never puts in the world: its aim is solved,
//   flown without drawing outside the world (lib/game/aimFlight.ts).
//
// The idle picker gives clip 33 COWERING to a boxed pig, and the standing
// state asks it at once of one wearing another idle clip (lib/game/idlePick.ts,
// lib/game/idleCycle.ts).
//
// The remake's projectiles live in a list a kind (lib/game/engine.ts gathers
// them), so one going off is one gone from the step before. The exe's world
// step meets them in its own list order; here a projectile gone clears the box
// before the step's survivors raise it again.
//
// Pure, like the rest of lib/game.

import { originY } from './body'
import type { PigId } from './events'
import type { Pig } from './game'

/** How close on each axis: `cmp eax, 0x400; jge` (0x437775, 0x43778B,
 * 0x4377A1). */
export const COWER_REACH = 0x400

/** One projectile in the world this step. */
export interface InFlight {
  /** What it is across steps: the same object, or a kind's one slot. */
  key: object | string
  x: number
  y: number
  z: number
  /** Going down in the water: its update returns before the box. */
  sinking: boolean
}

export interface CowerBox {
  /** The step's projectiles, after every one of them has moved. */
  update(flying: readonly InFlight[], pigs: readonly Pig[], acting: Pig): void
  /** `[pig+0x180]`. */
  boxed(pig: Pig): boolean
  /** A new battle. */
  clear(): void
}

/** Each coordinate made a whole word before the difference (0x4AE390). */
const apart = (a: number, b: number): number => Math.abs(Math.trunc(a) - Math.trunc(b))

export function createCowerBox(): CowerBox {
  const boxed = new Set<PigId>()
  let before = new Set<object | string>()

  return {
    update(flying, pigs, acting) {
      const now = new Set(flying.map((one) => one.key))
      for (const key of before) {
        if (now.has(key)) continue
        boxed.clear()
        break
      }
      before = now
      for (const one of flying) {
        if (one.sinking) continue
        for (const pig of pigs) {
          if (pig === acting) continue
          if (apart(pig.position.x, one.x) >= COWER_REACH) continue
          if (apart(originY(pig.position.y, pig.body), one.y) >= COWER_REACH) continue
          if (apart(pig.position.z, one.z) >= COWER_REACH) continue
          boxed.add(pig.id)
        }
      }
    },
    boxed: (pig) => boxed.has(pig.id),
    clear() {
      boxed.clear()
      before = new Set()
    }
  }
}
