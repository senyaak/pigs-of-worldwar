// PHASE 002 (domain) — THE PAUSE AND THE SOUND (senyaak/pigs-of-worldwar#714):
// what the pause mutes, what it cuts for good, what it holds and what it gives
// back (audio/ears.ts, audio/holdable.ts, audio/sarge.ts, audio/pigVoice.ts,
// audio/cdPlayer.ts, audio/mixer.ts; the wiring is ui/battle/pause.ts).
//
// `[exe]` `anim/pause-sound.md` in the disasm repo: the mute 0x43A5F0
// (0x43A5F0..0x43A6C4) and the unmute 0x43A6D0 (0x43A6D0..0x43A779), the
// speech line's stop and play 0x43CFC0, the CD's pause 0x43C6C0 and resume
// 0x43C6D0; with `anim/audio-events.md` § Where the sound is for what a
// channel keeps (0x43C9C0 at 0x43AEB5).
//
// The context is the stand-in of `unit/standInAudio.ts`.

import { test, expect } from '@playwright/test'

import { heard, sources } from './standInAudio'
import type { StandInGain, StandInSource } from './standInAudio'
import { Pool } from '../src/renderer/src/audio/channels'
import { createCdPlayer } from '../src/renderer/src/audio/cdPlayer'
import { Place, createEars, ofPig } from '../src/renderer/src/audio/ears'
import type { Ears } from '../src/renderer/src/audio/ears'
import { playHoldable } from '../src/renderer/src/audio/holdable'
import { context, lineOut, setMasterVolume, speechOut } from '../src/renderer/src/audio/mixer'
import { createPigVoice } from '../src/renderer/src/audio/pigVoice'
import type { WhereIs } from '../src/renderer/src/audio/pigVoice'
import { createSarge } from '../src/renderer/src/audio/sarge'
import { ThingKind } from '../src/renderer/src/contracts/sound'
import type { Listener } from '../src/renderer/src/contracts/sound'
import type { Point } from '../src/lib/game/pose'
import type { PigId } from '../src/lib/game/events'
import { tellingBank } from './listening'
import type { Told } from './listening'

/** The engine steps that bring the battle to its `frame`-th step: 60 a second
 * against 25 (scale/frame-rate.md, 0x48F02B). */
const at = (frame: number): number => Math.ceil((frame * 60) / 25)

interface Field {
  ears: Ears
  told: Told[]
  pigs: Map<PigId, Point>
}

/** Ears over a bank that writes down what it is told, the camera at the origin
 * looking along +z; a positional sound gets channel 4, a 2D one 12. */
const field = (): Field => {
  const { bank, told } = tellingBank((play) => (play.pool === Pool.Ring ? 12 : 4))
  const ears = createEars(() => bank, { speaking: () => false })
  const camera: Listener = { at: { x: 0, y: 0, z: 0 }, yaw: Math.PI / 2 }
  const pigs = new Map<PigId, Point>([[0, { x: 0, y: 0, z: 0 }]])
  ears.attend({
    listener: () => camera,
    acting: () => 0,
    where: ({ kind, id }) => (kind === ThingKind.Pig ? (pigs.get(id) ?? null) : null)
  })
  return { ears, told, pigs }
}

/** Every pig where the camera is: its line neither falls off nor pans. */
const atTheCamera: WhereIs = () => ({ distance: 0, bearing: 0 })

/** 8192 units off: the fall-off leaves 75 of 100 (0x43ADA5..0x43ADDA). */
const FAR = { x: 0, y: 0, z: 8192 }

/** One of each kind of channel: a 2D bird on the ring, a bang at a point on a
 * positional channel, a cry riding a pig, and the tick, flat on a kept one. */
const fourSounds = (one: Field): ReturnType<Ears['play']>[] => [
  one.ears.play({ sound: 'AMB_1D', volume: 40, pitch: 100, place: Place.Point }, FAR),
  one.ears.play({ sound: 'I_BOOM', volume: 100, pitch: 100, place: Place.World }, FAR),
  one.ears.play({ sound: 'P_LAND1', volume: 90, pitch: 100, place: Place.Riding }, ofPig(0)),
  one.ears.play({ sound: 'S_CLOCK', volume: 60, pitch: 100, place: Place.FlatKept, pan: 50, loop: true }, null)
]

