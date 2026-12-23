// A DEAD PIG GETS UP WHEN A BUILDING IT IS STILL LISTED IN BREAKS — a defect of
// the exe, built as it has it (docs/facts/exe-fixes.md; `objects/dead-pig-put-out.md`
// in the disasm repo).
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
  corpses: Pick<Corpses, 'forget'>
  /** The mount it died in, if it did, lets its body go: bit 0 of `[body+0x44]`
   * down and drawn again (0x46A7B1, 0x46A788; lib/game/indoors.ts, `clear`). */
  indoors: Pick<Indoors, 'clear'>
}

export interface Revival {
  /**
   * State 0 over whatever this pig was in; nothing for one alive on the field.
   *
   * Its health stays what it was, 0 for a dead one (0x467D96, 0x46823C) and the
   * respawn's for one waiting in a death match, whose spawn point stays taken
   * (0x46784B is the drop-in's; lib/game/respawn.ts).
   */
  revive(pig: Pig): void
}

export function createRevival({ game, anim, corpses, indoors }: RevivalWorld, emit: Emit): Revival {
  return {
    revive(pig) {
      const waiting = game.waiting(pig)
      if (!isDead(pig) && !waiting) return
      // Off the scene since its body was gone: one still dying never left it.
      const undrawn = pig.gone || waiting
      corpses.forget(pig)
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
