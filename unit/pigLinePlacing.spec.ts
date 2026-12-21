// PHASE 002 (domain) — A PIG'S LINE IS HEARD FROM THE PIG
// (senyaak/pigs-of-worldwar#713): faint and to the side when far, placed again
// every step as the pig or the camera moves, at the recording's own speed and
// through the speech mixer (audio/linePlace.ts, audio/pigVoice.ts,
// audio/mixer.ts `speechLevel`).
//
// `[exe]` `speech/pig-line-placing.md` in the disasm repo: the positional line
// player 0x43BD70 (0x43BD70..0x43C25F), the re-placer 0x43D250
// (0x43D250..0x43D523), the manager's update 0x43C2C0, the speed 0x43D180 and
// the speech mixer 0x43DFE0; the falloff and the pan are the effects' own,
// `anim/audio-events.md` steps 7 and 8. The lines tied to nothing are
// `speech/sarge-builder.md` § The play.
//
// The context is the stand-in of `unit/standInAudio.ts`.

import { test, expect } from '@playwright/test'

import { heard, sources, StandInGain, StandInMerger } from './standInAudio'
import type { StandInSource } from './standInAudio'
import { createPigVoice, LINE_VOLUME, SHELTERED_TURN_VOLUME } from '../src/renderer/src/audio/pigVoice'
import type { PigVoice } from '../src/renderer/src/audio/pigVoice'
import { asideOf } from '../src/renderer/src/audio/placing'
import { setMasterVolume, setSfxVolume } from '../src/renderer/src/audio/mixer'
import { createSarge } from '../src/renderer/src/audio/sarge'
import { createSpeech } from '../src/renderer/src/audio/speech'
import type { Listener } from '../src/renderer/src/contracts/sound'
import type { Point } from '../src/lib/game/pose'
import type { PigId } from '../src/lib/game/events'

/** The engine steps that bring the battle to its `frame`-th step: 60 a second
 * against 25 (scale/frame-rate.md, 0x48F02B). */
const at = (frame: number): number => Math.ceil((frame * 60) / 25)

/** Let every promise already settled run its course. */
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/** The preload's `loadSound`, answering every file at once with eight bytes. */
const anyFile = (): void => {
  const host = globalThis as unknown as { window?: unknown }
  host.window = { api: { loadSound: () => Promise.resolve({ ok: true, data: new ArrayBuffer(8) }) } }
}

/** The newest source the stand-in has made. */
const newest = (): StandInSource => {
  const last = sources[sources.length - 1]
  if (last === undefined) throw new Error('no source was made')
  return last
}

/** What the speakers get of a source: its level and each side's level, every
 * gain to the destination multiplied. */
const ears = (source: StandInSource): { level: number; left: number; right: number } => {
  const level = source.to
  if (!(level instanceof StandInGain)) throw new Error('the line goes nowhere')
  const [left, right] = level.outs
  if (!(left instanceof StandInGain) || !(right instanceof StandInGain)) throw new Error('the line has no two sides')
  const side = (one: StandInGain): number => level.gain.value * heard(one as unknown as AudioNode)
  return { level: level.gain.value, left: side(left), right: side(right) }
}

/** A level in decibels, as a gain. */
const decibels = (dB: number): number => 10 ** (dB / 20)

interface Field {
  voice: PigVoice
  pigs: Map<PigId, Point>
  camera: Listener
}

/** A pig voice whose pigs stand on a field, the camera at the origin looking
 * along +z, so +x is the right of the screen (`library/handedness.md`). */
const field = (): Field => {
  const pigs = new Map<PigId, Point>()
  const camera: Listener = { at: { x: 0, y: 0, z: 0 }, yaw: Math.PI / 2 }
  const voice = createPigVoice(new Map(), { sergeant: () => false, speechOn: () => true }, (pig) => {
    const where = pigs.get(pig)
    return where === undefined ? null : asideOf(where, camera)
  })
  return { voice, pigs, camera }
}

/** `pig` at `where` says its next firing line, and it sounds. */
const says = async (one: Field, pig: PigId, where: Point): Promise<StandInSource> => {
  one.pigs.set(pig, where)
  one.voice.fire(pig, 1)
  await settled()
  return newest()
}

