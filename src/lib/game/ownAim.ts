// A PIG'S WEAPON OUT, and THE PIG'S OWN AIM under it: the exe's two fields
// `[pig+0x2FD]` and `[pig+0x304]`, a pair per pig, kept from turn to turn.
//
// On foot the own aim is what the sights show. In a seat the sights point the
// mount's barrel, and the own aim is what the pig's own weapon is fired at
// (lib/game/seatShot.ts). `[exe]` `weapons/heal-from-vehicle.md` § The computer's
// aim with 17 and 33, from a vehicle, every writer of both:
//
// - A DRAW raises the byte. On foot it also sets the aim, level or 45° up
//   (0x469125..0x469146, 0x4691A5), and a weapon that does not aim is put to 0 as
//   its draw ends (0x46E7C6..0x46E7EE → 0x46A942). That is written at the draw here:
//   nothing is used before its end (0x467A92..0x467AA2), and a put-away during it
//   levels the aim too. In a seat it lifts the barrel alone (0x4691C6..0x469250).
// - The PITCH KEYS move the aim with the weapon out (0x46A821..0x46A942).
// - A PUT-AWAY asks for the byte first (0x46915C, 0x4692B6) and lowers it: on
//   foot the aim is levelled (0x4691A5), in a seat the barrel is
//   (0x469317..0x46932B, 0x46934E) and the aim stays.
// - Some USES lower the byte themselves and touch neither: the throw of the last
//   round (0x47B287..0x47B298) and the others in `letGo`. The put-away after
//   them finds nothing out and leaves, so the aim, and in a seat the barrel, stay
//   where the use had them: up after the last round thrown, level after the
//   others, whose weapons do not aim.
//
// Getting in or out writes neither. A hit that knocks the weapon out of the hand
// lowers the byte too (0x4723DE, 0x472439, 0x472494): `[gap]`, the remake puts
// the weapon away there.
//
// Pure. 4096ths, positive up.

import { AIM_LIMIT, readyAim } from './aim'
import type { Pig } from './game'
import { weaponOf } from './weapons'

export interface OwnAim {
  /** The pig's own aim. */
  of(pig: Pig): number
  /** Whether its weapon is out. */
  out(pig: Pig): boolean
  /** The weapon comes out. */
  draw(pig: Pig, skill: Pig['holding'], seated: boolean): void
  /** The aim put at an angle: on foot, where the sights are. */
  set(pig: Pig, angle: number): void
  /** The aim moved by the pitch keys' change, in a seat. */
  move(pig: Pig, change: number): void
  /** The weapon goes away. False when none was out: then nothing is levelled. */
  putAway(pig: Pig, seated: boolean): boolean
  /** The use itself takes the weapon out of the hand, and levels nothing: the last
   * round thrown (0x47B298), a charge laid (0x47B42A), a turn's second mine
   * (0x47B37F), 58 and 59 called (0x47CD3F, 0x47CD6B). */
  letGo(pig: Pig): void
}

interface Kept {
  out: boolean
  aim: number
}

export function createOwnAim(): OwnAim {
  const kept = new Map<Pig['id'], Kept>()
  // Level and empty-handed at first (0x466D71, 0x4674EB).
  const of = (pig: Pig): Kept => kept.get(pig.id) ?? { out: false, aim: 0 }
  const change = (pig: Pig, to: Partial<Kept>): void => {
    kept.set(pig.id, { ...of(pig), ...to })
  }
  return {
    of: (pig) => of(pig).aim,
    out: (pig) => of(pig).out,
    draw(pig, skill, seated) {
      if (seated) change(pig, { out: true })
      else change(pig, { out: true, aim: weaponOf(skill).aims ? readyAim(skill) : 0 })
    },
    set: (pig, angle) => change(pig, { aim: angle }),
    // ±0x3FF, the pig's own limits (0x46A82F..0x46A846).
    move: (pig, by) => change(pig, { aim: Math.max(-AIM_LIMIT, Math.min(AIM_LIMIT, of(pig).aim + by)) }),
    putAway(pig, seated) {
      if (!of(pig).out) return false
      change(pig, seated ? { out: false } : { out: false, aim: 0 })
      return true
    },
    letGo: (pig) => change(pig, { out: false })
  }
}
