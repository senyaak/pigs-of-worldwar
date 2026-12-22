// THE MIXER: the one AudioContext, the buses under it, and where the menus'
// knobs stand.
//
// Split out of audio/bank.ts, which plays the files: what a sound goes
// through belongs to the whole of audio, the speech and the music included.

import type { EngineLevels } from '../../../lib/game/volumeControl'
import { quietWhenAway } from './focus'
import { loudness, mixed } from './placing'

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
 * THE MIXER — a master with two buses under it, the effects beside them, and
 * the knobs are the menus'.
 *
 * SPEECH carries the sergeant and the pig voices, MUSIC carries the level's
 * track (audio/music.ts). The exe keeps master at `[+0x14]` of its sound
 * manager, sfx at `[+0x1A]` and speech as a flag at `[+0x18]`, and the menus
 * write them directly; the army takes them when the battle ends
 * (./armySound.ts).
 *
 * **The EFFECTS have no gain of the master's or of the effects knob's.** The
 * exe takes both into a sound's volume BEFORE its curve of loudness
 * (0x43DF60), so a knob at half is 17.5 dB off every effect and not 6:
 * `effectLevel` below, which every one of them goes through (audio/voice.ts).
 *
 * **The music hangs under the MASTER on purpose**: the master knob reaches it,
 * which is what the exe does too, its master path being re-applied to the
 * music (0x43C720). The exe has no separate music slider, and neither does
 * this.
 *
 * **A spoken line takes the master one of two ways** (`anim/pause-sound.md`
 * § What the speech line's loudness is after the pause). A pig's line is
 * placed in the world and re-placed every step through the speech mixer, so
 * the master of that step is always on it (0x43D250 → 0x43D0A0, 0x43D0B6..
 * 0x43D0CA): it is given `speechLevel` of its faded volume as it starts and
 * at every battle step (audio/linePlace.ts), and `speechOut` has no gain of
 * the master's. The sergeant's and the instructor's are tied to nothing and
 * have their volume set once, as they start (0x43D060): `lineOut` gives each
 * its own gain at the master of that moment, which no later move of the knob
 * reaches.
 *
 * **The FOCUS gains are at zero while the window is not in front**
 * (audio/focus.ts): one under every spoken line, and the effects' own bus.
 * Every sound the exe plays through DirectSound goes quiet on alt-tab and
 * plays on unheard; its music is a CD play DirectSound does not reach, and
 * stays audible (`library/window-focus.md` § The sound).
 */
let masterGain: GainNode | null = null
let focusGain: GainNode | null = null
let effectsGain: GainNode | null = null
let speechGain: GainNode | null = null
let musicGain: GainNode | null = null

interface Buses {
  effects: GainNode
  /** The SPEECH switch, under every spoken line. */
  speech: GainNode
  music: GainNode
}

function mixer(): Buses | null {
  const ctx = context()
  if (!ctx) return null
  if (!masterGain || !focusGain || !effectsGain || !speechGain || !musicGain) {
    masterGain = ctx.createGain()
    masterGain.connect(ctx.destination)
    focusGain = ctx.createGain()
    focusGain.connect(ctx.destination)
    quietWhenAway(focusGain)
    effectsGain = ctx.createGain()
    effectsGain.connect(ctx.destination)
    quietWhenAway(effectsGain)
    speechGain = ctx.createGain()
    speechGain.connect(focusGain)
    musicGain = ctx.createGain()
    musicGain.connect(masterGain)
    masterGain.gain.value = engine.master / 100
  }
  return { effects: effectsGain, speech: speechGain, music: musicGain }
}

/** Where a sound EFFECT goes, its volume already through `effectLevel`. Null
 * only when there is no audio at all. */
export const effectsOut = (): AudioNode | null => mixer()?.effects ?? null
/** Where a pig's SPOKEN line goes, its level already through `speechLevel`:
 * the SPEECH switch and the focus, and no gain of the master's (see above). */
export const speechOut = (): AudioNode | null => mixer()?.speech ?? null
/**
 * Where ONE line tied to nothing goes — the sergeant's, the instructor's: a gain
 * of its own at the master as the line starts, never moved after (0x43D060;
 * see above). Asked once a line.
 */
export function lineOut(): AudioNode | null {
  const ctx = context()
  const buses = mixer()
  if (ctx === null || buses === null) return null
  const level = ctx.createGain()
  level.gain.value = engine.master / 100
  level.connect(buses.speech)
  return level
}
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
 *
 * It starts as the exe's manager is built (0x4398E6..0x43992C), and the front
 * end hands it levels of its own as it opens (./armySound.ts), before a sound
 * is heard.
 */
const engine: EngineLevels = { master: 100, sfx: 80, speech: true, mode: 1 }

/** What the engine's knobs and switch stand at now (see above). */
export const engineMix = (): EngineLevels => ({ ...engine })

/** The MODE, MONO, STEREO or SURROUND, which the engine starts on STEREO
 * (0x439925). It is kept and changes nothing that is heard
 * (senyaak/pigs-of-worldwar#983). */
export function setSoundMode(mode: EngineLevels['mode']): void {
  engine.mode = mode
}

/** 0..100, the same range the menu's twenty-cell bar counts in fives. */
export function setMasterVolume(percent: number): void {
  engine.master = Math.max(0, Math.min(100, percent))
  if (mixer() !== null && masterGain !== null) masterGain.gain.value = engine.master / 100
  remix()
}

export function setSfxVolume(percent: number): void {
  engine.sfx = Math.max(0, Math.min(100, percent))
  remix()
}

/** Who has sounds in the air whose level is the knobs' (audio/bank.ts). */
let remix: () => void = () => {}
export const whenRemixed = (then: () => void): void => {
  remix = then
}

/**
 * **What an effect is heard at**: its volume, the exe's over 100, with the
 * knobs taken into it and then through the curve (audio/placing.ts, `mixed`,
 * `loudness`; 0x43DF60). `full` leaves the effects knob out (audio/bank.ts).
 */
export const effectLevel = (gain: number, full = false): number =>
  loudness(mixed(Math.round(gain * 100), engine.master, full ? 100 : engine.sfx))

/**
 * The SPEECH level, the manager's `[mgr+0x1C]`: 100 for the whole game
 * (`speech/sarge-builder.md` § Volume).
 */
const SPEECH_LEVEL = 100

/**
 * **What a pig's line is heard at**: the speech mixer 0x43DFE0, its volume
 * with the MASTER's percentage and then the speech level's taken into it, each
 * rounded toward zero, and through the same curve as an effect
 * (0x43DFF6..0x43E057; `speech/pig-line-placing.md` § The start). The effects
 * knob is not in it (audio/placing.ts, `mixed`, `loudness`).
 */
export const speechLevel = (volume: number): number => loudness(mixed(volume, engine.master, SPEECH_LEVEL))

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
 * Where the one context STANDS — its state, its own clock, and how loud the
 * DirectSound side of the mix is let through: 0 while the window is not in
 * front (audio/focus.ts). The only way a spec can hear it, since the window is
 * muted under the suite (src/main/index.ts).
 *
 * Nothing here ever suspends it: the pause mutes and holds sounds one by one,
 * as the exe does (`anim/pause-sound.md`; audio/battleSound.ts), and the
 * world's sounds play on unheard under it.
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
 * Wake the context for a sound about to play: Chromium keeps a fresh context
 * suspended until the page has been interacted with, so every play site wants
 * a resume in front of it.
 */
export function wakeAudio(): void {
  if (shared?.state === 'suspended') void shared.resume()
}
