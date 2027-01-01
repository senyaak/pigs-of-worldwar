// SUICIDE — skill 51, the one thing in the kit that spends the pig.
//
// The ENGINEER, the SABOTEUR and the SNIPER each carry one (lib/game/kits.ts),
// and it is the only skill whose arm never makes a projectile. Read out of the
// exe 2026-09-01, arm **0x47CBA0** off the fire table at 0x47CF8C
// (weapons/suicide.md), and it is short. The pig's own sound is stopped
// (0x47cba0) and sound 13 of sfxday.srl, E_1000P, plays at full volume where
// it stands (0x47cbcd). Then the pig is TAKEN OUT: its health zeroed, its
// state set to removed and its body put out of the physics
// (0x47cbd7..0x47cbe8), and it is unlinked, stilled and taken off the world's
// awake list (0x47cbf3..0x47cc01). Only then is the blast made where it stood
// (0x47cc06, 0x47cc3d): effect 0x56, a range of 0x800, 0x1450 in the field no
// reader is known for, and 0x1900 of damage. The camera goes to the blast in
// mode 2 (0x47cc58), 0xFA0 is handed to 0x49F6D0 (0x47cc77), and the pig's
// team counter is copied onto the pig and goes up by one (0x47cc8a).
//
// So: **fifty points over a field of 2048, and a RANGE argument of 5200 — the
// widest thing in the game** — with no row behind any of it. The three
// numbers are literals in the instruction stream, which is why this file
// carries them rather than `grenade.ts`: there is no projectile and therefore
// no row to read them off.
//
// And the pig is gone BEFORE the blast is spawned, in that order, which is
// what settles the question the arm is really asked: it does not take its own
// fifty. Nor does it die the way a hurt pig does: the arm calls neither
// `TakeDamage`, nor the kill handler, nor the death dispatcher, so it is
// REMOVED, state 8 (`weapons/suicide.md` § State 8; lib/game/health.ts,
// `remove`) — no corpse, no dying, and nobody's kill.
//
// Pure, seconds, game space — like the rest of lib/game.

import { SUICIDE_EFFECT_ID, burst } from './blast'
import { blastReach } from './grenade'
import type { BlastWorld } from './blast'
import { isDead, remove } from './health'
import { originY } from './body'
import type { ClipTiming } from './clips'
import { createGesture } from './gesture'
import type { Gesture } from './gesture'
import { SKILL } from './skills'
import type { Pig } from './game'
import type { Emit } from './events'
import { pressMutter } from './pressMutter'
import type { BlastCamera } from './blastCamera'

/**
 * **Fifty points at the core** — `0x1900` = 6400 in 128ths, the same figure
 * TNT carries. Pushed as `0x487AD0`'s last argument (0x47cc26).
 */
export const SACRIFICE_DAMAGE = 6400

/**
 * …and the field it falls off over, `0x800` = 2048 — argument 4, the one the
 * repo has counted as the RANGE everywhere else (lib/game/grenade.ts,
 * `Lob.blast`). Twice a grenade's, the same as TNT's.
 */
export const SACRIFICE_BLAST = 2048

/**
 * …and how hard it THROWS: `0x1450` = **5200**, argument 6 — the FORCE
 * column, which was written down here as "the field this engine does not
 * read" for one afternoon and is read now (lib/game/blast.ts, `flingSpeed`).
 * TNT's own, which is the right company for a fifty-point charge.
 */
export const SACRIFICE_FORCE = 5200

export interface SacrificeWorld extends BlastWorld {
  /** How long every clip runs: the blast is at the end of clip 81
   * (lib/game/gesture.ts). */
  clips: ClipTiming[]
  /** The camera the arm puts on the blast, in mode 2 (lib/game/blastCamera.ts). */
  camera: Pick<BlastCamera, 'blast'>
}

/** The press, the ten-frame fuse, clip 81 — "Hari Kiri" in the archive
 * (`weapons/mines.md`) — and the blast at its END (lib/game/gesture.ts;
 * `weapons/suicide.md`). The pig is alive until then. */
export type Sacrifice = Gesture

export function createSacrifice(world: SacrificeWorld, emit: Emit): Sacrifice {
  /** The pig out of the world, then the bang — the exe's own order, and the
   * order is the whole of why it does not take its own fifty: `burst` passes
   * over anything already dead. */
  const blowUp = (pig: Pig): void => {
    const at = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
    // No `TakeDamage`: the arm takes the pig out of the world itself
    // (0x47CBD7..0x47CC01), so the training ground's floor, which is
    // `TakeDamage`'s, does not hold it here.
    if (!isDead(pig)) remove(pig, emit)
    burst(
      at,
      {
        damage: SACRIFICE_DAMAGE,
        reach: blastReach(SACRIFICE_BLAST),
        effect: SUICIDE_EFFECT_ID,
        force: SACRIFICE_FORCE
      },
      world,
      emit,
      pig.id
    )
    // …and then the camera on the blast, mode 2: `0x49EC20(effect)` and
    // `0x49F740(2, 0)` come after the effect is made (0x47CC4D, 0x47CC67;
    // `weapons/fire/follow-camera.md`).
    world.camera.blast(pig)
  }

  const gesture = createGesture({ skill: SKILL.SUICIDE, clips: world.clips, act: blowUp }, emit)

  return {
    ...gesture,
    begin(pig) {
      if (gesture.running()) return false
      // The press mutters first (lib/game/pressMutter.ts, 0x469547).
      pressMutter(pig, emit)
      return gesture.begin(pig)
    }
  }
}
