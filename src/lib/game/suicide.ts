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
// fifty. It simply dies.
//
// Pure, seconds, game space — like the rest of lib/game.

import { SUICIDE_EFFECT_ID, burst } from './blast'
import { blastReach } from './grenade'
import type { BlastWorld } from './blast'
import { die, hurtPig, isDead } from './health'
import { originY } from './body'
import { clipSeconds } from './clips'
import type { ClipTiming } from './clips'
import { spend } from './inventory'
import { SKILL } from './skills'
import { weaponOf } from './weapons'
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
  /** How long every clip runs — the gesture is timed off clip 81 the way a
   * heal is off 78 (lib/game/clips.ts). */
  clips: ClipTiming[]
  /** The camera the arm puts on the blast, in mode 2 (lib/game/blastCamera.ts). */
  camera: Pick<BlastCamera, 'blast'>
}

export interface Sacrifice {
  /** The fire key, with skill 51 in hand. False when one is already running.
   * True STARTS the gesture; the pig is still alive when this returns. */
  begin(pig: Pig): boolean
  /** Whether the gesture is running — the pig is committed for its length. */
  running(): boolean
  /** Count the clip down, and blow up at the end of it. */
  update(delta: number): void
  /** A new turn, or a warp. A gesture cut short still goes off: the charge was
   * spent at the press, the same rule the heal's `reset` follows. */
  reset(): void
}

export function createSacrifice(world: SacrificeWorld, emit: Emit): Sacrifice {
  /** The pig doing it and the seconds of clip left, or null. */
  let pending: { pig: Pig; left: number } | null = null

  /** The pig out of the world, then the bang — the exe's own order, and the
   * order is the whole of why it does not take its own fifty: `burst` passes
   * over anything already dead. */
  const blowUp = (): void => {
    if (!pending) return
    const { pig } = pending
    pending = null
    const at = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
    if (!isDead(pig)) {
      // The training ground's floor keeps a dummy pig at one point, and it
      // applies here as everywhere: on CAMP the gesture goes off and the pig
      // walks away from it (lib/game/health.ts, TRAINING_FLOOR).
      const outcome = hurtPig(pig, pig.health, world.training, emit)
      emit({ kind: 'damaged', at, amount: pig.health, pig: pig.id, blow: true })
      // The gesture is no `TakeDamage` in the exe: the arm takes the pig out of
      // the world itself (`weapons/suicide.md`, 0x47CBD7..0x47CC01).
      if (outcome !== 'spared') {
        die(pig)
        emit({ kind: 'killed', pig: pig.id, by: pig.id })
      }
    }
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

  return {
    begin(pig) {
      if (pending) return false
      // The press mutters first (lib/game/pressMutter.ts, 0x469547).
      pressMutter(pig, emit)
      spend(pig.carrying, SKILL.SUICIDE)
      // Clip **81** is the record's own attack clip for skill 51, and the
      // archive's name for it is "Hari Kiri" (`weapons/mines.md` has the
      // twenty-four-clip offset that reads it). **The exe plays the clip
      // through and blasts at its END**: the arm is not run at the press but
      // when the attack sequence runs out, after one pass of clip 81 (53
      // frames after the fuse), through the end-of-sequence path 0x473600
      // into the fire routine 0x479F60 (0x46E704 for a pig on foot) — `[exe]`
      // `weapons/fire/press-camera.md` § How long it lasts, and
      // `weapons/suicide.md`. `hide.ts` lands the same clip's deed at its end
      // by the same path.
      const clip = weaponOf(SKILL.SUICIDE).attackClip
      emit({ kind: 'clip', pig: pig.id, index: clip, once: true })
      pending = { pig, left: clipSeconds(world.clips[clip]) }
      // A world with no clips to time (a bare spec) has no beat to wait for.
      if (pending.left <= 0) blowUp()
      return true
    },
    running: () => pending !== null,
    update(delta) {
      if (!pending) return
      pending.left -= delta
      if (pending.left <= 0) blowUp()
    },
    reset() {
      blowUp()
    }
  }
}