test.afterEach(() => {
  delete (globalThis as unknown as { window?: unknown }).window
  setMasterVolume(100)
  setSfxVolume(100)
})

test('R1 a pig\'s line is quieter the farther the pig is from the camera', { tag: '@nodata' }, async () => {
  anyFile()
  const one = field()
  // exe: speech/pig-line-placing.md § The numbers — the falloff of
  // 0x43D43C..0x43D480 at master 100: full close by…
  expect(ears(await says(one, 0, { x: 0, y: 0, z: 0 })).level).toBe(1)
  expect(one.voice.said()[0].heard).toBe(100)
  // …75 at 8192, −8.75 dB through the speech mixer (0x43E04C..0x43E057)…
  expect(ears(await says(one, 1, { x: 0, y: 0, z: 8192 })).level).toBeCloseTo(decibels(-8.75), 10)
  expect(one.voice.said()[1].heard).toBe(75)
  // …62 at 10000…
  await says(one, 2, { x: 0, y: 0, z: 10000 })
  expect(one.voice.said()[2].heard).toBe(62)
  // …and silent from 15545: under 10 the mixer silences it (0x43E03E).
  expect(ears(await says(one, 3, { x: 0, y: 0, z: 15544 })).level).toBeGreaterThan(0)
  expect(ears(await says(one, 4, { x: 0, y: 0, z: 15545 })).level).toBe(0)
  one.voice.dispose()
})

test('R2 a pig off to one side is heard on that side, and in the middle ahead or behind', { tag: '@nodata' }, async () => {
  anyFile()
  const one = field()
  // exe: 0x43D498..0x43D4EC — 100 × table[(bearing − yaw − 0x800) & 0xFFF]:
  // well off to the right is +100, which the pan setter takes past 3500 to
  // the other side silent (0x43D131..0x43D15B).
  const right = ears(await says(one, 0, { x: 4000, y: 0, z: 0 }))
  expect(one.voice.said()[0].pan).toBe(100)
  expect(right.left).toBe(0)
  expect(right.right).toBeCloseTo(right.level, 10)
  const left = ears(await says(one, 1, { x: -4000, y: 0, z: 0 }))
  expect(one.voice.said()[1].pan).toBe(-100)
  expect(left.right).toBe(0)
  // Half-way round, 45° to the right: 70, 28 dB off the left and not all of it.
  const aside = ears(await says(one, 2, { x: 4000, y: 0, z: 4000 }))
  expect(one.voice.said()[2].pan).toBe(70)
  expect(aside.left / aside.level).toBeCloseTo(decibels(-28), 10)
  // Straight ahead and straight behind, in the middle.
  for (const [pig, z] of [
    [3, 4000],
    [4, -4000]
  ] as const) {
    const middle = ears(await says(one, pig, { x: 0, y: 0, z }))
    expect(one.voice.said()[pig].pan).toBe(0)
    expect(middle.left).toBeCloseTo(middle.right, 10)
  }
  one.voice.dispose()
})

test('R3 the line moves with the pig and the camera, once every step', { tag: '@nodata' }, async () => {
  anyFile()
  const one = field()
  const line = await says(one, 0, { x: 0, y: 0, z: 0 })
  expect(ears(line).level).toBe(1)
  // The pig walks off to the right while it speaks.
  one.pigs.set(0, { x: 8192, y: 0, z: 0 })
  // exe: the manager's update 0x43C2C0 calls 0x43D250 once a battle step
  // (0x43C2FE..0x43C329): nothing between two steps…
  one.voice.update(at(0))
  expect(ears(line).level).toBe(1)
  // …and at the step, faded and panned from where the pig now stands
  // (0x43D3A8..0x43D4FD).
  one.voice.update(at(1))
  expect(one.voice.said()[0]).toMatchObject({ heard: 75, pan: 100 })
  expect(ears(line).level).toBeCloseTo(decibels(-8.75), 10)
  expect(ears(line).left).toBe(0)
  // The camera swings round to look along +x: the pig is ahead, in the middle
  // (0x43D276..0x43D307, the camera's yaw read again at the step).
  one.camera.yaw = 0
  one.voice.update(at(2))
  expect(one.voice.said()[0].pan).toBe(0)
  // …and flies off: 16384 away, nothing is left, and the pan goes to the
  // middle with it (0x43D493, 0x43D4F0).
  one.camera.at = { x: -8192, y: 0, z: 0 }
  one.voice.update(at(3))
  expect(one.voice.said()[0]).toMatchObject({ heard: 0, pan: 0 })
  expect(ears(line).level).toBe(0)
  one.voice.dispose()
})

