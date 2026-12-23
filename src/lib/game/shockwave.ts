// SHOCKWAVE — skill 56, the ACE's unlimited push.
//
// Only class 16, the ACE, carries it (lib/game/kits.ts), and the ACE is an
// enemy on FINAL; a player gets one only by stealing it: a death spills no kit
// slot, and the random drop that lists it never makes a crate on a shipped map
// (docs/facts/weapons/reachable.md). Read in
// `weapons/fire/hero-five.md`, the arm **0x47CCA0** off the fire table at
// 0x47CF8C, and it is the SUICIDE's arm (lib/game/suicide.ts) with the pig
// left standing:
//
// - the same sound first, E_1000P (0x47CCBE), and the same burst id 0x56 —
//   so it looks and sounds like the suicide's (`SUICIDE_EFFECT_ID`);
// - **fifteen points over a field of 2048, at a FORCE of 9750**, the hardest
//   throw in the game (0x47CD06) — literals in the instruction stream, as the
//   suicide's are, so they live here and not on a row;
// - and none of the suicide's three removal calls — the pig stays in the
//   world — yet **the shockwave neither hurts nor throws the pig that used
//   it**. Just before the burst the arm sets the user's flash timer to 2
//   (0x47CCC8) and takes its body out of the physics (0x47CCD6); the burst
//   sweeps once, on its first update, which comes with that timer at 2 or 1,
//   never at the 0 that puts the body back, and the sweep's candidate builder
//   skips a body out of the physics (0x406A3F). Everyone else in reach takes
//   the share and the throw.
//
// WHEN it lands is the exe's shape, the same as the MEDIC kit's
// (lib/game/firstAid.ts): the press is `Pig::Fire`'s arm 0x469501, which asks
// for the press view and nothing else (no mutter, `weapons/fire/
// press-camera.md`); the ten-frame fuse; `Pig::Attack` spends the slot and
// puts clip 81 on (0x469751, `skills/notes.md`); and the arm runs when the
// clip has played out, through the end-of-sequence byte map that hands 56 to
// the fire dispatcher (0x473638, `weapons/espionage.md`).
//
// The arm then asks for camera mode 2 and hands the camera nothing (0x47CD26),
// so the pig that used it stays the view's subject (`weapons/fire/
// shockwave-camera.md`; lib/game/blastCamera.ts, `stand`).
//
// Pure, seconds, game space — like the rest of lib/game.

import { SUICIDE_EFFECT_ID, burst } from './blast'
import type { BlastWorld } from './blast'
import { blastReach } from './grenade'
import { originY } from './body'
import { amountOf, spend } from './inventory'
import { SKILL } from './skills'
import { weaponOf } from './weapons'
import { FIRE_FUSE } from './shot'
import { clipSeconds } from './clips'
import type { ClipTiming } from './clips'
import type { Pig } from './game'
import type { Emit } from './events'
import { SHOCKWAVE_HOLD } from './launchHold'
import type { LaunchHolds } from './launchHold'
import type { BlastCamera } from './blastCamera'

/** **Fifteen points at the core** — `0x780` = 1920 in 128ths, the last
 * argument the arm hands the burst (0x47CD06). */
export const SHOCKWAVE_DAMAGE = 1920

/** …over the suicide's own field, `0x800` = 2048 — argument 4, the one the
 * repo counts as the RANGE (lib/game/suicide.ts, `SACRIFICE_BLAST`). */
export const SHOCKWAVE_BLAST = 2048

/** …and how hard it THROWS: `0x2616` = **9750**, argument 6, the FORCE — the
 * largest in the game, against SUPER TNT's 6500 (lib/game/blast.ts,
 * `flingSpeed`). */
export const SHOCKWAVE_FORCE = 9750

export interface ShockwaveWorld extends BlastWorld {
  /** How long every clip runs — the burst lands at the end of clip 81. */
  clips: ClipTiming[]
  /** The camera the arm asks for mode 2 (lib/game/blastCamera.ts). */
  camera: Pick<BlastCamera, 'stand'>
  /** What keeps the user out of its own burst (lib/game/launchHold.ts). */
  holds: Pick<LaunchHolds, 'raise'>
}

export interface Shockwave {
  /** The fire key, with skill 56 in hand. False while one is already under
   * way; otherwise the fuse is lit, and it never refuses — there is no
   * target to miss. */
  begin(pig: Pig): boolean
  /** Whether a use is under way — the fuse or the clip. The pig is committed
   * for the whole of it. */
  running(): boolean
  /** Count the fuse and the clip down, and set the burst off at the end. */
  update(delta: number): void
  /** The pig using it was hurt, for any amount but none: a
   * shockwave still in its fuse never goes off (`Attack.hurt`, lib/game/attack.ts). */
  hurt(): void
  /** A new turn, or a warp. A use cut short still goes off: the press was
   * answered, the rule the other gestures follow (lib/game/suicide.ts). */
  reset(): void
}

export function createShockwave(world: ShockwaveWorld, emit: Emit): Shockwave {
  /** The pig using it, which stage it is in, and the seconds left of that. */
  let pending: { pig: Pig; stage: 'fuse' | 'clip'; left: number } | null = null

  /** The fuse is out: `Pig::Attack` spends the slot and puts clip 81 on. */
  const attack = (pig: Pig): number => {
    spend(pig.carrying, SKILL.SHOCKWAVE)
    const clip = weaponOf(SKILL.SHOCKWAVE).attackClip
    emit({ kind: 'clip', pig: pig.id, index: clip, once: true })
    return clipSeconds(world.clips[clip])
  }

  /** The clip is out: the arm. The burst is centred on the pig, and the pig
   * is out of its sweep — the arm takes its body out of the physics as a shot's
   * does, for two frames (`weapons/fire/hero-five.md` § 56, 0x47CCC8, 0x47CCD6,
   * 0x406A3F; lib/game/launchHold.ts) — so it hurts and throws everybody in reach
   * but the user. */
  const land = (pig: Pig): void => {
    const at = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
    world.holds.raise(pig, undefined, SHOCKWAVE_HOLD)
    burst(
      at,
      {
        damage: SHOCKWAVE_DAMAGE,
        reach: blastReach(SHOCKWAVE_BLAST),
        effect: SUICIDE_EFFECT_ID,
        force: SHOCKWAVE_FORCE
      },
      world,
      emit,
      pig.id
    )
    // …and then mode 2, the pig still the camera's subject (0x47CD26).
    world.camera.stand(pig)
    // A slot a crate handed over runs out; the last one puts the hands away
    // when the clip ends (0x46E3EE, `weapons/melee.md`), as the MEDIC's does.
    if (amountOf(pig.carrying, SKILL.SHOCKWAVE) === 0) pig.holding = null
  }

  /** Run whatever is left, at once. */
  const finish = (): void => {
    if (!pending) return
    const { pig, stage } = pending
    pending = null
    if (stage === 'fuse') attack(pig)
    land(pig)
  }

  return {
    begin(pig) {
      if (pending) return false
      pending = { pig, stage: 'fuse', left: FIRE_FUSE }
      return true
    },
    running: () => pending !== null,
    update(delta) {
      if (!pending) return
      pending.left -= delta
      if (pending.left > 0) return
      if (pending.stage === 'fuse') {
        // What overran the fuse comes off the clip, so the two add up.
        const over = -pending.left
        pending.stage = 'clip'
        pending.left = attack(pending.pig) - over
        // A world with no clips to time (a bare spec) has no clip to wait for.
        if (pending.left > 0) return
      }
      finish()
    },
    hurt() {
      if (pending?.stage === 'fuse') pending = null
    },
    reset: finish
  }
}
