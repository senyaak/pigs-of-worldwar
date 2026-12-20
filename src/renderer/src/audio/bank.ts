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
import { context, masterOut, sfxOut, wakeAudio } from './mixer'
import { panGains } from './placing'

/** A sound playing round and round until it is stopped — what the exe's
 * looping `Sound::Play` makes, whose volume and pitch are set again on the
 * handle as it runs (0x43C460, 0x43C4E0). */
export interface Loop {
  /** Its volume and its rate now, 1 nominal for both. */
  tune(gain: number, rate: number): void
  stop(): void
}

/** A loop that makes no sound. */
const NO_LOOP: Loop = { tune: () => {}, stop: () => {} }

/** A sound played ONCE that can still be cut while it sounds — what the
 * pause and the battle's end do to the ambience (audio/ambience.ts). */
export interface OneShot {
  /** Cut it now; nothing once it has ended. A play still waiting for its
   * buffer never starts. */
  stop(): void
  /** Whether it has run to its end or been cut. */
  done(): boolean
}

/** A one-shot that makes no sound, and is over before it began. */
const NO_SHOT: OneShot = { stop: () => {}, done: () => true }

/** How a placed one-shot is played: its volume and rate, 1 nominal for both,
 * and the exe's pan, −100..100 (audio/placing.ts, `panGains`). */
export interface Placement {
  gain: number
  rate: number
  pan: number
}

export interface Bank {
  /** Start a sound. Silent and harmless if it is not in the bank. `full`
   * sends it past the effects knob, straight to the master — the exe's own
   * way of previewing a sound at full sfx whatever the knob says
   * (lib/game/volumeControl.ts). `pan` is the exe's own, −100..100, for a
   * sound played through its panned entry (audio/placing.ts, `panGains`);
   * without one the sound is in the middle. */
  play(name: string, options?: { gain?: number; rate?: number; full?: boolean; pan?: number }): void
  /** Start one LOOPING, at this volume and rate, until it is stopped. Silent
   * and harmless if it is not in the bank. `pan` is `play`'s. */
  loop(name: string, gain: number, rate: number, pan?: number): Loop
  /** Start one ONCE, at this volume, rate and pan, kept so it can be cut.
   * Silent and harmless if it is not in the bank. */
  placed(name: string, placement: Placement): OneShot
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
  /** What has been played, in order — the only way a spec can hear. */
  played(): string[]
  dispose(): void
}

