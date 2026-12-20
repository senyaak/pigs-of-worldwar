// The PAUSE MENU's own noise — and it has a context of its own, on purpose.
//
// Every sound the pause menu makes is ONE sample at three pitches: index 0x61
// of `Audio/sfxday.srl`, which is `S_SELECT`, played at 0x64 for the cursor
// and for opening and closing, 0x96 for a volume step so the player hears the
// new level, and 0x82 for a toggle (exe 0x43A780 with those three; the rules
// carry the numbers, `lib/game/pauseMenu.ts`).
//
// **Why it does not share the game's `AudioContext`.** A pause SUSPENDS that
// one, which is what holds a half-spoken line exactly where it was instead of
// losing it — and a suspended context renders nothing at all, menu clicks
// included. The exe has no such trouble: it pauses twelve channel slots by
// hand (0x43A5F0) and then plays the click on the same engine. One extra
// context is the cheapest thing that gives both halves.
//
// It is a DirectSound sample in the exe like every other, so it goes quiet
// with them while the window is not in front: its own output passes through
// a focus gain (audio/focus.ts).
//
// It plays nothing else, ever. If a second in-battle menu wants a noise, it
// wants this file's shape, not this file's buffer.

import { reportFailure } from '../failures/report'
import { quietWhenAway } from './focus'
import { effectLevel } from './mixer'

let ctx: AudioContext | null = null
/** Where every click goes: silent while the window is not in front. */
let out: GainNode | null = null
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
    try {
      ctx = new AudioContext()
      out = ctx.createGain()
      out.connect(ctx.destination)
      quietWhenAway(out)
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
 * Its level goes through the mixer's own rule (audio/mixer.ts, `effectLevel`)
 * though its context is its own: the click is the volume PREVIEW, the one
 * sound a player hears while setting the two sliders, so it has to follow both.
 */
export function playMenuClick(rate: number): void {
  if (!ctx || !out || !click) return
  const level = effectLevel(CLICK_VOLUME / 100)
  if (level <= 0) return
  // Chromium holds a fresh context suspended until the page has been clicked,
  // and a pause is a keypress rather than a click.
  if (ctx.state === 'suspended') void ctx.resume()
  const source = ctx.createBufferSource()
  source.buffer = click
  source.playbackRate.value = rate
  const gain = ctx.createGain()
  gain.gain.value = level
  source.connect(gain)
  gain.connect(out)
  source.start()
}
