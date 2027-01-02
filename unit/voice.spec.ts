// PHASE 002 (domain) — WHAT THE SPEAKERS ARE GIVEN: a sound played through the
// real bank and the real mixer, its gain, its sides and its rate, and what the
// knobs do to one already sounding (audio/bank.ts, audio/voice.ts,
// audio/mixer.ts; `anim/moment-sounds.md` § The two entries,
// `anim/audio-events.md` § Where the sound is).
//
// The context is the stand-in of `unit/standInAudio.ts`, the files are empty.

import { test, expect } from '@playwright/test'

import { loadBank } from '../src/renderer/src/audio/bank'
import type { Bank } from '../src/renderer/src/audio/bank'
import { Pool } from '../src/renderer/src/audio/channels'
import { setMasterVolume, setSfxVolume } from '../src/renderer/src/audio/mixer'
import { StandInGain, heard, openKnobs, sources } from './standInAudio'
import type { StandInSource } from './standInAudio'

const NAMES = ['E_1000P', 'S_CLOCK']

/** A bank off a stand-in install, its files already loaded. */
const stocked = async (): Promise<Bank> => {
  ;(globalThis as unknown as { window: unknown }).window = {
    api: {
      loadSoundBank: () =>
        Promise.resolve({ ok: true, bank: { entries: NAMES.map((name, index) => ({ index, name, path: name })) } }),
      loadSound: () => Promise.resolve({ ok: true, data: [] })
    }
  }
  const bank = await loadBank('Audio/sfxday.srl')
  for (const name of NAMES) await bank.seconds(name)
  return bank
}

/** The gain a source goes out at, and what each side of it is let through. */
const given = (source: StandInSource): { decibels: number; left: number; right: number } => {
  const volume = source.to
  if (!(volume instanceof StandInGain)) throw new Error('a source with no volume')
  const [left, right] = volume.outs
  if (!(left instanceof StandInGain) || !(right instanceof StandInGain)) throw new Error('a volume with no sides')
  expect(heard(left as unknown as AudioNode), 'the side reaches the speakers').toBe(left.gain.value)
  return { decibels: 20 * Math.log10(volume.gain.value), left: left.gain.value, right: right.gain.value }
}

const newest = (): StandInSource => sources[sources.length - 1]

test.beforeEach(openKnobs)

test.afterEach(() => {
  for (const source of sources) if (source.playing) source.stop()
})

test('R6 a volume is (v − 100) × 35 hundredths of a decibel: 50 is 17.5 dB down', { tag: '@nodata' }, async () => {
  const bank = await stocked()
  bank.play('E_1000P', { gain: 0.5, rate: 1.3, pan: 50 })
  const { decibels, left, right } = given(newest())
  // exe: 0x43DFBE..0x43DFDA.
  expect(decibels).toBeCloseTo(-17.5, 9)
  // exe: 0x43CA6F..0x43CAD6 — pan 50 takes 20 dB off the left.
  expect(left).toBeCloseTo(0.1, 10)
  expect(right).toBe(1)
  expect(newest().playbackRate.value).toBe(1.3)
  // …and under 10 nothing: silent, though it plays.
  bank.play('E_1000P', { gain: 0.09 })
  expect(given(newest()).decibels).toBe(-Infinity)
  expect(newest().playing).toBe(true)
})

test('#1563 R3 a pitch of 0 to 7 is that many hundredths of the recorded speed, and never under 100 Hz', { tag: '@nodata' }, async () => {
  const bank = await stocked()
  const rates = [0, 1, 7].map((pitch) => {
    bank.play('E_1000P', { rate: pitch / 100 })
    return newest().playbackRate.value * 22050
  })
  // exe: 0x43CB73..0x43CB86 — 22050 Hz by the pitch by 0.01, held at 100 Hz or more.
  expect(rates.map((rate) => Math.round(rate * 10) / 10)).toEqual([100, 220.5, 1543.5])
})

test('R6 both knobs are taken in BEFORE the curve, and a sound in the air follows them', { tag: '@nodata' }, async () => {
  const bank = await stocked()
  bank.play('S_CLOCK', { loop: true })
  expect(given(newest()).decibels).toBe(0)
  setSfxVolume(50)
  // exe: 0x43DF60..0x43DFBD — 100 × 50 / 100 is 50, and the curve over it.
  expect(given(newest()).decibels).toBeCloseTo(-17.5, 9)
  setMasterVolume(50)
  // 100 → 50 → 25: 75 × 35 hundredths.
  expect(given(newest()).decibels).toBeCloseTo(-26.25, 9)
})

test('R6 a sound set again keeps what it was not told', { tag: '@nodata' }, async () => {
  const bank = await stocked()
  const voice = bank.play('S_CLOCK', { loop: true, gain: 0.6, pan: -100 })
  voice.tune({ rate: 1.49 })
  expect(newest().playbackRate.value).toBe(1.49)
  const { decibels, left, right } = given(newest())
  expect(decibels).toBeCloseTo(-14, 9)
  expect([left, right]).toEqual([1, 0])
})

test('R4 the ninth positional sound at once is dropped: no source, no place in the list', { tag: '@nodata' }, async () => {
  const bank = await stocked()
  const before = sources.length
  const voices = Array.from({ length: 9 }, () => bank.play('E_1000P', { pool: Pool.World }))
  // exe: 0x43AA4C..0x43AA59 — eight channels; 0x43AAF5 — none idle.
  expect(voices.map((voice) => voice.channel)).toEqual([4, 5, 6, 7, 8, 9, 10, 11, null])
  expect(voices[8].done()).toBe(true)
  expect(sources.length - before).toBe(8)
  expect(bank.played()).toHaveLength(8)
  // …a file still on its way has its channel already: one that has ended, or
  // been cut, gives it back.
  voices[2].stop()
  expect(bank.play('E_1000P', { pool: Pool.World }).channel).toBe(6)
})

test('R4 the thirteenth 2D sound cuts the first', { tag: '@nodata' }, async () => {
  const bank = await stocked()
  const voices = Array.from({ length: 12 }, () => bank.play('E_1000P'))
  expect(voices.some((voice) => voice.done())).toBe(false)
  const thirteenth = bank.play('S_CLOCK')
  // exe: 0x43AB18 — the one on the channel is stopped, and the new one has it.
  expect(voices.filter((voice) => voice.done())).toHaveLength(1)
  expect(voices.find((voice) => voice.done())?.channel).toBe(thirteenth.channel)
})
