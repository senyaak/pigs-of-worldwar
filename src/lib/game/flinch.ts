// A pig the ACTING pig comes near flinches: it turns to face it, and then its
// own side mutters and the other side cowers (`anim/idle.md` § The flinch and
// `anim/standing-arm.md` § The flinch, in the disasm repo).
//
// Two halves, and three of the pig's fields:
//
// - **The raiser**, 0x471D70, which the acting pig's update runs every frame
//   (0x46D54B). It clears the acting pig's own two bytes, then for every other
//   pig: on the field, with no status bit up, not hidden, the game in a mode
//   under 0xB, and within 0x400 of the acting pig on x and on z, it raises
//   `[+0x178]` (0x471E96); any other pig has `[+0x178]`, `[+0x179]` and
//   `[+0x17C]` cleared (0x471EA7..0x471EC7). Here `near`, `settled`, `still`.
// - **The standing arm** with `[+0x178]` up (0x46EE8C..0x46F232), which runs
//   in place of the ordinary stand. The pig turns 0x20 a frame toward the
//   acting pig until it faces it within 0x80, and a frame it turns is the
//   whole of its update — its clip stands still. Facing it:
//   - its own side (the acting pig on foot, in a building, or in a vehicle of
//     kind 0 or 4): `Pig::React(9)` — clip 0x36 and one time in eight a
//     mutter — and at the end of that pass `settled`, and the idle picker;
//     from then on it stands about, re-picking at the end of each idle pass;
//   - the other side: the idle clip it wears plays out and the picker is
//     asked, which with `near` up and `settled` clear gives clip 33 COWERING
//     (lib/game/idlePick.ts); any other clip asks the picker at once. Nothing
//     on this side sets `settled`, so it cowers while the acting pig is close.
//
// `still` is only "1: do not turn". A pig starting its mutter or a pick off a
// clip that is not an idle one holds still through that pass; each pass end
// counts it up, a pass of a clip asked for several or for good included, so
// from the second pass on it turns to follow the acting pig again, which sets
// it back to 0 (`anim/standing-arm.md` § The flinch). A pig that turned and
// stands facing is at 0, so the next pass end puts it at 1: it holds still
// through the pass after.
//
// A wrap here does not start the clip's key-frame rows over: they fire on the
// pass the clip was put on for, and not again (`Anim.keepRows`).
//
// Pure, like the rest of lib/game.

import type { Anim } from './anim'
import { passesOver } from './clips'
import type { ClipTiming } from './clips'
import type { PigId } from './events'
import type { Pig } from './game'
import { IDLE_CLIPS } from './idleCycle'
import type { Roll } from './idlePick'
import { ANGLE_UNITS, bearingOf, headingOfYaw, yawOfHeading } from './targeting'

/** How close on x and on z the acting pig flags a pig: `cmp eax, 0x400; jge`
 * on each (0x471E3C, 0x471E8B). */
export const FLINCH_REACH = 0x400

/** Facing the acting pig is a gap under 0x80 (0x46F00D). */
export const FACING = 0x80

/** `Pig::Turn(±0x20)` a frame (0x46F022..0x46F02A). */
export const FLINCH_TURN = 0x20

/** `Pig::React(9)`'s clip, 0x36 (0x472636). */
export const MUTTER_CLIP = 0x36

/** …and its mutter, only when `rand() & 7` is 0: `test al, 7; jne` past it
 * (0x47264F..0x472651) — one time in eight. */
export const MUTTER_MASK = 7

/** One pig's three fields. */
interface Mark {
  /** `[pig+0x178]`: the acting pig is close. */
  near: boolean
  /** `[pig+0x179]`: its own side's mutter is over. */
  settled: boolean
  /** `[pig+0x17C]`: 1 holds the turn back. */
  still: number
  /** The clip the flinch let run in the last frame: its start, and how many
   * passes were behind it. Null when the last frame was a turn or not the
   * flinch's. */
  ran: { revision: number; pass: number } | null
}

export interface FlinchWorld {
  /** Every pig on the field: the list the raiser walks (`[0x51EE18]`). */
  pigs: () => Pig[]
  /** A status bit up, `[pig+0x3A4]` (0x471DB9). */
  afflicted: (pig: Pig) => boolean
}

/** What the standing arm needs of the battle, one frame of one pig. */
export interface FlinchStand {
  anim: Anim
  clips: ClipTiming[]
  roll: Roll
  /** The idle picker asked and its pick put on (lib/game/idleCycle.ts,
   * `pickNow`). */
  pick: (pig: Pig) => void
  /** `Pig::React(9)`'s mutter: sound 0x4E (0x472697). */
  muttered: (pig: Pig) => void
  /** The side test (0x46F04D..0x46F07D): whether this pig takes its own
   * side's arm. Asked only of a pig facing the acting pig. */
  ownSide: (pig: Pig, acting: Pig) => boolean
}

export interface Flinch {
  /**
   * The raiser, for the acting pig, once a frame. `calm` is the game's mode
   * under 0xB (0x471DD7..0x471DDF): out of it every pig is cleared.
   */
  raise(acting: Pig, calm: boolean): void
  /** The frame is over: a frame the raiser did not run in was one of the
   * battle's beats that dresses nobody, the exe's modes 11 and up, so every
   * pig is cleared as the raiser would have cleared it there. */
  settle(): void
  /** `[+0x178]` up and `[+0x179]` clear: what the picker cowers for
   * (0x472180). */
  flinching(pig: Pig): boolean
  /**
   * One frame of the standing arm for a pig not being driven: false when its
   * `[+0x178]` is down and the ordinary stand has the frame, true when the
   * flinch took it.
   */
  stand(world: FlinchStand, pig: Pig, acting: Pig): boolean
  /** A new battle. */
  clear(): void
}

