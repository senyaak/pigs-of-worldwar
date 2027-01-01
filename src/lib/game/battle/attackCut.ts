// WHAT A HIT CALLS OFF OF THE ACTING PIG'S PRESS (`damage/hit-cancels-attack.md` in
// the disasm repo; docs/facts/weapons/bursts.md). Two things do it, each its own part:
// the hurt by the pig's flags, the throw by the clip it puts on. A burst's is the
// bullets' own (lib/game/bullets.ts `cut`), a door's clip's doorCut.ts beside this.

import { handling } from '../events'
import type { Pig } from '../game'
import { ANIM } from '../locomotion'
import { WEAPON_TABLE, weaponOf } from '../weapons'
import type { BattleCore } from './core'
import { inTheDoor } from './doorClip'

/** The clips `Pig::Attack` puts on (0x46971A). */
const ATTACK_CLIPS: ReadonlySet<number> = new Set(
  WEAPON_TABLE.map((_, skill) => weaponOf(skill).attackClip).filter((clip) => clip >= 0)
)

/**
 * **The hurt**: a shot still in its fuse never leaves (0x467BE8, lib/game/attack.ts),
 * nor does a skill go off that counts the fuse itself, since `Pig::Fire` raises the
 * one pending shot for all of them (0x469374); nor does one that acts at its clip's
 * end, its clip begun (0x467BDB, lib/game/gesture.ts).
 */
const callOff = (core: BattleCore): void => {
  const { attack, swings, heals, pockets, hides, sacrifice, firstAid, shockwave, airStrike } = core
  for (const pressed of [attack, swings, heals, pockets, hides, sacrifice, firstAid, shockwave, airStrike]) pressed.hurt()
}

/**
 * **The throw**: 0x470C70 plays FLYING over whatever the pig wears (0x470CF5), so
 * what the clip's own events were to do — the grenade, the charge, the blade's blows,
 * the hands, a sound — is not done (§ The clip mid-way).
 */
const cutClip = (core: BattleCore, acting: Pig): void => {
  const { anim, attack, swings, heals, pockets, hides, state } = core
  const { index } = anim.wornBy(acting)
  if (index !== null && ATTACK_CLIPS.has(index) && anim.animating(acting)) anim.setClip(acting, ANIM.EJECTED)
  attack.thrown(acting, state.holding)
  swings.thrown(acting)
  heals.thrown()
  pockets.thrown()
  hides.thrown()
}

/** What the press hears on the battle's bus. */
export const listenAttackCut = (core: BattleCore): void => {
  const { game, state } = core
  core.bus.on(
    handling({
      // On every hurt but one of exactly 0 (0x467B7F).
      hurt: ({ pig }) => {
        if (pig === game.currentPig.id) callOff(core)
      },
      flung: ({ pig }) => {
        const acting = game.currentPig
        if (pig === acting.id && !inTheDoor(state, acting)) cutClip(core, acting)
      }
    })
  )
}
