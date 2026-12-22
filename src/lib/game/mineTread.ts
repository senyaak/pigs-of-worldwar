// A PIG'S FEET FINDING A MINE: which of its steps set off what is under it.
//
// The exe asks it in the per-pig movement update (0x46BFD9), and only once two
// arms before it have let the step through. A step that comes DOWN into water
// (0x46BC87), one from dry ground into water (0x46BD0E..0x46BD18) and one out
// of the water onto dry ground (0x46BD16, 0x46BE8C) each end in the water's own
// business and never reach the mine; every other step of a pig on its feet does,
// one that stays in the water included (`weapons/wet-mine-tiles.md`). So a mine
// in shallow water waits for the second step of whoever wades onto it.
//
// "Water" is what the tile shows now (lib/game/mines.ts, `wet`): the mine tiles
// the side on turn sees are dry ground to its feet.
//
// A pig in the air finds none this way: what its body TOUCHES is
// lib/game/mineContact.ts's, which asks no water at all.
//
// Pure, like the rest of lib/game.

import type { Pig } from './game'
import type { Mines } from './mines'
import { TrippedBy } from './trippedMine'

/** Where a pig stood at the end of its last step, and whether on its feet. */
interface Stood {
  x: number
  z: number
  down: boolean
}

export interface MineTread {
  /**
   * One step of a pig that has just been moved: `down`, whether it stands on
   * its feet. True when it has set a mine off.
   */
  step(pig: Pig, down: boolean): boolean
  /** The pig is not on the map to stand anywhere: dead, or inside something. */
  forget(pig: Pig): void
}

export function createMineTread(mines: Pick<Mines, 'tread' | 'buried' | 'wet'>): MineTread {
  const stood = new Map<Pig, Stood>()

  /** Whether this step ends in the water's own arms, short of the mine's. */
  const waters = (before: Stood, x: number, z: number): boolean => {
    const wet = mines.wet(x, z)
    if (!before.down) return wet
    return mines.wet(before.x, before.z) !== wet
  }

  return {
    step(pig, down) {
      const { x, z } = pig.position
      // A pig met for the first time has stood where it stands.
      const before = stood.get(pig) ?? { x, z, down }
      stood.set(pig, { x, z, down })
      if (!down || !mines.buried(x, z) || waters(before, x, z)) return false
      return mines.tread(x, z, TrippedBy.Pig)
    },
    forget(pig) {
      stood.delete(pig)
    }
  }
}
