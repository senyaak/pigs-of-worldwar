// The sergeant's own voice — the 175 files under `Speech/Sku1/Sarge/`.
//
// Not the training instructor (audio/speech.ts), though it is the same actor:
// that one is `Speech/Sku1/Train1/tr1_en{NN}.wav`, 28 clips built by 0x43B530,
// and this is `SGEN{CC}{VV}.wav` built by 0x43B850 with no language in it at
// all. The two share the audio manager and nothing else — the exe keeps them
// apart with a tag byte, `[+0x14a]`, written 1 for the training set and 0 for
// this one, and its "is he still talking" test (0x43BB10) answers **3** for a
// Sarge line and 2 for a training one.
//
// Which line to play is the rules' business and it is pure
// (lib/game/sergeant.ts); this only fetches, decodes and speaks it.
//
// One at a time, cutting whatever was going — the exe stops the previous handle
// before it starts a new one (0x43BAAD).

import { playHoldable } from './holdable'
import type { Holdable } from './holdable'
import { context, lineOut, speechIsOn, wakeAudio } from './mixer'
import { sargeFile } from '../../../lib/game/sergeant'
import { reportFailure } from '../failures/report'

export interface Sarge {
  /** Say a line. Silent and harmless if the install has no Speech folder, and
   * refused with SPEECH off, before anything of it is made or cut (0x43B856).
   * Settles once the line has started or been given up, not at its end. */
  play(section: number, line: number): Promise<void>
  /** Cut whatever he is saying, a line the pause holds or one still loading
   * included. */
  stop(): void
  /** The pause opens: the line he is saying stops dead, its place kept, and a
   * line still loading waits (0x43CFC0(1) at 0x43A69F; audio/holdable.ts). */
  hold(): void
  /** The pause closes: the held line carries on from the syllable it stopped
   * at (0x43CFC0(0) at 0x43A754). */
  resume(): void
  /**
   * Whether a line of his is up, loading or playing — what the turn's card and
   * the END-OF-TURN beat hold on (lib/game/battle/sargeVoice.ts), the way the
   * shot holds on a pig's own. The exe's `0x43BB10() == 3`.
   *
   * Raised the moment a line is ASKED for rather than when its buffer is
   * ready: a file still loading is a sergeant about to speak, and letting the
   * turn hand over in that window is the race it would otherwise have.
   */
  saying(): boolean
  /** Every file played, in order: the only way a spec can hear this. */
  spoken(): string[]
  /** Settles once the line last asked for has started or been given up
   * (`play`); at once when none has been. */
  started(): Promise<void>
  dispose(): void
}

/**
 * WHAT EACH CATEGORY IS — the file's number, not the section argument, because
 * the folder is what an ear browses.
 *
 * The MOMENT is read out of the exe (twenty-one call sites, all of them in
 * `docs/history/turns.md`); the WORDS were heard by play on 2026-08-20, since
 * no table in the game prints one of these lines. Where the two disagree the
 * ear wins and the entry says so.
 *
 * **What the listening turned up is a whole SYSTEM: a MEDAL economy**, five of
 * whose six categories talk about medals — awarded, refused, taken back — with
 * 12 saying what they are for: collect them or you are not promoted. The
 * counter is `[pig+0x1DE]` and category 08's own call site is the instruction
 * that subtracts from it.
 *
 * **What they hang off was got wrong here first.** They are NOT the weapon
 * crate: an ordinary crate never reaches that code. They are an OBJECT being
 * finished — a gun, a tent, a pillbox — through an action record built at load
 * out of the POG's fields 14..16. `docs/todo.md` carries the whole dispatch.
 * `pow.sarge.list()` prints this.
 */
export const SARGE_CATEGORIES: Readonly<Record<number, string>> = {
  1: 'end of turn, you LOST a pig and your side is behind — BUILT. A threat',
  2: 'START of your turn, your side is behind and three of its pigs are gone — BUILT, one in four. Amateurs',
  3: 'end of turn, you KILLED and your side is ahead — BUILT. Praise',
  4: 'START of your turn, your side is ahead and the enemy is down to two pigs or fewer — BUILT, one in four. A comeback',
  5: 'an OBJECT finished, action kind 1 or 13, value not 0xFF — BUILT. A SUPPLY drop',
  6: 'the same, value 0xFF — BUILT. MEDICAL supplies, and do not waste them',
  7: 'action kind 2 or 14 — a MEDAL dropped: "I am dropping you a medal"',
  8: 'action kind 4 or 16 — a MEDAL TAKEN BACK, `[pig+0x1DE] -= value`',
  9: 'a pig of opcode 7 reaches its DROP POINT on its own turn — BUILT. A supply crate, "here are some toys"',
  10: 'a pig of opcode 8 reaches its point on its own turn — BUILT. A MEDAL "for doing it in time"',
  11: 'start of your turn, the enemy down to its last pig, a medal command live — BUILT, once a battle then one in four: things lie about, medals included',
  12: 'the same, a PROPOINT on the map — BUILT (second latch): collect medals or no promotion',
  13: 'the clock between ten and six seconds left, MULTIPLAYER only — BUILT. One pool of SIXTEEN with 14',
  14: '…the other half of that pool. "Time is of the essence, be quick now"',
  15: 'multiplayer, by the acting pig SKIN — BUILT: British. Lines 1..4 praise, 5..8 commiseration',
  16: 'multiplayer, American — heard: praise',
  17: 'multiplayer, French',
  18: 'multiplayer, German',
  19: 'multiplayer, Russian',
  20: 'multiplayer, Japanese',
  21: 'multiplayer, Lard',
  22: 'the squad screen with promotion points unspent and no career ever chosen — line 1 BUILT, once a launch: promote somebody. Line 7 is the MARDY PIGS campaign'
}

