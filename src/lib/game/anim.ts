// What each pig is playing, and whether it has finished.
//
// The domain has always DECIDED the clip — `locomotion.ts` says which one and
// whether it is committed — but it could not tell whether a committed one had
// run out, so it asked the renderer (`Soldier.animating()`). That is the last
// thing in the battle that made the frame's order of events depend on a mixer.
//
// A committed clip is the original's own idea: `Pig::SetAnim`'s third argument
// is a repeat COUNT and the exe only decrements it where the clip's cursor
// wraps (0x46e27f..0x46e2cb), so a count of 1 means "play it through once".
// Two clips are asked for that way — the jump's crouch (the launch waits for
// it, 0x46e8e2) and a landing's get-up (0x470944, and the parachute's
// 0x4717f5).
//
// Asking for a DIFFERENT clip cancels a committed one, which is the exe's own
// behaviour: a movement clip request resets the cursor outright (0x472320).
//
// Nothing here plays anything. A renderer reads the state once a frame and
// makes its mixer agree — `revision` is what tells it a clip was RESTARTED
// rather than merely still running.

import { FRAME_SECONDS } from './ballistics'
import { clipSeconds, passesOver } from './clips'
import type { ClipTiming } from './clips'
import type { Pig } from './game'
import { PHASE_UNITS } from './melee'

export interface WornClip {
  /** The clip index, or null for the bind pose. */
  index: number | null
  /** Whether it was committed: played through once and its last frame held. */
  once: boolean
  /** Bumped every time a clip STARTS. A renderer that has already applied this
   * revision leaves its mixer alone, so a looping clip is not restarted every
   * frame and a one-shot is restarted exactly when it is asked for again. */
  revision: number
  /** Seconds left of a committed clip; 0 when nothing is committed. */
  left: number
  /** How many passes a looping clip is asked for before the standing state
   * picks again — `SetAnim`'s repeat count, `[pig+0x364]`
   * (lib/game/idleCycle.ts). 1 unless asked otherwise. */
  passes: number
  /**
   * Seconds since it STARTED, and the reason this state is enough to pose a
   * pig with: the cursor was the mixer's, so the pose only existed once
   * something drew it (lib/game/clipPose.ts). Under nought for a looping clip
   * put on to run backwards (`drive`): the passes before its first frame
   * (lib/game/clips.ts, `loopedAt`).
   */
  elapsed: number
  /** The passes, `from` up to but not `to`, whose key-frame rows stay silent:
   * the latest run of passes begun at a wrap that did not start the rows over
   * (`keepRows`). Passes count from 0. */
  silent: { from: number; to: number }
  /** How `drive` runs it, or null for a clip that runs by itself. */
  driven: Driven | null
}

/** A looping clip moved by hand, one of the exe's frames after another
 * (`Anim.drive`). */
export interface Driven {
  /** It was put on to run BACKWARDS: the exe's rate byte `[pig+0x370]`, which
   * the start writes and no later move does (0x471F0A). */
  backwards: boolean
  /** Seconds it has been driven, the frame that put it on included. */
  run: number
  /** The exe's moves of the cursor so far, one a frame, the last of them… */
  moves: number
  /** …to this many seconds from the start, as `elapsed` counts them… */
  at: number
  /** …at this rate. */
  rate: number
}

/** The upper-body clip laid over the worn one — the weapon channel
 * (three/clips.ts, lib/game/aim.ts). */
export interface WornOverlay {
  /** Clip index, or -1 for none. */
  index: number
  /** 0..1 through it — a cursor, not a playback. */
  phase: number
}

const NOTHING: WornClip = { index: null, once: false, revision: 0, left: 0, elapsed: 0, passes: 1, silent: { from: 0, to: 0 }, driven: null }
const NO_OVERLAY: WornOverlay = { index: -1, phase: 0 }

export interface Anim {
  /** Wear a looping clip, or the bind pose. Asking for the one already on is
   * free; asking for a different one CANCELS a committed clip. */
  setClip(pig: Pig, index: number | null): void
  /** Start a looping clip over from its first frame — the one already on
   * included, which `setClip` leaves running — for `passes` passes before the
   * standing state picks again (1 when not given). */
  replay(pig: Pig, index: number, passes?: number): void
  /** Commit to a clip played through once, holding its last frame. */
  playOnce(pig: Pig, index: number, fromPhase?: number): void
  /** This frame the pig's cursor stands still: the next `update` leaves it
   * where it is. */
  hold(pig: Pig): void
  /** Whether the last `update` left this pig's cursor where it was, held: its
   * clip's rows are not asked for then (lib/game/keyFrames.ts). */
  held(pig: Pig): boolean
  /** This frame the pig's cursor runs at `rate` times the clip's own: the next
   * `update` moves it that much — the exe's cursor that goes by the distance
   * walked (`movement/clips.md`, the Scramble). */
  pace(pig: Pig, rate: number): void
  /** Wear a looping clip and move its cursor by `seconds` at `rate` times its
   * own, under nought backwards; `update` leaves it alone from then on. The first
   * of the exe's frames it is driven for only puts it on, from its last phase for a
   * rate under nought (0x46C3C2..0x46C3E7), and the next ones move it
   * (0x46C3F1..0x46C406). A stretch may end on a frame's end, never go past it. */
  drive(pig: Pig, index: number, rate: number, seconds: number): void
  /** This frame a wrap of the pig's cursor does not start the clip's key-frame
   * rows over: the pass it begins, in the next `update`, fires none
   * (lib/game/keyFrames.ts). Every other wrap does (0x4735C0). */
  keepRows(pig: Pig): void
  /** Lay a clip's upper body over whatever is worn, held at `phase`; -1
   * clears it. */
  overlay(pig: Pig, index: number, phase: number): void
  /** Whether a committed clip is still running. */
  animating(pig: Pig): boolean
  /** Burn down the committed clips; once a frame. */
  update(delta: number): void
  /** What this pig is wearing — what a renderer applies. */
  wornBy(pig: Pig): WornClip
  /** …and over the top of it. */
  overlayOf(pig: Pig): WornOverlay
  /** Drop everything: a new battle. */
  clear(): void
}

