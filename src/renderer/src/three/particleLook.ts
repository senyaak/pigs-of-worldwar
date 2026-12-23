// How the remake carries the exe's particle colour into its own blend: the
// colour a setter particle shows, and how solid it is, at an age (the law is
// lib/game/particleDraw.ts).
//
// Pure, with no three.js in it, so a unit spec can hold it to the exe's numbers.
//
// The exe ADDS a particle and fades its colour to nothing over the hundred ticks
// (`particleChannel`). The remake lays a particle in its soft blob (three/effects.ts,
// `buildPuffTexture`) over the map instead, and laid over, a colour
// going to black is a puff going black, not going away. So the colour is held at
// the one the draw gives at birth and the same linear fade goes onto the opacity:
// the exe's fade, carried into the remake's blend (`particleLook`). A particle
// the remake adds as the exe does keeps the exe's own fade (`particleGlow`).

import { PARTICLE_DEAD, particleChannel } from '../../../lib/game/particleDraw'

/** What a particle's colour comes to on screen. */
export interface ParticleLook {
  /** 0..1 a channel. */
  colour: [number, number, number]
  opacity: number
}

/** A particle of five-bit `colour` at brightness a10, `age` ticks into its life. */
export function particleLook(colour: readonly [number, number, number], brightness: number, age: number): ParticleLook {
  return {
    colour: [
      particleChannel(colour[0], brightness, 0) / 255,
      particleChannel(colour[1], brightness, 0) / 255,
      particleChannel(colour[2], brightness, 0) / 255
    ],
    opacity: Math.max(0, (PARTICLE_DEAD - age) / PARTICLE_DEAD)
  }
}

/**
 * …and the exe's own blend, for a particle the remake ADDS as the exe does
 * (flags 0x5A, 0x489D9D; `effects/particle-setter.md`): the draw's colour at
 * this age, fading to nothing, whole. Added, a colour going to black is a
 * particle going away, so nothing is put on the opacity. Every particle in
 * the original's own puffs is drawn this way (three/moteSprite.ts, `moteGlow`;
 * three/puffPool.ts).
 */
export function particleGlow(colour: readonly [number, number, number], brightness: number, age: number): ParticleLook {
  return {
    colour: [
      particleChannel(colour[0], brightness, age) / 255,
      particleChannel(colour[1], brightness, age) / 255,
      particleChannel(colour[2], brightness, age) / 255
    ],
    opacity: 1
  }
}