/** The one sergeant, made on first use. A battle takes him and gives him back
 * (`stop`, never `dispose`), so the console keeps him between missions. */
let shared: Sarge | null = null
export function sarge(): Sarge {
  if (!shared) shared = createSarge()
  return shared
}

/**
 * `pow.sarge` — because WHICH of his 22 categories belongs to which moment is
 * an EAR's question and nobody else's, and the browser console is where this
 * project settles those (`pow.sfx` is the same arrangement for the bank).
 *
 * Installed from the app's own start rather than from a battle, so the lines
 * can be walked from the menu.
 */
export function installSargeConsole(): void {
  if (!window.pow) return
  window.pow.sarge = {
    play: (section, line) => (sarge().play(section, line), sargeFile(section, line)),
    // …and by the FILE's own number, which is what the folder shows and what an
    // ear is actually browsing. One higher than the section, always.
    file: (category, line) => {
      const path = sargeFile(category - 1, line)
      sarge().play(category - 1, line)
      return path
    },
    stop: () => sarge().stop(),
    saying: () => sarge().saying(),
    spoken: () => sarge().spoken(),
    started: () => sarge().started(),
    list: () => ({ ...SARGE_CATEGORIES })
  }
}

/** One line asked for, and its sound once its file has landed. */
interface Line {
  source: Holdable | null
}

export function createSarge(): Sarge {
  const buffers = new Map<string, AudioBuffer | null>()
  const heard: string[] = []
  /** THE line that is up, loading or playing, and null with none: the exe's one
   * current line (`[mgr+0x148]`). Never a count: a line asked for over another
   * takes its place, whichever file lands first, and nothing brings the older
   * one back. */
  let current: Line | null = null
  let disposed = false
  /** The pause holds his line, and one whose file lands meanwhile waits. */
  let held = false
  let started: Promise<void> = Promise.resolve()

  /** Whatever is up is up no more, its file still on the way or not. */
  const cut = (): void => {
    const going = current
    current = null
    if (going !== null && going.source !== null) going.source.stop()
  }

  const start = (path: string, line: Line): void => {
    // Cut while its file loaded, by a newer line or for good.
    if (current !== line) return
    const ctx = context()
    const buffer = buffers.get(path)
    // His line is tied to nothing: its level is the master as it starts
    // (0x43D060; audio/mixer.ts, `lineOut`).
    const out = lineOut()
    if (!ctx || !buffer || !out) {
      // No device or no file: −1 for the current line (0x43BAEF).
      current = null
      return
    }
    // Chromium keeps the context suspended until the page has been clicked.
    wakeAudio()
    line.source = playHoldable(
      ctx,
      buffer,
      out,
      () => {
        if (current === line) current = null
      },
      held
    )
  }

  const load = async (path: string): Promise<void> => {
    if (buffers.has(path)) return
    try {
      const file = await window.api.loadSound(path)
      if (!file.ok) {
        reportFailure('loading a sarge line', file.error)
        buffers.set(path, null)
        return
      }
      const ctx = context()
      if (!ctx || disposed) return
      // decodeAudioData detaches the buffer it is given, so it gets a copy.
      const bytes = new Uint8Array(file.data)
      buffers.set(path, await ctx.decodeAudioData(bytes.buffer as ArrayBuffer))
    } catch (error) {
      reportFailure(`loading the sarge line ${path}`, error)
      buffers.set(path, null)
    }
  }

  return {
    play(section, line) {
      if (disposed || !speechIsOn()) return Promise.resolve()
      const path = sargeFile(section, line)
      heard.push(path)
      // A new line CUTS the old one, and is up from the ask: the exe stops the
      // previous handle rather than queueing (0x43BAAD..0x43BAEF).
      cut()
      const asked: Line = { source: null }
      current = asked
      if (buffers.has(path)) {
        start(path, asked)
        started = Promise.resolve()
      } else started = load(path).then(() => start(path, asked))
      return started
    },
    stop() {
      held = false
      cut()
    },
    hold() {
      held = true
      if (current !== null && current.source !== null) current.source.hold()
    },
    resume() {
      held = false
      if (current !== null && current.source !== null) current.source.resume()
    },
    saying: () => current !== null,
    spoken: () => [...heard],
    started: () => started,
    dispose() {
      disposed = true
      cut()
      buffers.clear()
    }
  }
}
