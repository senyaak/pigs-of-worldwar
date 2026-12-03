// How the remake carries the exe's particle colour into its own blend: the
// colour a setter particle shows, and how solid it is, at an age (the law is
// lib/game/particleDraw.ts).
//
// Pure, with no three.js in it, so a unit spec can hold it to the exe's numbers.
//
// The exe ADDS a particle and fades its colour to nothing over the hundred ticks
// (`particleChannel`). The remake lays its smoke over the map instead, the way it
// draws every particle (`three/effects.ts`, `drape`), and laid over, a colour
// going to black is a puff going black, not going away. So the colour is held at
// the one the draw gives at birth and the same linear fade goes onto the opacity:
// the exe's fade, carried into the remake's blend.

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
