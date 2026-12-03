// What the draw makes of ONE particle of the setter 0x486B30: how wide it is
// and its colour, by the particle path of `Effect::Draw` (0x489CA8;
// `effects/particle-setter.md`, § What the draw makes of it, and
// `library/notes.md`, § The SIZE unit, in the disasm repo).
//
// Every setter particle goes through this one law, whatever effect laid it:
// the smoke jets (lib/game/smokeJets.ts) and the jetpack's exhaust and puff
// (lib/game/packSmoke.ts) alike. Pure.

import { SPRITE_FOCAL } from './cloud'

/** The age a particle dies at (0x48A783), and the hundred its fade runs over. */
export const PARTICLE_DEAD = 100

/**
 * How wide a particle is drawn, world units, edge to edge, for the size law's
 * value `size` — `a1·10 + a2·age/10`, a1 the size at birth and a2 its signed
 * growth: the draw takes it `× 6000` (0x489D01..0x489D16) in the size unit every
 * effect sprite shares, a 480th of a world unit (`library/notes.md`, § The SIZE
 * unit). So 12.5 world units for each of the law's.
 */
export const particleWidth = (size: number): number => (size * 6000) / SPRITE_FOCAL

/**
 * A colour channel as the draw makes it, 0..255: `c × a10 × (100 − age) / 256`
 * (0x489CD7..0x489D90 — the brightness a10 times what is left of the life, over
 * 16, then the five-bit channel times that, over 16). So it fades linearly to
 * nothing over the hundred ticks.
 */
export const particleChannel = (c: number, brightness: number, age: number): number =>
  Math.trunc((c * Math.trunc((brightness * (PARTICLE_DEAD - age)) / 16)) / 16)