export function createAnim(clips: ClipTiming[]): Anim {
  const worn = new Map<Pig, WornClip>()
  const over = new Map<Pig, WornOverlay>()
  /** The pigs whose cursor the next `update` moves at other than its own rate. */
  const paced = new Map<Pig, number>()
  /** …and those whose wrap in it leaves the rows as they are. */
  const kept = new Set<Pig>()
  /** The pigs held for the next `update`, and those the last one left alone. */
  let holding = new Set<Pig>()
  let stood = new Set<Pig>()
  let revision = 0

  const start = (pig: Pig, index: number | null, once: boolean, fromPhase = 0, passes = 1): void => {
    revision++
    const whole = once && index !== null ? clipSeconds(clips[index]) : 0
    const elapsed = (whole * fromPhase) / PHASE_UNITS
    worn.set(pig, { index, once, revision, left: whole - elapsed, elapsed, passes, silent: { from: 0, to: 0 }, driven: null })
  }

  const putDriven = (pig: Pig, index: number, rate: number): { one: WornClip; driven: Driven } => {
    const now = worn.get(pig)
    if (now && now.index === index && now.driven !== null) return { one: now, driven: now.driven }
    revision++
    // The cursor 0xFFF: a phase short of the start of the pass after.
    const elapsed = rate < 0 ? -clipSeconds(clips[index]) / PHASE_UNITS : 0
    const driven: Driven = { backwards: rate < 0, run: 0, moves: 0, at: elapsed, rate }
    const one: WornClip = { index, once: false, revision, left: 0, elapsed, passes: 1, silent: { from: 0, to: 0 }, driven }
    worn.set(pig, one)
    return { one, driven }
  }

  return {
    setClip(pig, index) {
      const now = worn.get(pig)
      // The same LOOPING clip is already on: nothing to do, and restarting it
      // would stutter. A committed one is cancelled even by its own index,
      // because asking is what resets the cursor.
      if (now && now.index === index && !now.once && now.driven === null) return
      start(pig, index, false)
    },
    replay(pig, index, passes) {
      start(pig, index, false, 0, passes)
    },
    playOnce(pig, index, fromPhase) {
      start(pig, index, true, fromPhase)
    },
    hold(pig) {
      holding.add(pig)
    },
    held: (pig) => stood.has(pig),
    pace(pig, rate) {
      paced.set(pig, rate)
    },
    drive(pig, index, rate, seconds) {
      const { one, driven } = putDriven(pig, index, rate)
      // The nudges keep a sum of stretches from landing a hair short of a frame.
      if (driven.run > FRAME_SECONDS - 1e-6) one.elapsed += rate * seconds
      driven.run += seconds
      const moves = Math.max(0, Math.floor(driven.run / FRAME_SECONDS + 1e-6) - 1)
      if (moves === driven.moves) return
      driven.moves = moves
      driven.at = one.elapsed
      driven.rate = rate
    },
    keepRows(pig) {
      kept.add(pig)
    },
    overlay(pig, index, phase) {
      if (index < 0) over.delete(pig)
      else over.set(pig, { index, phase })
    },
    animating: (pig) => (worn.get(pig)?.left ?? 0) > 0,
    update(delta) {
      for (const [pig, one] of worn) {
        if (holding.has(pig) || one.driven !== null) continue
        const step = delta * (paced.get(pig) ?? 1)
        const pass = kept.has(pig) && one.index !== null ? passesOver(one.elapsed, clips[one.index]) : null
        one.elapsed += step
        if (pass !== null && one.index !== null) {
          const now = passesOver(one.elapsed, clips[one.index])
          if (now > pass) one.silent = { from: one.silent.to === pass + 1 ? one.silent.from : pass + 1, to: now + 1 }
        }
        if (one.left > 0) one.left = Math.max(0, one.left - step)
      }
      paced.clear()
      kept.clear()
      stood = holding
      holding = new Set()
    },
    wornBy: (pig) => worn.get(pig) ?? NOTHING,
    overlayOf: (pig) => over.get(pig) ?? NO_OVERLAY,
    clear() {
      worn.clear()
      over.clear()
      paced.clear()
      kept.clear()
      holding.clear()
      stood.clear()
    }
  }
}
