// A SKILL ACTED OUT, AND DONE AT THE END OF IT: 51 SUICIDE, 53 MEDIC,
// 54 PICK POCKET, 55 HIDE and 56 SHOCKWAVE. What each one does is its own file's;
// this is when.
//
// The press raises the one pending shot and its ten-frame fuse, like every
// skill's pressed through `Pig::Fire` (0x469374, 0x46937B; `weapons/fire/
// press-camera.md` § How long it lasts). The fuse out, `Pig::Attack` spends one
// of the skill (0x469751, only 52 is exempt) and puts its attack clip on
// (0x46DBC3, 0x46971A). When the clip has played out, the end of the sequence
// sends these five to the fire routine (0x473600, byte map 0x473638), and the
// last one of a skill puts the hands away (0x46E3EE).
//
// A HIT on the pig stops it either side of the clip's start, by two flags of the
// same arm (`damage/hit-cancels-attack.md`): in the fuse nothing starts and
// nothing is spent (0x467BE8); in the clip the end never comes, since the
// sequence runs only with the mid-attack flag up (0x467BDB, 0x46E127, 0x46E442).
// The clip itself runs on, with the sound in it, until a throw replaces it
// (0x470CF5).
//
// Pure, seconds, like the rest of lib/game.

import { clipSeconds } from './clips'
import type { ClipTiming } from './clips'
import type { Emit } from './events'
import { ON_THE_FRAME } from './frameClock'
import type { Pig } from './game'
import { amountOf, spend } from './inventory'
import { PHASE_UNITS } from './melee'
import { FIRE_FUSE } from './shot'
import { weaponOf } from './weapons'

export interface GestureParts {
  skill: NonNullable<Pig['holding']>
  /** How long every clip runs. */
  clips: ClipTiming[]
  /** The clip's own key-frame that does something, and the phase it is at. */
  key?: { phase: number; run: (pig: Pig) => void }
  /** What the skill does, at the clip's end. */
  act: (pig: Pig) => void
}

export interface Gesture {
  /** The press: the fuse is lit. False while one is already under way. */
  begin(pig: Pig): boolean
  /** Whether one is under way, the fuse or the clip: the pig is committed for
   * the whole of it. */
  running(): boolean
  /** Count the fuse and the clip down, and do the skill at the end. */
  update(delta: number): void
  /** The pig was hurt, for any amount but none: whatever was to come of the
   * press does not. */
  hurt(): void
  /** The pig was thrown, and the flight's clip took the place of its own. */
  thrown(): void
  /** A new turn, or a warp. One cut short still goes through: the press was
   * answered. */
  reset(): void
}

enum Stage {
  Fuse = 'fuse',
  Clip = 'clip'
}

interface Pending {
  pig: Pig
  stage: Stage
  /** Seconds left of the stage. */
  left: number
  /** The clip's whole length, once it is on. */
  total: number
  /** Whether the clip's key-frame is still to come. */
  keyOwed: boolean
  /** Called off by a hit: only the clip is left, and nothing at its end. */
  off: boolean
}

export function createGesture({ skill, clips, key, act }: GestureParts, emit: Emit): Gesture {
  let pending: Pending | null = null

  /** `Pig::Attack`; the clip's length, seconds. */
  const attack = (pig: Pig): number => {
    spend(pig.carrying, skill)
    const clip = weaponOf(skill).attackClip
    emit({ kind: 'clip', pig: pig.id, index: clip, once: true })
    return clipSeconds(clips[clip])
  }

  /** The end of the sequence. */
  const land = (pig: Pig): void => {
    act(pig)
    if (amountOf(pig.carrying, skill) === 0) pig.holding = null
  }

  return {
    begin(pig) {
      if (pending !== null && !pending.off) return false
      pending = { pig, stage: Stage.Fuse, left: FIRE_FUSE, total: 0, keyOwed: key !== undefined, off: false }
      return true
    },
    running: () => pending !== null && !pending.off,
    update(delta) {
      if (pending === null) return
      pending.left -= delta
      if (pending.stage === Stage.Fuse) {
        if (pending.left > ON_THE_FRAME) return
        // What overran the fuse comes off the clip, so the two add up.
        const over = Math.max(0, -pending.left)
        pending.stage = Stage.Clip
        pending.total = attack(pending.pig)
        pending.left = pending.total - over
      }
      const { pig, total, left, off } = pending
      // A world with no clips to time (a bare spec) has no key-frame in them.
      if (key !== undefined && pending.keyOwed && total > 0) {
        if (total - left >= (total * key.phase) / PHASE_UNITS - ON_THE_FRAME) {
          pending.keyOwed = false
          key.run(pig)
        }
      }
      if (left > ON_THE_FRAME) return
      pending = null
      if (!off) land(pig)
    },
    hurt() {
      if (pending === null) return
      if (pending.stage === Stage.Fuse) pending = null
      else pending.off = true
    },
    thrown() {
      if (pending?.stage === Stage.Clip) pending.keyOwed = false
    },
    reset() {
      if (pending === null) return
      const { pig, stage, off } = pending
      pending = null
      if (off) return
      if (stage === Stage.Fuse) attack(pig)
      land(pig)
    }
  }
}
