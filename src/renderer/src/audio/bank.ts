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

import type { EngineLevels } from '../../../lib/game/volumeControl'
import type { SoundEntry } from '../api'
import { reportFailure } from '../failures/report'
import { quietWhenAway } from './focus'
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
   * and harmless if it is not in the bank. */
  loop(name: string, gain: number, rate: number): Loop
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

let shared: AudioContext | null = null

/** The one AudioContext, made on first use — the speech shares it. */
export function context(): AudioContext | null {
  if (shared) return shared
  try {
    shared = new AudioContext()
  } catch {
    // not a failure: a machine with no audio device plays silent, and every
    // caller takes null as that.
    return null
  }
  return shared
}

/**
 * THE MIXER — a master with three buses under it, and the knobs are the pause
 * menu's.
 *
 * SFX carries the bank, SPEECH carries the sergeant and the pig voices, MUSIC
 * carries the level's track (audio/music.ts). The exe keeps the same three on
 * its sound manager — master at `[+0x14]`, sfx at `[+0x1A]` and speech as a
 * flag at `[+0x18]` — and the in-mission menu writes them directly; the army
 * takes them when the battle ends (./armySound.ts).
 *
 * **The music hangs under the MASTER on purpose**, which buys two things for
 * nothing: the pause's `suspendAudio` freezes the track mid-bar with
 * everything else, and the master knob reaches it — which is what the exe does
 * too, its master path being re-applied to the music (0x43C720). The exe has
 * no separate music slider, and neither does this.
 *
 * **Between the master and everything but the music sits the FOCUS gain**, at
 * zero while the window is not in front (audio/focus.ts). Every sound the exe
 * plays through DirectSound goes quiet on alt-tab and plays on unheard; its
 * music is a CD play DirectSound does not reach, and stays audible
 * (`library/window-focus.md` § The sound). So the effects, the speech and a
 * preview past the effects knob pass through it, and the music does not.
 */
let masterGain: GainNode | null = null
let focusGain: GainNode | null = null
let sfxGain: GainNode | null = null
let speechGain: GainNode | null = null
let musicGain: GainNode | null = null

function mixer(): { sfx: GainNode; speech: GainNode; music: GainNode } | null {
  const ctx = context()
  if (!ctx) return null
  if (!masterGain || !focusGain || !sfxGain || !speechGain || !musicGain) {
    masterGain = ctx.createGain()
    masterGain.connect(ctx.destination)
    focusGain = ctx.createGain()
    focusGain.connect(masterGain)
    quietWhenAway(focusGain)
    sfxGain = ctx.createGain()
    sfxGain.connect(focusGain)
    speechGain = ctx.createGain()
    speechGain.connect(focusGain)
    musicGain = ctx.createGain()
    musicGain.connect(masterGain)
  }
  return { sfx: sfxGain, speech: speechGain, music: musicGain }
}

/** Where a sound EFFECT goes. Null only when there is no audio at all. */
export const sfxOut = (): AudioNode | null => mixer()?.sfx ?? null
/** Where a sound goes that the effects knob must not reach — only the master
 * does, and the window's focus like every other DirectSound sound. */
const masterOut = (): AudioNode | null => (mixer() ? focusGain : null)
/** Where a SPOKEN line goes — the sergeant, and a pig's own noises. */
export const speechOut = (): AudioNode | null => mixer()?.speech ?? null
/** Where the level's TRACK goes (audio/music.ts). */
export const musicOut = (): AudioNode | null => mixer()?.music ?? null

/**
 * Where the two knobs and the switch STAND, in the engine's own 0..100 — the
 * exe's sound manager keeps exactly these (`[+0x14]`, `[+0x1A]`, `[+0x18]`),
 * and both menus that work them write here: the pause in a mission and
 * VOLUME CONTROL on the frontend. So the pause opens on whatever the
 * frontend left, and the other way round. They are kept apart from the gain
 * nodes because a machine with no audio device has no nodes, and the levels
 * are still what the menus show.
 */
const engine: EngineLevels = { master: 100, sfx: 100, speech: true, mode: 1 }

/** What the engine's knobs and switch stand at now (see above). */
export const engineMix = (): EngineLevels => ({ ...engine })

/** The MODE, MONO, STEREO or SURROUND, which the engine starts on STEREO
 * (0x426E14). It is kept and changes nothing that is heard
 * (senyaak/pigs-of-worldwar#983). */
export function setSoundMode(mode: EngineLevels['mode']): void {
  engine.mode = mode
}

/** 0..100, the same range the menu's twenty-cell bar counts in fives. */
export function setMasterVolume(percent: number): void {
  engine.master = Math.max(0, Math.min(100, percent))
  const level = mixer()
  if (level && masterGain) masterGain.gain.value = engine.master / 100
}

export function setSfxVolume(percent: number): void {
  engine.sfx = Math.max(0, Math.min(100, percent))
  const level = mixer()
  if (level) level.sfx.gain.value = engine.sfx / 100
}

