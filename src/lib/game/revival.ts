// A DEAD PIG GETS UP WHEN A BUILDING IT IS STILL LISTED IN BREAKS, OR WHEN A BLOW
// KNOCKS IT DOWN — defects of the exe, built as it has them
// (docs/facts/exe-fixes.md; `objects/dead-pig-put-out.md`,
// `damage/blade-on-corpse.md`, `damage/dying-body.md` in the disasm repo).
//
// The putter-out 0x46A5B0, which a building's and a vehicle's finish call on
// every pig of their list, never reads the pig's state: it writes state 0
// (0x46A5EB) over a dying, a gone or a waiting one, draws it (0x46A788), and puts
// it back in the physics (0x46A7B1). A pig is on such a list dead when it left the
// mount without being taken off it: through 60 into a vehicle, or hurt while it
// climbed in (lib/game/indoors.ts). Where it is put, and that it then flies, is
// lib/game/wreck.ts's; that it dies again at the turn's end is the pass's, like
// any pig's under a point (lib/game/reaction.ts).
//
// The knockdown 0x470C70 never reads the state either: it writes state 5 (0x470C88)
// and clears the body's bit 0 (0x470D04..0x470D09), and the settle then writes 0
// (0x471539..0x471544). Who calls it on a dead pig, each with its own idea of which:
//
// - a blade, on one in state 6 or 7 (0x475C05..0x475C29; lib/game/strikes.ts);
// - a round, on one still in the physics, so in 6 alone (lib/game/bullets.ts);
// - a hull running it over, the same (lib/game/ram.ts).
//
// In the remake it is alive from the blow on, in the air as after it: state 5 is
// not among the dead (`isDead`, lib/game/health.ts).
//
// Pure, like the rest of lib/game.

import type { Anim } from './anim'
import type { Corpses } from './corpses'
import type { Emit } from './events'
import type { Game, Pig } from './game'
import { isDead } from './health'
import type { Indoors } from './indoors'
import { ANIM } from './locomotion'

export interface RevivalWorld {
  game: Game
  anim: Anim
  corpses: Pick<Corpses, 'forget' | 'playingOut'>
  /** Take the body out of a throw a blast gave the CORPSE (lib/game/battle.ts,
   * `still`): that was the physics', and what gets it up starts a flight of its own. */
  still: (pig: Pig) => void
  /** The mount it died in, if it did, lets its body go: bit 0 of `[body+0x44]`
   * down and drawn again (0x46A7B1, 0x46A788; lib/game/indoors.ts, `clear`). */
  indoors: Pick<Indoors, 'clear'>
}

export interface Revival {
  /**
   * Whether this pig is dead with its body still in the physics: the exe's state 6,
   * whose bit 0 only the 6 → 7 edge puts up (0x46F6F4). What a round or a hull can
   * touch; the bodies of the other dead are out of every sweep (0x406A3C..0x406A42).
   */
  lying(pig: Pig): boolean
  /**
   * State 0, or the knockdown's 5, over whatever this pig was in; nothing for one
   * alive on the field.
   *
   * Its health stays what it was, 0 for a dead one (0x467D96, 0x46823C) and the
   * respawn's for one waiting in a death match, whose spawn point stays taken
   * (0x46784B is the drop-in's; lib/game/respawn.ts).
   */
  revive(pig: Pig): void
}

export function createRevival({ game, anim, corpses, still, indoors }: RevivalWorld, emit: Emit): Revival {
  return {
    lying: (pig) => isDead(pig) && !pig.gone && !corpses.playingOut(pig),
    revive(pig) {
      const waiting = game.waiting(pig)
      if (!isDead(pig) && !waiting) return
      // Off the scene since its body was gone: one still dying never left it.
      const undrawn = pig.gone || waiting
      corpses.forget(pig)
      still(pig)
      indoors.clear(pig)
      game.takeField(pig)
      pig.dead = false
      pig.gone = false
      // Out of the clip it died in; the flight it is put into wears its own
      // (0x470CF5).
      anim.setClip(pig, ANIM.IDLE)
      anim.overlay(pig, -1, 0)
      if (undrawn) emit({ kind: 'stoodUp', pig: pig.id, at: { ...pig.position }, heading: pig.heading })
    }
  }
}
