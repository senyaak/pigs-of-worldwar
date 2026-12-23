// A battle where nobody climbs, hides, flies or comes down: the parts of the core
// that the walk after a landing reads (lib/game/battle/dropAndShove.ts) at rest,
// for a spec that stubs the battle and has a pig land, hurt or get out.

/** Nobody on the way into or out of another pig's vehicle (lib/game/ejectPig.ts). */
export const noEjects = () => ({
  live: () => 0,
  has: () => false,
  climbingIn: () => false,
  leaving: () => false,
  cutThrown: () => null
})

/** The parts of the core, fresh each time. */
export const quietWalk = () => ({
  ejects: noEjects(),
  jetpack: { holds: () => false },
  dropIn: { live: () => [], running: () => false },
  hides: { decoys: () => [] },
  holds: { passes: () => false },
  corpses: { playingOut: () => false, takeSpin: () => 0 },
  tumbles: { has: () => false }
})