test('R4 the line plays at the recording\'s own speed, follows MASTER and not the effects knob', { tag: '@nodata' }, async () => {
  anyFile()
  const one = field()
  const line = await says(one, 0, { x: 0, y: 0, z: 0 })
  // exe: 0x43D180 is given 100 (0x43B455): the file's own sample rate, and
  // the re-placer never sets it again.
  expect(line.playbackRate.value).toBe(1)
  // exe: 0x43DFE0 — the master and the speech level, no effects knob
  // (0x43DFF6..0x43E03C).
  setSfxVolume(0)
  one.voice.update(at(1))
  expect(ears(line).level).toBe(1)
  setMasterVolume(50)
  one.voice.update(at(2))
  expect(ears(line).level).toBeCloseTo(decibels(-17.5), 10)
  expect(line.playbackRate.value).toBe(1)
  one.voice.dispose()
})

test('R4 the opening line said from shelter starts at half volume and falls silent sooner', { tag: '@nodata' }, async () => {
  anyFile()
  const one = field()
  // exe: 0x47255B passes 50, kept as the slot's base volume (0x43D060, read
  // by the re-placer at 0x43D462): −17.5 dB close by.
  one.pigs.set(0, { x: 0, y: 0, z: 0 })
  one.voice.turn(0, 1, 100, SHELTERED_TURN_VOLUME)
  await settled()
  expect(ears(newest()).level).toBeCloseTo(decibels(-17.5), 10)
  // …and silent from 14656, where a line at 100 is still heard
  // (speech/pig-line-placing.md § The numbers).
  one.pigs.set(1, { x: 0, y: 0, z: 14655 })
  one.voice.turn(1, 1, 100, SHELTERED_TURN_VOLUME)
  await settled()
  expect(ears(newest()).level).toBeGreaterThan(0)
  one.pigs.set(2, { x: 0, y: 0, z: 14656 })
  one.voice.turn(2, 1, 100, SHELTERED_TURN_VOLUME)
  await settled()
  expect(ears(newest()).level).toBe(0)
  one.pigs.set(3, { x: 0, y: 0, z: 14656 })
  one.voice.turn(3, 1, 100, LINE_VOLUME)
  await settled()
  expect(ears(newest()).level).toBeGreaterThan(0)
  one.voice.dispose()
})

test('R5 the sergeant\'s and the instructor\'s lines are not placed: in the middle, at full level', { tag: '@nodata' }, async () => {
  anyFile()
  // exe: speech/sarge-builder.md § The play — 0x43BB80, a slot with no object
  // and pan 0, never re-placed (`[slot+0x14]` stays 0, 0x43CE89;
  // speech/pig-line-placing.md § Which lines are placed).
  const sarge = createSarge()
  sarge.play(2, 1)
  await settled()
  const his = newest()
  expect(his.to).toBeInstanceOf(StandInGain)
  expect(his.to).not.toBeInstanceOf(StandInMerger)
  expect((his.to as StandInGain).outs).toHaveLength(1)
  expect(heard(his.to as unknown as AudioNode)).toBe(1)
  sarge.dispose()
  // …and the training ground's instructor (0x43B530 → 0x43BB80 at 0x43B82E).
  const instructor = createSpeech()
  instructor.play(2)
  await settled()
  const theirs = newest()
  expect(theirs).not.toBe(his)
  expect((theirs.to as StandInGain).outs).toHaveLength(1)
  expect(heard(theirs.to as unknown as AudioNode)).toBe(1)
  instructor.dispose()
})
