// A battle that holds nobody back: every part `Pig::MayAct` reads of it
// (lib/game/battle/mayAct.ts) at rest, for a spec that stubs the battle and
// presses FIRE or moves the aim. A spec lays its own parts over these, so what
// holds a pig there is what the spec is about.

import { createLocomotion } from '../src/lib/game/locomotion'
import { terrain } from './fixture'

const still = { running: () => false }

/** The parts of the core, fresh each time. */
export const quietGate = () => ({
  // Dry ground, on foot, no building or hull about, no pack to put on.
  drowning: { soaked: () => 0 },
  indoors: { inside: () => null, holdsBody: () => false, all: () => [], hanging: () => false },
  jetpack: { holds: () => false, worn: () => true, bailable: () => false, live: () => false },
  // No draw clip to wait for.
  clips: [],
  swings: still,
  heals: still,
  pockets: still,
  hides: still,
  sacrifice: still,
  firstAid: still,
  shockwave: still,
  airStrike: still
})

/** The hands' and the feet's state of a pig standing with its weapon drawn. */
export const standing = () => ({ readying: 0, loco: createLocomotion(terrain(() => 0), 0, 0, 0) })
