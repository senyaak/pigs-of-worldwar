// ONE LINE AT A TIME — which pig line is up, and whether a new one may start.
//
// The exe's sound manager keeps one CURRENT line, `[mgr+0x148]`, whoever
// started it, and the pigs' builder 0x43AF70 asks the line test 0x43BB10
// about that one line before anything else (`speech/line-handle.md` § When
// no line starts, 0x43AF80; the test read whole, 0x43BB10..0x43BB7A). It
// takes no pig: it is not "is this pig talking" but "what is the manager
// saying".
//
// - **The sergeant or the training instructor is talking** (a line tied to
//   no object, still playing: the test answers 3 or 2): the pig's line is
//   REFUSED, nothing is said (0x43AF85..0x43AF98).
// - **A pig's line is still playing**, its own or another pig's (the test
//   answers 1, 0x43BB73): the new line CUTS it (0x43C270 at 0x43B3A3, which
//   also clears the cut pig's handle, 0x43DE26) and becomes the current one
//   (0x43B467).
// - Nothing up, or what was up has ended (0): the line simply starts.
//
// Pure, so a spec can walk it with no audio context: audio/pigVoice.ts plays
// what this lets through.

import type { PigId } from '../../../lib/game/events'

/** One pig line asked for: whose it is. Compared by identity. */
export interface PigLine {
  readonly pig: PigId
}

export interface PigLines {
  /**
   * `pig` asks to speak. `null` when the line is refused — the sergeant's or
   * the instructor's line is up — and otherwise the new current line, with
   * the pig line it cut short, if one was still going.
   */
  ask(pig: PigId): { line: PigLine; cut: PigLine | null } | null
  /** `line` has played out, or never got going. Nothing is up after it,
   * unless it had already been cut. */
  end(line: PigLine): void
  /** Whether `line` is still the current one: a line cut while its file was
   * loading must never start. */
  current(line: PigLine): boolean
  /** The pig whose line is up — the one pig whose handle `[pig+0x24]` is
   * set — or null. */
  speaker(): PigId | null
  /** Forget the line up, as the battle's end does. */
  clear(): void
}

/**
 * `sergeant` says whether a line tied to no pig is up: the SGEN sergeant's
 * (0x43BB10 answers 3) or the training instructor's (2).
 */
export function createPigLines(sergeant: () => boolean): PigLines {
  let up: PigLine | null = null
  return {
    ask(pig) {
      if (sergeant()) return null
      const cut = up
      const line: PigLine = { pig }
      up = line
      return { line, cut }
    },
    end(line) {
      if (up === line) up = null
    },
    current: (line) => up === line,
    speaker: () => (up === null ? null : up.pig),
    clear() {
      up = null
    }
  }
}