/**
 * …and the MUSIC's own trim, which no menu writes.
 *
 * Every CD play carries its own level on the exe's 0..100 scale (0x43C720):
 * 70 at the in-battle music sites (`push 0x46` before 0x43b4c0), so the
 * track sits well under the effects rather than level with them
 * (`anim/cd-music.md` § The level). `audio/cdPlayer.ts` sets it as each
 * track starts; the console can move it.
 */
export function setMusicVolume(percent: number): void {
  const level = mixer()
  if (level) level.music.gain.value = Math.max(0, Math.min(100, percent)) / 100
}

/**
 * SPEECH is a switch and not a slider, which is what the exe makes it: one
 * byte, written rather than flipped. Turning it off also CUTS the line being
 * spoken (0x4923EB), and that half is the speech domain's — this only stops
 * the next one being heard.
 */
let speechSwitch = true

/** Where the SPEECH switch stands — what the sergeant's turn-start arm is
 * gated on too (0x497FCE, lib/game/battle/handover.ts). */
export const speechIsOn = (): boolean => speechSwitch

/** Set the SPEECH switch (see above). */
export function setSpeechOn(on: boolean): void {
  speechSwitch = on
  engine.speech = on
  const level = mixer()
  if (level) level.speech.gain.value = on ? 1 : 0
}

/**
 * STOP EVERY SOUND IN THE GAME, and start them again — the PAUSE's silence
 * (`ui/battle/pause.ts`).
 *
 * One context is shared by the bank, the pig voices and the speech
 * (`context()` above), so suspending it is the whole of a pause's silence —
 * and it is a suspend rather than a stop because a suspended context keeps
 * what is playing exactly where it was: the sergeant resumes mid-word instead
 * of losing his line.
 *
 * Alt-tab is NOT this. There the sound plays on unheard and nothing stands
 * still (audio/focus.ts, the FOCUS gain in the mixer above).
 */
/** Whether the PAUSE is holding the context down — the difference between
 * "suspended by the pause" and "suspended by Chromium's autoplay gate",
 * which `wakeAudio` below must not confuse. */
let held = false

export function suspendAudio(): void {
  held = true
  void shared?.suspend()
}

export function resumeAudio(): void {
  held = false
  void shared?.resume()
}

/**
 * Where the one context STANDS — its state, its own clock (which runs on
 * unless the pause suspends it), and how loud the DirectSound side of the mix
 * is let through: 0 while the window is not in front (audio/focus.ts). The
 * only way a spec can hear it, since the window is muted under the suite
 * (src/main/index.ts).
 */
export interface AudioReading {
  state: AudioContextState
  time: number
  /** The FOCUS gain: what the effects and the speech pass through. */
  sound: number
}

export function audioClock(): AudioReading | null {
  if (!shared) return null
  return { state: shared.state, time: shared.currentTime, sound: focusGain === null ? 1 : focusGain.gain.value }
}

/**
 * Wake the context for a sound about to play — UNLESS the pause holds it.
 *
 * Chromium keeps a fresh context suspended until the page has been
 * interacted with, so every play site wants a resume in front of it; but a
 * bare `ctx.resume()` at a play site also un-suspended the PAUSE — any cue
 * fired while the game stood frozen quietly turned the whole mix back on.
 * Every play site goes through this instead.
 */
export function wakeAudio(): void {
  if (held) return
  if (shared?.state === 'suspended') void shared.resume()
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
    else {
      // Each speaker on a gain of its own, the side the pan points away from
      // turned down (audio/placing.ts).
      const { left, right } = panGains(pan)
      const sides = ctx.createChannelMerger(2)
      const toLeft = ctx.createGain()
      toLeft.gain.value = left
      const toRight = ctx.createGain()
      toRight.gain.value = right
      volume.connect(toLeft).connect(sides, 0, 0)
      volume.connect(toRight).connect(sides, 0, 1)
      sides.connect(out)
    }
    source.start()
  }

  /** A looping source on its own gain, kept so the loop can be retuned and
   * stopped; null until its buffer has arrived. */
  const startLoop = (name: string, gain: number, rate: number): { source: AudioBufferSourceNode; volume: GainNode } | null => {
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
    source.connect(volume).connect(sfxOut() ?? ctx.destination)
    source.start()
    return { source, volume }
  }

  /** A one-shot on its own gain and the two channels' gains, kept so it can
   * be cut; null until its buffer has arrived. The source is mono, so the
   * pan is the two copies' levels into a stereo merger (audio/placing.ts). */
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
    const { left, right } = panGains(placement.pan)
    const leftGain = ctx.createGain()
    leftGain.gain.value = left
    const rightGain = ctx.createGain()
    rightGain.gain.value = right
    const merger = ctx.createChannelMerger(2)
    source.connect(volume)
    volume.connect(leftGain).connect(merger, 0, 0)
    volume.connect(rightGain).connect(merger, 0, 1)
    merger.connect(sfxOut() ?? ctx.destination)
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
    loop(name, gain, rate) {
      if (!entries.has(name) || disposed) return NO_LOOP
      heard.push(name)
      let now = { gain, rate }
      let stopped = false
      let playing = buffers.has(name) ? startLoop(name, gain, rate) : null
      if (!buffers.has(name)) {
        void fetch(name).then(() => {
          if (!stopped) playing = startLoop(name, now.gain, now.rate)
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