/** Let every promise already settled run its course. */
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/** The preload's `loadSound`, answering every file at once with eight bytes. */
const anyFile = (): void => {
  const host = globalThis as unknown as { window?: unknown }
  host.window = { api: { loadSound: () => Promise.resolve({ ok: true, data: new ArrayBuffer(8) }) } }
}

/** …or holding each file until the test says it lands. */
const heldFiles = (): { arrive(): Promise<void> } => {
  const waiting: ((file: { ok: true; data: ArrayBuffer }) => void)[] = []
  const host = globalThis as unknown as { window?: unknown }
  host.window = { api: { loadSound: () => new Promise((resolve) => waiting.push(resolve)) } }
  return {
    async arrive() {
      const answer = waiting.shift()
      if (answer === undefined) throw new Error('no file was asked for')
      answer({ ok: true, data: new ArrayBuffer(8) })
      await settled()
    }
  }
}

/** The stand-in's clock, moved by hand. */
const clockTo = (seconds: number): void => {
  const ctx = context()
  if (ctx === null) throw new Error('the stand-in context was not made')
  ;(ctx as unknown as { currentTime: number }).currentTime = seconds
}

/** The newest source the stand-in has made. */
const newest = (): StandInSource => {
  const last = sources[sources.length - 1]
  if (last === undefined) throw new Error('no source was made')
  return last
}

test.afterEach(() => {
  delete (globalThis as unknown as { window?: unknown }).window
  setMasterVolume(100)
  clockTo(0)
})

test('R1 the opening cuts the 2D sounds for good and mutes the world\'s, which play on', { tag: '@nodata' }, () => {
  const one = field()
  fourSounds(one)
  one.ears.mute()
  const [bird, bang, cry, tick] = one.told
  // exe: 0x43A646..0x43A655 — channels 12..23 released through 0x43C8E0.
  expect(bird.stopped).toBe(true)
  // exe: 0x43A61F..0x43A63C — channels 0..11 get 0x43C9C0(0): silent, not
  // stopped, the buffers playing on unheard.
  for (const muted of [bang, cry, tick]) {
    expect(muted.stopped, muted.name).toBe(false)
    expect(muted.now.gain, muted.name).toBe(0)
  }
  expect(one.ears.heard().map((sound) => sound.volume)).toEqual([30, 0, 0, 0])
})

test('R3 while muted, a world sound set again stays silent; its pitch is set', { tag: '@nodata' }, () => {
  const one = field()
  const [, , , tick] = fourSounds(one)
  one.ears.mute()
  tick.tune(100, 120)
  const clock = one.told[3]
  // exe: 0x43C4B9..0x43C4C5 — the volume by handle passes over channels 0..11
  // while `[mgr+0x2C]` is 1; 0x43C4E0 sets the pitch on every channel.
  expect(clock.now.gain).toBe(0)
  expect(clock.now.rate).toBe(1.2)
  one.ears.unmute()
  // exe: 0x43A6F8..0x43A70E — the unmute gives back what the mute saved, 60.
  expect(clock.now.gain).toBe(0.6)
})

test('R4 the closing gives back the world sounds still playing, and nothing cut', { tag: '@nodata' }, () => {
  const one = field()
  fourSounds(one)
  const [bird, bang, cry, tick] = one.told
  // exe: 0x43ADA5..0x43ADDA — the bang 8192 off is heard at 75 of its 100.
  expect(bang.first.gain).toBe(0.75)
  one.ears.mute()
  one.ears.unmute()
  // exe: 0x43A6F8..0x43A70E with 0x43C9C0 — a channel with no object is set
  // at once to the volume it kept (0x43C9E3..0x43CA04), and what Sound::Play
  // kept there is the volume BEFORE the fall-off (0x43AEB5): the bang comes
  // back at 100, louder than it went. The exe's defect, built as it is
  // (docs/facts/exe-fixes.md).
  expect(bang.now.gain).toBe(1)
  // …the tick, flat, at its own 60.
  expect(tick.now.gain).toBe(0.6)
  // exe: 0x43C9E3..0x43C9EC — a channel riding an object only keeps the
  // volume; it is heard again at the next step's placing (0x43CBB0).
  expect(cry.now.gain).toBe(0)
  one.ears.update(at(1))
  expect(cry.now.gain).toBe(0.9)
  // exe: the 2D channels were released at the mute and nothing gives them
  // back: no play again, no volume.
  expect(bird.tuned).toEqual([])
  expect(one.told).toHaveLength(4)
})