/** A bank that has nothing in it: what a failed load leaves behind. */
export const SILENT: Bank = {
  play: () => {},
  loop: () => NO_LOOP,
  placed: () => NO_SHOT,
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
  const loading = new Set<string>()
  const heard: string[] = []
  let disposed = false

  const fetch = async (name: string): Promise<void> => {
    if (loading.has(name) || buffers.has(name)) return
    loading.add(name)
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

  /** Send a mono sound to `out`, each speaker on a gain of its own and the side
   * the pan points away from turned down (audio/placing.ts). */
  const throughPan = (ctx: AudioContext, from: AudioNode, pan: number, out: AudioNode): void => {
    const { left, right } = panGains(pan)
    const sides = ctx.createChannelMerger(2)
    const toLeft = ctx.createGain()
    toLeft.gain.value = left
    const toRight = ctx.createGain()
    toRight.gain.value = right
    from.connect(toLeft).connect(sides, 0, 0)
    from.connect(toRight).connect(sides, 0, 1)
    sides.connect(out)
  }

  const start = (name: string, gain: number, rate: number, full: boolean, pan: number | null): void => {
    const ctx = context()
    const buffer = buffers.get(name)
    if (!ctx || !buffer || disposed) return
    // Chromium keeps the context suspended until the page has been clicked;
    // the game's first sound often comes before that, and waking here is
    // what makes it audible from the next one on. `wakeAudio`, not a bare
    // resume: the PAUSE also suspends this context, and a cue fired while
    // the game stood frozen must not switch the whole mix back on.
    wakeAudio()
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    const volume = ctx.createGain()
    volume.gain.value = gain
    const out = (full ? masterOut() : sfxOut()) ?? ctx.destination
    source.connect(volume)
    if (pan === null) volume.connect(out)
    else throughPan(ctx, volume, pan, out)
    source.start()
  }

  /** A looping source on its own gain, kept so the loop can be retuned and
   * stopped; null until its buffer has arrived. */
  const startLoop = (
    name: string,
    gain: number,
    rate: number,
    pan: number | null
  ): { source: AudioBufferSourceNode; volume: GainNode } | null => {
    const ctx = context()
    const buffer = buffers.get(name)
    if (!ctx || !buffer || disposed) return null
    wakeAudio()
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.playbackRate.value = rate
    const volume = ctx.createGain()
    volume.gain.value = gain
    const out = sfxOut() ?? ctx.destination
    source.connect(volume)
    if (pan === null) volume.connect(out)
    else throughPan(ctx, volume, pan, out)
    source.start()
    return { source, volume }
  }

  /** A one-shot on its own gain and the two channels' gains, kept so it can
   * be cut; null until its buffer has arrived. */
  const startPlaced = (name: string, placement: Placement, ended: () => void): AudioBufferSourceNode | null => {
    const ctx = context()
    const buffer = buffers.get(name)
    if (!ctx || !buffer || disposed) return null
    wakeAudio()
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = placement.rate
    const volume = ctx.createGain()
    volume.gain.value = placement.gain
    source.connect(volume)
    throughPan(ctx, volume, placement.pan, sfxOut() ?? ctx.destination)
    source.onended = ended
    source.start()
    return source
  }

  return {
    placed(name, placement) {
      if (!entries.has(name) || disposed) return NO_SHOT
      heard.push(name)
      let over = false
      let source: AudioBufferSourceNode | null = null
      const ended = (): void => {
        over = true
      }
      const begin = (): void => {
        if (over) return
        source = startPlaced(name, placement, ended)
        // no buffer, no context: nothing will sound, so it is already over
        if (source === null) over = true
      }
      if (buffers.has(name)) begin()
      else void fetch(name).then(begin)
      return {
        stop() {
          if (over) return
          over = true
          if (source !== null) source.stop()
        },
        done: () => over
      }
    },
    loop(name, gain, rate, pan) {
      if (!entries.has(name) || disposed) return NO_LOOP
      heard.push(name)
      let now = { gain, rate }
      let stopped = false
      let playing = buffers.has(name) ? startLoop(name, gain, rate, pan ?? null) : null
      if (!buffers.has(name)) {
        void fetch(name).then(() => {
          if (!stopped) playing = startLoop(name, now.gain, now.rate, pan ?? null)
        })
      }
      return {
        tune(gain, rate) {
          now = { gain, rate }
          if (playing === null) return
          playing.volume.gain.value = gain
          playing.source.playbackRate.value = rate
        },
        stop() {
          stopped = true
          if (playing === null) return
          playing.source.stop()
          playing = null
        }
      }
    },
    has: (name) => entries.has(name),
    names: () => [...entries.keys()],
    async seconds(name) {
      if (!entries.has(name)) return 0
      if (!buffers.has(name)) await fetch(name)
      return buffers.get(name)?.duration ?? 0
    },
    played: () => [...heard],
    play(name, options) {
      if (!entries.has(name) || disposed) return
      heard.push(name)
      const gain = options?.gain ?? 1
      const rate = options?.rate ?? 1
      const full = options?.full ?? false
      const pan = options?.pan ?? null
      // First time round the sound has to be fetched, so it lands a beat
      // late; every time after it is immediate.
      if (buffers.has(name)) start(name, gain, rate, full, pan)
      else void fetch(name).then(() => start(name, gain, rate, full, pan))
    },
    dispose() {
      disposed = true
      buffers.clear()
    }
  }
}
