// A clip's KEY-FRAME ROWS, and which of them a pig's clip crossed this frame.
//
// Each clip carries up to six `(phase, id, id)` rows out of
// `afGetKeyFrameList` (`_d3d.dll` 0x1002c778 + clip*88), and the exe's pump
// fires every row the cursor has passed this frame (0x4733d0), handing each id
// to the 74-way switch 0x4736a0 (`anim/audio-events.md`). A footstep is one
// family of those ids (lib/game/footsteps.ts), the throw's effort another
// (lib/game/heave.ts); each keeps its own rows and its own cursor, and this is
// the cursor.
//
// Pure, like the rest of lib/game: clips in, rows out.

import type { Anim } from './anim'
import { CLIP_FPS } from './clips'
import type { ClipTiming } from './clips'
import type { Pig } from './game'
import { PHASE_UNITS } from './melee'

/** A row: where in the clip, 0..4095, the exe's own phase. */
export interface KeyRow {
  phase: number
}

export interface KeyCursor<Row extends KeyRow> {
  /** The rows this pig's clip crossed since the last call, in the order the
   * clip carries them. Once a frame per pig, AFTER the clips have been burned
   * down (lib/game/anim.ts). */
  crossed(pig: Pig): Row[]
}

/**
 * The cursor is kept HERE rather than on the pig, because it is not a rule:
 * nothing in the battle branches on how far into a clip a pig is except the
 * two that already carry their own phase (the charge, the doorway).
 */
export function createKeyCursor<Row extends KeyRow>(
  anim: Anim,
  clips: ClipTiming[],
  rowsOf: (clip: number | null) => readonly Row[]
): KeyCursor<Row> {
  /** Where each pig's clip cursor was last frame, in absolute phase — and
   * which REVISION it belonged to, so a restarted clip starts over rather
   * than picking up where the last one stopped (lib/game/anim.ts). */
  const cursors = new Map<number, { revision: number; phase: number }>()

  return {
    crossed(pig) {
      const worn = anim.wornBy(pig)
      const rows = rowsOf(worn.index)
      if (!rows.length || worn.index === null) {
        cursors.delete(pig.id)
        return []
      }
      const frames = clips[worn.index]?.frameCount ?? 0
      if (frames <= 0) return []

      // Absolute phase: it climbs past 4096 with every lap of a looping clip,
      // so a walk cycle's two steps come round again without any wrap
      // arithmetic. A COMMITTED clip is played through once and its last frame
      // held, so it stops at the end instead (lib/game/anim.ts).
      const lap = frames / CLIP_FPS
      const reached = (worn.elapsed / lap) * PHASE_UNITS
      const now = worn.once ? Math.min(reached, PHASE_UNITS) : reached

      const was = cursors.get(pig.id)
      // −1 rather than 0, so a row authored AT phase 0 — the run cycle's own
      // first step — is fired on the frame the clip starts.
      const before = was && was.revision === worn.revision ? was.phase : -1
      cursors.set(pig.id, { revision: worn.revision, phase: now })

      // Never look back further than one lap. A frame that swallowed a whole
      // cycle (a stall, a warp) owes at most one of each row, not a burst.
      const from = Math.max(before, now - PHASE_UNITS)
      return rows.filter((row) => {
        const lapsIn = Math.floor((now - row.phase) / PHASE_UNITS)
        if (lapsIn < 0) return false
        return row.phase + lapsIn * PHASE_UNITS > from
      })
    }
  }
}
