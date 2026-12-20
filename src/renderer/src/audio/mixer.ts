// THE MIXER: the one AudioContext, the buses under it, and where the menus'
// knobs stand.
//
// Split out of audio/bank.ts, which plays the files: what a sound goes
// through belongs to the whole of audio, the speech and the music included.

import { quietWhenAway } from './focus'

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
 * flag at `[+0x18]` — and the in-mission menu writes them directly, which is
 * why a volume set there lasts as long as the process and no longer.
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
export const masterOut = (): AudioNode | null => (mixer() ? focusGain : null)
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
const engine = { master: 100, sfx: 100, speech: true }

/** What the engine's knobs and switch stand at now (see above). */
export const engineMix = (): { master: number; sfx: number; speech: boolean } => ({ ...engine })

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