/** An angle of the circle as −0x800..0x800, the arm's own fold
 * (0x46EFB8..0x46EFDE). */
const folded = (angle: number): number => (angle > ANGLE_UNITS / 2 ? angle - ANGLE_UNITS : angle)

/** How far the pig's yaw is from the bearing to the acting pig, wrapped into
 * −0x800..0x800 (0x46EFE2..0x46F004): positive turns it by +0x20, which
 * lowers the yaw (`Pig::Turn`, 0x46AFA2..0x46AFB4). */
export const facingGap = (pig: Pig, acting: Pig): number => {
  const gap = folded(yawOfHeading(pig.heading)) - folded(bearingOf(pig.position, acting.position).yaw)
  if (gap < -ANGLE_UNITS / 2) return gap + ANGLE_UNITS
  if (gap > ANGLE_UNITS / 2) return gap - ANGLE_UNITS
  return gap
}

export function createFlinch(world: FlinchWorld): Flinch {
  const marks = new Map<PigId, Mark>()
  let raised = false

  const markOf = (pig: Pig): Mark => {
    let mark = marks.get(pig.id)
    if (mark === undefined) {
      mark = { near: false, settled: false, still: 0, ran: null }
      marks.set(pig.id, mark)
    }
    return mark
  }

  /** Each coordinate made a whole word before the difference (0x4AE390). */
  const apart = (a: number, b: number): number => Math.abs(Math.trunc(a) - Math.trunc(b))

  return {
    raise(acting, calm) {
      raised = true
      const own = markOf(acting)
      own.near = false
      own.settled = false
      own.ran = null
      for (const pig of world.pigs()) {
        if (pig === acting) continue
        const mark = markOf(pig)
        const flagged =
          calm &&
          !pig.gone &&
          !world.afflicted(pig) &&
          !pig.hidden &&
          apart(pig.position.x, acting.position.x) < FLINCH_REACH &&
          apart(pig.position.z, acting.position.z) < FLINCH_REACH
        if (flagged) {
          mark.near = true
          continue
        }
        mark.near = false
        mark.settled = false
        mark.still = 0
        mark.ran = null
      }
    },
    settle() {
      if (!raised) marks.clear()
      raised = false
    },
    flinching(pig) {
      const mark = marks.get(pig.id)
      return mark !== undefined && mark.near && !mark.settled
    },
    stand(stand, pig, acting) {
      const mark = marks.get(pig.id)
      if (mark === undefined || !mark.near) return false
      const { anim } = stand
      const worn = anim.wornBy(pig)
      const pass = worn.index === null ? 0 : passesOver(worn.elapsed, stand.clips[worn.index])
      // The LAST pass asked for: the count drops at each wrap and the picker is
      // asked at its 0 (0x46F1F1..0x46F22D), so a clip looped for good is never
      // over (lib/game/turnReact.ts, `FOR_EVER`).
      const passOver = worn.index !== null && pass >= worn.passes
      // What the clip the last frame ran did as it moved on: every wrap counts
      // `still` up, looked at before the clip is over (0x46F210..0x46F21F), and
      // both come ahead of this frame's turn. The mutter's one wrap writes 2
      // instead, below (0x46F10F).
      const { ran } = mark
      mark.ran = null
      const wraps = ran !== null && ran.revision === worn.revision ? pass - ran.pass : 0
      if (wraps > 0) mark.still += wraps
      const ranOut = passOver && wraps > 0
      const gap = facingGap(pig, acting)
      if (!ranOut && Math.abs(gap) >= FACING && mark.still !== 1) {
        const turn = gap > 0 ? FLINCH_TURN : -FLINCH_TURN
        pig.heading = headingOfYaw((yawOfHeading(pig.heading) - turn) & (ANGLE_UNITS - 1))
        mark.still = 0
        anim.hold(pig)
        return true
      }
      const idle = worn.index !== null && IDLE_CLIPS.has(worn.index)
      /** The clip runs this frame, and a wrap leaves its rows as they are. */
      const run = (): true => {
        const now = anim.wornBy(pig)
        const behind = now.index === null ? 0 : passesOver(now.elapsed, stand.clips[now.index])
        mark.ran = { revision: now.revision, pass: behind }
        anim.keepRows(pig)
        return true
      }
      if (!mark.settled && stand.ownSide(pig, acting)) {
        if (worn.index !== MUTTER_CLIP) {
          anim.setClip(pig, MUTTER_CLIP)
          if ((stand.roll() & MUTTER_MASK) === 0) stand.muttered(pig)
          mark.still = 1
        } else if (passOver) {
          mark.settled = true
          mark.still = 2
          stand.pick(pig)
        }
        return run()
      }
      if (!idle) {
        stand.pick(pig)
        mark.still = 1
        return run()
      }
      if (passOver) stand.pick(pig)
      return run()
    },
    clear() {
      marks.clear()
      raised = false
    }
  }
}