test('R4 a world sound that ran out while muted does not come back', { tag: '@nodata' }, () => {
  const one = field()
  fourSounds(one)
  const bang = one.told[1]
  one.ears.mute()
  bang.ended = true
  const tunes = bang.tuned.length
  one.ears.unmute()
  // exe: 0x43C9C4..0x43C9C9 — 0x43C9C0 does nothing on a channel whose buffer
  // the per-step poll has freed.
  expect(bang.tuned).toHaveLength(tunes)
  expect(one.ears.heard()[1].volume).toBe(0)
})

test('R2 R4 a held sound stops where it is and goes on from that very place', { tag: '@nodata' }, () => {
  const ctx = context()
  const out = speechOut()
  if (ctx === null || out === null) throw new Error('the stand-in context was not taken')
  let ends = 0
  clockTo(10)
  const line = playHoldable(ctx, {} as AudioBuffer, out, () => void ends++)
  const first = newest()
  expect(first.playing).toBe(true)
  clockTo(11.5)
  line.hold()
  // exe: 0x43CFC0(1) — DirectSound's `Stop`, which keeps the play position.
  expect(first.playing).toBe(false)
  expect(ends, 'a hold is not an end').toBe(0)
  clockTo(40)
  line.resume()
  // exe: 0x43CFC0(0) — `Play` again, from the position kept: 1.5 s in, the
  // time the pause stood not counted.
  expect(newest()).not.toBe(first)
  expect(newest().playing).toBe(true)
  expect(newest().offset).toBe(1.5)
  newest().onended?.()
  expect(ends).toBe(1)
})

test('R2 R4 the sergeant stops dead in the pause and carries on, still talking', { tag: '@nodata' }, async () => {
  anyFile()
  const sarge = createSarge()
  sarge.play(2, 1)
  await settled()
  const line = newest()
  expect(line.playing).toBe(true)
  clockTo(0.8)
  sarge.hold()
  // exe: 0x43A659..0x43A69F — the current line's slot gets 0x43CFC0(1); the
  // line is not ended (0x43D8BF..0x43D8D8: the timer sees nothing played).
  expect(line.playing).toBe(false)
  expect(sarge.saying()).toBe(true)
  sarge.resume()
  // exe: 0x43A712..0x43A754 — 0x43CFC0(0): it carries on from where it stopped.
  expect(newest().playing).toBe(true)
  expect(newest().offset).toBe(0.8)
  sarge.dispose()
})

test('R3 SPEECH off in the pause throws the stopped line away for good', { tag: '@nodata' }, async () => {
  anyFile()
  const sarge = createSarge()
  sarge.play(2, 1)
  await settled()
  sarge.hold()
  const made = sources.length
  sarge.stop()
  sarge.resume()
  // exe: 0x4923EB..0x492406 — SPEECH off cuts the current line; the unmute's
  // test 0x43BB10 then answers 0 and nothing is played again.
  expect(sarge.saying()).toBe(false)
  expect(sources).toHaveLength(made)
  sarge.dispose()

  const voice = createPigVoice(new Map(), { sergeant: () => false, speechOn: () => true }, atTheCamera)
  voice.fire(0, 1)
  await settled()
  const line = newest()
  voice.hold()
  // exe: the pig's line, held, is still up — a shot waits on it.
  expect(line.playing).toBe(false)
  expect(voice.saying()).toBe(true)
  voice.speechOff()
  voice.resume()
  expect(voice.saying()).toBe(false)
  expect(newest()).toBe(line)
  voice.dispose()
})

test('R2 R4 a pig\'s line held by the pause carries on from the syllable it stopped at', { tag: '@nodata' }, async () => {
  anyFile()
  const voice = createPigVoice(new Map(), { sergeant: () => false, speechOn: () => true }, atTheCamera)
  voice.fire(0, 1)
  await settled()
  clockTo(0.25)
  voice.hold()
  voice.resume()
  // exe: 0x43CFC0(1) then 0x43CFC0(0) on the current line's slot.
  expect(newest().playing).toBe(true)
  expect(newest().offset).toBe(0.25)
  voice.dispose()
})

