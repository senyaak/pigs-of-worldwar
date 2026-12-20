// Playing the game's own sounds.
//
// The install ships two banks of plain RIFF — `Audio/sfxday.srl` for the
// battle and `FESounds/Fesounds.srl` for the frontend — each a numbered
// list of files (lib/formats/srl.ts). Everything is 16-bit PCM mono at
// 22050, which Chromium decodes without help.
//
// A sound is asked for by NAME (`FT_GRASS`, `S_SELECT`) rather than by
// index, because a name survives a bank being reloaded and reads at the
// call site. The index is what the exe uses and the bank keeps it, for
// whenever a decoded call site names a number.
//
// Nothing here throws at the caller. A missing file, an install without an
// Audio folder, an AudioContext the browser will not start until the user
// clicks — all of it ends as silence, because a game that will not run
// without its sound effects is worse than a quiet one.

import type { SoundEntry } from '../api'
import { reportFailure } from '../failures/report'
import { Pool, createChannels } from './channels'
import { context, whenRemixed } from './mixer'
import { NO_VOICE, createVoice } from './voice'
import type { Level, LiveVoice, Voice } from './voice'

/** How a sound is played: as recorded, in the middle, once, on the 2D ring,
 * wherever it does not say otherwise. */
export interface Play extends Partial<Level> {
  /** Round and round until it is stopped. */
  loop?: boolean
  /** Past the effects knob — the exe's own way of previewing a sound at full
   * sfx whatever the knob says (lib/game/volumeControl.ts). */
  full?: boolean
  /** Which channels it looks for a place on (audio/channels.ts). */
  pool?: Pool
  /** …and on the ring, what it may take the place of. */
  priority?: number
}

/**
 * **The channels are the whole app's**, as the sound manager that owns them is
 * the exe's one (`[0x51BBD4]`): the two banks are two sets of files over it.
 */
const channels = createChannels<LiveVoice>()

// A knob moved is heard by what is already sounding: a volume goes through the
// mixer again whenever it is set, and the only place the levels change under a
// battle's sounds is the pause, whose close sets every one of them anew
// (0x43A6D0, `anim/pause-sound.md`).
whenRemixed(() => {
  for (const voice of channels.sounding()) voice.remix()
})

export interface Bank {
  /**
   * Start a sound — the one way any effect is ever played. What comes back
   * sets it again and cuts it. A name the bank does not have, and a sound that
   * finds no channel, are a voice already over (`NO_VOICE`).
   */
  play(name: string, options?: Play): Voice
  /** Whether a name is in this bank at all. */
  has(name: string): boolean
  /** Every name the bank carries, in index order. */
  names(): string[]
  /**
   * How long a sound is, in seconds — decoding it first if it has not been
   * heard yet, and 0 for a name the bank does not have.
   *
   * It is what a WALK through the bank is paced by (audio/console.ts): every
   * cue here is fire-and-forget, so anything played on a timer has to know how
   * long the last one lasts or the two lie on top of each other.
   */
  seconds(name: string): Promise<number>
  /** What has been played, in order — the only way a spec can hear. A sound
   * dropped for want of a channel is not in it. */
  played(): string[]
  dispose(): void
}

/** A bank that has nothing in it: what a failed load leaves behind. */
export const SILENT: Bank = {
  play: () => NO_VOICE,
  has: () => false,
  names: () => [],
  seconds: async () => 0,
  played: () => [],
  dispose: () => {}
}

/**
 * Load a bank and its files. The .srl is read up front — it is a few
 * hundred bytes — and each sound is fetched and decoded the first time it
 * is asked for, so a map that never lands in lava never loads FT_LAVA.
 */
/**
 * The battle bank, loaded ONCE for the whole app.
 *
 * A battle used to load its own every time it opened, which was fine while the
 * bank was only ever heard inside one — and it is not: `pow.sfx` is how a name
 * pick gets settled, and play asked to browse the sounds without starting a
 * mission ("может я сам послушаю?"), exactly as they did with the sergeant
 * (audio/sarge.ts). One promise, kept, and a battle borrows it.
 */
let theBank: Promise<Bank> | null = null
export function sharedBank(srlPath: string): Promise<Bank> {
  if (!theBank) theBank = loadBank(srlPath)
  return theBank
}

export async function loadBank(srlPath: string): Promise<Bank> {
  const result = await window.api.loadSoundBank(srlPath)
  if (!result.ok) {
    reportFailure('loading the sound bank', result.error)
    return SILENT
  }

  const entries = new Map<string, SoundEntry>()
  for (const entry of result.bank.entries) entries.set(entry.name, entry)
  const buffers = new Map<string, AudioBuffer | null>()
  const loading = new Map<string, Promise<void>>()
  const heard: string[] = []
  let disposed = false

  const load = async (name: string): Promise<void> => {
    const entry = entries.get(name)!
    const file = await window.api.loadSound(entry.path.replace(/\\/g, '/'))
    if (!file.ok) {
      reportFailure(`loading the sound ${name}`, file.error)
      buffers.set(name, null)
      return
    }
    const ctx = context()
    if (!ctx || disposed) return
    try {
      // decodeAudioData detaches the buffer it is given, so it gets a copy.
      const bytes = new Uint8Array(file.data)
      buffers.set(name, await ctx.decodeAudioData(bytes.buffer as ArrayBuffer))
    } catch (error) {
      reportFailure(`decoding the sound ${name}`, error)
      buffers.set(name, null)
    }
  }

  /** A file, asked for once: a second sound that wants it while it is on its
   * way waits for the same one. */
  const fetch = (name: string): Promise<void> => {
    const already = loading.get(name)
    if (already !== undefined) return already
    const coming = load(name)
    loading.set(name, coming)
    return coming
  }

  /** What there is to play: null for a file that would not load, which said so
   * when it did not. */
  const bufferOf = (name: string): AudioBuffer | null => buffers.get(name) ?? null

  return {
    play(name, options = {}) {
      if (!entries.has(name) || disposed) return NO_VOICE
      const { gain = 1, rate = 1, pan = 0, loop = false, full = false, pool = Pool.Ring, priority = 0 } = options
      const seat = channels.seat(pool, priority, () => createVoice({ gain, rate, pan }, { loop, full }))
      if (seat === null) return NO_VOICE
      heard.push(name)
      const { channel, sitter } = seat
      // First time round the sound has to be fetched, so it lands a beat
      // late; every time after it is immediate.
      if (buffers.has(name)) sitter.begin(bufferOf(name))
      else void fetch(name).then(() => sitter.begin(bufferOf(name)))
      return { channel, tune: sitter.tune, stop: sitter.stop, done: sitter.done }
    },
    has: (name) => entries.has(name),
    names: () => [...entries.keys()],
    async seconds(name) {
      if (!entries.has(name)) return 0
      if (!buffers.has(name)) await fetch(name)
      return buffers.get(name)?.duration ?? 0
    },
    played: () => [...heard],
    dispose() {
      disposed = true
      buffers.clear()
    }
  }
}
