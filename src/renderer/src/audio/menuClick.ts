// The PAUSE MENU's own noise.
//
// Every sound the pause menu makes is ONE sample at three pitches: index 0x61
// of `Audio/sfxday.srl`, which is `S_SELECT`, played at 0x64 for the cursor
// and for opening and closing, 0x96 for a volume step so the player hears the
// new level, and 0x82 for a toggle (exe 0x43A780 with those three; the rules
// carry the numbers, `lib/game/pauseMenu.ts`).
//
// It is played on the game's one context like every effect: the pause mutes
// and holds the battle's sounds one by one (audio/battleSound.ts), as the exe
// does before it plays the click on the same engine (0x43A5F0, then 0x43A780),
// so the click is heard alone. It is a DirectSound sample in the exe like
// every other, so it goes on the effects' bus and quiet with them while the
// window is not in front (audio/mixer.ts, audio/focus.ts).
//
// It plays nothing else, ever. If a second in-battle menu wants a noise, it
// wants this file's shape, not this file's buffer.

import { reportFailure } from '../failures/report'
import { context, effectLevel, effectsOut, wakeAudio } from './mixer'

let click: AudioBuffer | null = null
let loading: Promise<void> | null = null

/**
 * Fetch and decode the one sample, once, which needs the game folder: a battle
 * asks for it as it opens (ui/battle/open.ts). A miss is a report and silence —
 * a stripped install still pauses.
 */
export function loadMenuClick(srlPath: string, name: string): Promise<void> {
  if (loading) return loading
  loading = (async () => {
    const result = await window.api.loadSoundBank(srlPath)
    if (!result.ok) {
      reportFailure('loading the menu click', result.error)
      return
    }
    const entry = result.bank.entries.find((one) => one.name === name)
    if (!entry) {
      reportFailure('loading the menu click', `${name} is not in ${srlPath}`)
      return
    }
    const file = await window.api.loadSound(entry.path.replace(/\\/g, '/'))
    if (!file.ok) {
      reportFailure('loading the menu click', file.error)
      return
    }
    const ctx = context()
    if (ctx === null) return
    try {
      // decodeAudioData detaches what it is given, so it gets a copy.
      const bytes = new Uint8Array(file.data)
      click = await ctx.decodeAudioData(bytes.buffer as ArrayBuffer)
    } catch (error) {
      reportFailure('decoding the menu click', error)
      click = null
    }
  })()
  return loading
}

/** Whether the sample is here to be played: the only way a spec can tell. */
export const menuClickLoaded = (): boolean => click !== null

/** The volume of every one of the menu's noises, 0x50 (0x491F84, 0x491FC7,
 * 0x4921B5 and the rest of the pause's thirteen calls of 0x43A780). */
const CLICK_VOLUME = 80

/**
 * Play it, `rate` being the exe's pitch over its own 0x64.
 *
 * Its level goes through the mixer's own rule (audio/mixer.ts, `effectLevel`):
 * the click is the volume PREVIEW, the one sound a player hears while setting
 * the two sliders, so it has to follow both.
 */
export function playMenuClick(rate: number): void {
  const ctx = context()
  const out = effectsOut()
  if (!ctx || !out || !click) return
  const level = effectLevel(CLICK_VOLUME / 100)
  if (level <= 0) return
  // Chromium holds a fresh context suspended until the page has been clicked,
  // and a pause is a keypress rather than a click.
  wakeAudio()
  const source = ctx.createBufferSource()
  source.buffer = click
  source.playbackRate.value = rate
  const gain = ctx.createGain()
  gain.gain.value = level
  source.connect(gain)
  gain.connect(out)
  source.start()
}
