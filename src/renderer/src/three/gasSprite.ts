// How ONE puff of a gas cloud is laid out on screen (lib/game/gasPuffs.ts has
// the puffs themselves).
//
// Pure, with no three.js in it, so a unit spec can hold it to the exe's numbers;
// `three/effects.ts` puts what this returns on a sprite and nothing else.
//
// It is ADDED to the picture as the exe adds it (flags 0x5A, 0x489D9D;
// `effects/gas-cloud.md` § How a puff looks), so it only lightens, and its fade
// is its colour's.

import { moteSize } from '../../../lib/game/motes'
import type { Mote } from '../../../lib/game/motes'
import { particleWidthOn } from '../../../lib/game/particleDraw'
import { moteGlow } from './moteSprite'
import type { MoteSprite } from './moteSprite'

/** Lay one out on a screen `height` pixels tall. */
export const gasSprite = (one: Mote, height: number): MoteSprite => ({
  ...moteGlow(one),
  width: particleWidthOn(moteSize(one), height)
})
