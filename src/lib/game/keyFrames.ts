// A clip's KEY-FRAME ROWS, and which of them a pig's clip crossed this frame.
//
// Each clip carries up to six `(phase, id, id)` rows out of
// `afGetKeyFrameList` (`_d3d.dll` 0x1002c778 + clip*88), handed one at a time
// to the 74-way switch 0x4736a0 (`anim/audio-events.md`). A footstep is one
// family of those ids (lib/game/footsteps.ts), the throw's effort another
// (lib/game/heave.ts); each keeps its own rows and its own cursor, and this is
// the cursor.
//
// The exe's pump fires ONE row per call, once a frame: it compares the cursor
// with the next row, dispatches it if the cursor has reached it, and steps the
// row index `[pig+0x394]` (0x473467..0x473498; `anim/clip-event-sounds.md`
// § Which rows fire at all). `createKeyCursor` fires every row crossed in the
// frame, which is the same wherever a family's rows come at least a frame
// apart and the clip is played from its start. Where rows come due together —
// a clip put on past some of them, as the doorway's way out is — that is not
// the same, and `createRowPump` is the exe's own one-a-frame pump.
//
// A clip moved by hand, the turn a burst gives its pig (`Anim.drive`), goes by that
// one-a-frame pump too, backwards for one put on to run backwards.
//
// The rows start over where 0x4735C0 is called: a clip put on, and the wrap of
// nearly every cursor in the pig update, so a looping clip's rows fire again
// every pass. **The flinch's three cursors wrap without it** (0x46F0D9,
// 0x46F15C, 0x46F1F1; `anim/standing-arm.md` § The flinch), so a pass begun
// under the flinch fires none, for every family (`Anim.keepRows`).
//
// A REMOVED pig (`Pig.gone`, the exe's state 8) fires no row through either:
// the pumps run only inside the pig update 0x46CB50, past its state-8 exit at
// 0x46CBF9..0x46CC05 (`anim/clip-event-sounds.md` § Which rows fire at all).
// It keeps whatever clip it wore, and a death that skips the dying clip can
// leave one looping, so the gate is here, where every family's rows pass,
// rather than in each caller's list of pigs. A pig whose cursor was HELD this
// frame (`Anim.held`) fires none either: the pump is part of the routine that
// moves the cursor (0x473350), and a held pig's is not called — a pig inside a
// building or a vehicle, outside an attack (0x46E12E;
// `objects/inside-update.md`).
//
// Pure, like the rest of lib/game: clips in, rows out.

import type { Anim, Driven } from './anim'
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
  /** …and of a clip that is DRIVEN (`Anim.drive`), the exe's own row index and
   * the pass and the move it stands at. */
  const drives = new Map<number, { revision: number; moves: number; pass: number; next: number }>()

  /**
   * The exe's pump over a driven clip, a row a move. A clip put on to run backwards
   * takes its rows BACKWARDS whichever way it is moved, since the direction is the
   * rate its start left (0x473356..0x473367): the last row first, each as soon as
   * the cursor is at or UNDER its phase (0x473431..0x473465). One put on forwards
   * takes them so only on a move back. A wrap starts the rows over after that
   * move's own pump (0x46C40B..0x46C63A), so the next move is the first to see them.
   */
  const pumpDriven = (pig: Pig, revision: number, driven: Driven, rows: readonly Row[], lap: number): Row[] => {
    const at = (driven.at / lap) * PHASE_UNITS
    const pass = Math.floor(at / PHASE_UNITS)
    const was = drives.get(pig.id)
    const index = was && was.revision === revision ? was : { revision, moves: 0, pass: driven.backwards ? -1 : 0, next: 0 }
    drives.set(pig.id, index)
    if (driven.moves === index.moves) return []
    index.moves = driven.moves
    const cursor = at - index.pass * PHASE_UNITS
    const back = driven.backwards || driven.rate < 0
    const due = index.next < rows.length ? rows[back ? rows.length - 1 - index.next : index.next] : null
    const fired = due !== null && (back ? cursor <= due.phase : cursor >= due.phase) ? [due] : []
    index.next += fired.length
    if (pass !== index.pass) {
      index.pass = pass
      index.next = 0
    }
    return fired
  }

  return {
    crossed(pig) {
      const worn = anim.wornBy(pig)
      const rows = rowsOf(worn.index)
      if (!rows.length || worn.index === null || pig.gone) {
        cursors.delete(pig.id)
        drives.delete(pig.id)
        return []
      }
      const frames = clips[worn.index]?.frameCount ?? 0
      if (frames <= 0 || anim.held(pig)) return []
      if (worn.driven !== null) return pumpDriven(pig, worn.revision, worn.driven, rows, frames / CLIP_FPS)

      // Absolute phase: it climbs past 4096 with every lap of a looping clip,
      // so a walk cycle's two steps come round again without any wrap
      // arithmetic. A COMMITTED clip is played through once and its last frame
      // held, so it stops at the end instead (lib/game/anim.ts) — on the last
      // phase, short of the next lap, whose first row would else come round.
      const lap = frames / CLIP_FPS
      const reached = (worn.elapsed / lap) * PHASE_UNITS
      const now = worn.once ? Math.min(reached, PHASE_UNITS - 1) : reached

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
        if (lapsIn >= worn.silent.from && lapsIn < worn.silent.to) return false
        return row.phase + lapsIn * PHASE_UNITS > from
      })
    }
  }
}

/**
 * The exe's own pump, ONE row a frame (0x473467..0x473498): the next row fires
 * once the cursor has reached its phase (`jl` past it at 0x47348C, so a row AT
 * the cursor fires), and the index steps on. The index starts over only when
 * the clip is put on again (0x4735C0, called by `SetAnim` at 0x471F41), so a
 * clip put on past several rows plays them on that many frames in a row.
 *
 * For a COMMITTED clip, played once: `rowsOf` must give the clip's rows from
 * its first, in order, so the index here is the exe's. A family may stop short
 * of the clip's later rows when nothing could reach those before this pump
 * has stepped past every row it holds.
 */
export function createRowPump<Row extends KeyRow>(
  anim: Anim,
  clips: ClipTiming[],
  rowsOf: (clip: number | null) => readonly Row[]
): KeyCursor<Row> {
  /** Each pig's row index, `[pig+0x394]`, and the clip REVISION it counts. */
  const indices = new Map<number, { revision: number; next: number }>()

  return {
    crossed(pig) {
      const worn = anim.wornBy(pig)
      const rows = rowsOf(worn.index)
      if (!rows.length || worn.index === null || pig.gone) {
        indices.delete(pig.id)
        return []
      }
      if (!worn.once) throw new Error(`the row pump was given clip ${worn.index}, which loops`)
      const frames = worn.index < clips.length ? clips[worn.index].frameCount : 0
      if (frames <= 0 || anim.held(pig)) return []
      const was = indices.get(pig.id)
      const index = was && was.revision === worn.revision ? was : { revision: worn.revision, next: 0 }
      indices.set(pig.id, index)
      const row = rows[index.next]
      if (row === undefined) return []
      const now = Math.min((worn.elapsed / (frames / CLIP_FPS)) * PHASE_UNITS, PHASE_UNITS)
      if (now < row.phase) return []
      index.next++
      return [row]
    }
  }
}
