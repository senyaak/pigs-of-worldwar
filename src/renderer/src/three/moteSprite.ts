// How ONE setter particle is laid out on screen: where it stands, how wide it
// is and its colour (lib/game/motes.ts has the particles themselves).
//
// Pure, with no three.js in it, so a unit spec can hold it to the exe's numbers;
// a puff pool puts what this returns on a square and nothing else (three/puffPool.ts).
//
// It is ADDED to the picture as the exe adds every particle (flags 0x5A, 0x489D9D;
// `effects/particle-setter.md`): a colour going to black is a particle going away, so
// the draw's own colour at its age is the whole of its fade.
//
// Game space (Y-down), under the battle's converted root.

import { moteWidth } from '../../../lib/game/motes'
import type { Mote } from '../../../lib/game/motes'
import { particleChannel } from '../../../lib/game/particleDraw'

/** What one particle comes to on screen. */
export interface MoteSprite {
  /** Where it is drawn, game space: where it is. */
  x: number
  y: number
  z: number
  /** Edge to edge, world units: the square is square. */
  width: number
  /** 0..1 a channel. */
  colour: [number, number, number]
}

/** Lay one out on a screen `height` pixels tall. */
export function moteSprite(one: Mote, height: number): MoteSprite {
  const { x, y, z, age, kind } = one
  const channel = (c: number): number => particleChannel(c, kind.brightness, age) / 255
  const [r, g, b] = kind.colour
  return { x, y, z, width: moteWidth(one, height), colour: [channel(r), channel(g), channel(b)] }
}