test('R4 a pig\'s line comes back at the new MASTER, the sergeant\'s at its old one', { tag: '@nodata' }, async () => {
  anyFile()
  const voice = createPigVoice(new Map(), { sergeant: () => false, speechOn: () => true }, atTheCamera)
  voice.fire(0, 1)
  await settled()
  const line = newest().to as unknown as StandInGain
  setMasterVolume(50)
  const sergeants = lineOut()
  // exe: 0x43D060 — a line tied to nothing has its volume set once, as it
  // starts, with that moment's master.
  expect(heard(sergeants)).toBe(0.5)
  voice.hold()
  voice.resume()
  voice.update(at(1))
  // exe: 0x43D250 → 0x43D0A0 (0x43D0B6..0x43D0CA) — a pig's line is placed
  // again every step through the speech mixer 0x43DFE0, with that step's
  // master: 100 × 50 / 100 is 50, −17.5 dB (0x43E04C..0x43E057).
  expect(line.gain.value).toBeCloseTo(10 ** (-17.5 / 20), 10)
  setMasterVolume(100)
  voice.update(at(2))
  expect(line.gain.value).toBe(1)
  voice.dispose()
  // …and nothing sets the sergeant's again (`callers 43D060`: 0x43BCEE,
  // 0x43C1D3, both at a line's start).
  expect(heard(sergeants)).toBe(0.5)
})

test('R2 R4 the CD pauses and plays on from where it paused', { tag: '@nodata' }, async () => {
  anyFile()
  const cd = createCdPlayer()
  cd.play(5, 70)
  await settled()
  const track = newest()
  clockTo(12)
  cd.pause()
  // exe: 0x43A6A6..0x43A6B7 — a playing CD is marked and paused (MCI_PAUSE).
  expect(track.playing).toBe(false)
  expect(cd.sounding()).toBe(5)
  cd.resume()
  // exe: 0x43A759..0x43A769 — MCI_PLAY with no MCI_FROM: on from the paused
  // place to the end of its track.
  expect(newest().playing).toBe(true)
  expect(newest().offset).toBe(12)
  cd.dispose()
})

test('R2 a CD that is not playing is left alone, and one still loading starts paused', { tag: '@nodata' }, async () => {
  const files = heldFiles()
  const cd = createCdPlayer()
  // exe: 0x43C770 answers 1 only for MCI_MODE_PLAY; otherwise `[mgr+0x134]`
  // stays 0 from the head (0x43A5FF) and the CD is not paused.
  cd.pause()
  cd.play(4, 70)
  await files.arrive()
  expect(newest().playing).toBe(true)
  cd.resume()
  cd.play(6, 70)
  const made = sources.length
  cd.pause()
  await files.arrive()
  // The track was asked before the pause: it lands paused, and starts on the
  // close, from its top (0x43A6B1 marks only a CD the pause found playing).
  expect(sources).toHaveLength(made)
  cd.resume()
  expect(newest().playing).toBe(true)
  expect(newest().offset).toBe(0)
  cd.dispose()
})

test('R5 after ABORT nothing held comes back, and the next play is heard', { tag: '@nodata' }, async () => {
  anyFile()
  const cd = createCdPlayer()
  cd.play(5, 70)
  await settled()
  cd.pause()
  // exe: 0x492289..0x4922DE — ABORT writes mode 17 with no unmute: the music
  // stays paused, and the loss page's play is a play of its own (0x48491F).
  cd.stop()
  const made = sources.length
  cd.play(2, 60)
  await settled()
  // One source more, the new track's, and it is heard: nothing of the
  // battle's comes back, and the pause holds nothing after it.
  expect(sources).toHaveLength(made + 1)
  expect(newest().playing).toBe(true)
  cd.dispose()

  const sarge = createSarge()
  sarge.play(2, 1)
  await settled()
  sarge.hold()
  // exe: § Left by ABORT — the line stays stopped until the level's exit
  // deletes its slot (0x43C5A0 at 0x47E471); the next line is a line of its own.
  sarge.stop()
  sarge.play(21, 1)
  await settled()
  expect(newest().playing).toBe(true)
  sarge.dispose()
})
