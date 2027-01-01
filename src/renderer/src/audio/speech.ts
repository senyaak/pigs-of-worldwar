// The instructor's voice.
//
// Speech is not in a bank: it is loose WAVs under `Speech/`, and the exe
// builds each path rather than storing it (0x43B530) —
//
//     speech\sku1\train{set+1}\tr{set+1}_{LANG}{NN}.wav
//
// — with the language a row of the table at 0x4C2988 (`EN AM FR GE RU JA
// TL`) and a leading zero below ten. Every training call passes set 0 and
// language 0, and English speech is all that ships, so the training set is
// `Speech/Sku1/Train1/tr1_en01..28.wav`.
//
// One voice at a time: a new line cuts the one before it, because the
// sergeant does not talk over himself.

import { playHoldable } from './holdable'
import type { Holdable } from './holdable'
import { context, lineOut, speechIsOn, wakeAudio } from './mixer'
import { reportFailure } from '../failures/report'

/** The only speech set the game ships, and the language it ships in. */
const SET = 1
const LANGUAGE = 'en'
const FOLDER = `Speech/Sku1/Train${SET}`

export interface Speech {
  /** Say clip 1..28. Silent, and reported, if the install has no Speech, and
   * refused with SPEECH off, before anything of it is made or cut (0x43B539).
   * Settles once the line has started or been given up, not at its end. */
  play(clip: number): Promise<void>
  /** Cut whatever is being said, a line the pause holds included. */
  stop(): void
  /** The pause opens: the line stops dead, its place kept, and one still
   * loading waits (0x43CFC0(1) at 0x43A69F; audio/holdable.ts). */
  hold(): void
  /** The pause closes: the held line carries on from where it stopped
   * (0x43CFC0(0) at 0x43A754). */
  resume(): void
  /** Which clip is being spoken, or 0 — the tutorial script's cue to wait, and
   * what a pig's line is refused under (audio/pigLines.ts). From the ASK on: the
   * exe has a line up in the call that asks for it, and a file still loading
   * here is an instructor about to speak. */
  saying(): number
  /** Every clip played, in order: the only way a spec can hear this. */
  spoken(): number[]
  dispose(): void
}

const pathFor = (clip: number): string =>
  `${FOLDER}/tr${SET}_${LANGUAGE}${String(clip).padStart(2, '0')}.wav`

export function createSpeech(): Speech {
  const buffers = new Map<number, AudioBuffer | null>()
  const heard: number[] = []
  let source: Holdable | null = null
  let saying = 0
  let disposed = false
  /** The pause holds the line, and one whose file lands meanwhile waits. */
  let held = false

  const stop = (): void => {
    const going = source
    source = null
    saying = 0
    if (going) going.stop()
  }

  const start = (clip: number): void => {
    // Cut while its file loaded: a newer line is up, or none. Or it was asked
    // twice in that time, and the first answer started it.
    if (saying !== clip || source !== null) return
    const ctx = context()
    const buffer = buffers.get(clip)
    // A training line is tied to nothing: its level is the master as it
    // starts (0x43D060; audio/mixer.ts, `lineOut`).
    const out = lineOut()
    if (!ctx || !buffer || !out || disposed) {
      saying = 0
      return
    }
    // Chromium keeps the context suspended until the page has been clicked.
    wakeAudio()
    const playing: Holdable = playHoldable(
      ctx,
      buffer,
      out,
      () => {
        if (source === playing) {
          source = null
          saying = 0
        }
      },
      held
    )
    source = playing
  }

  const fetch = async (clip: number): Promise<void> => {
    if (buffers.has(clip)) return
    const file = await window.api.loadSound(pathFor(clip))
    if (!file.ok) {
      reportFailure(`loading the speech ${clip}`, file.error)
      buffers.set(clip, null)
      return
    }
    const ctx = context()
    if (!ctx || disposed) return
    try {
      // decodeAudioData detaches the buffer it is given, so it gets a copy.
      const bytes = new Uint8Array(file.data)
      buffers.set(clip, await ctx.decodeAudioData(bytes.buffer as ArrayBuffer))
    } catch (error) {
      reportFailure(`decoding the speech ${clip}`, error)
      buffers.set(clip, null)
    }
  }

  return {
    play(clip) {
      if (disposed || clip <= 0 || !speechIsOn()) return Promise.resolve()
      heard.push(clip)
      stop()
      saying = clip
      // The clips are seconds long apiece, so they are fetched on demand and
      // kept: the first line of a level lands a beat late, the rest do not.
      if (!buffers.has(clip)) return fetch(clip).then(() => start(clip))
      start(clip)
      return Promise.resolve()
    },
    stop() {
      held = false
      stop()
    },
    hold() {
      held = true
      if (source) source.hold()
    },
    resume() {
      held = false
      if (source) source.resume()
    },
    saying: () => saying,
    spoken: () => [...heard],
    dispose() {
      stop()
      disposed = true
      buffers.clear()
    }
  }
}
