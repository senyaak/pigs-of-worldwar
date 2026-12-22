// PHASE 002 (domain) — the clips' own noises HEARD (#710): the renderer plays
// the bank's entry at the index the arm named, at the arm's volume and pitch,
// at the point, once, on the ring; and the bare steps of ids 11 and 12 play the
// ground alone. Pure, no Electron.
//
// `anim/clip-event-sounds.md` § How an arm places its sound: every arm calls
// `Sound::Play(index, volume, pitch, 0, 0, 0, 0, 0, point)` — a 2D sound placed
// once (`anim/sound-placement.md`, the first kind). `anim/audio-events.md`
// § The mix: the footstep's fourth argument skips the FT_SAND layer (0x4753C5).
// Which name is at which index is held to the installed bank by
// `e2e/002/audio.spec.ts`.

import { test, expect } from '@playwright/test'

import { ClipNoise } from '../src/lib/game/clipNoises'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { CLIP_NOISE_SOUNDS } from '../src/renderer/src/audio/clipNoiseSounds'
import { Place } from '../src/renderer/src/audio/ears'
import type { Ask, From } from '../src/renderer/src/audio/ears'
import { earsThat } from './listening'

const heard = (): { asks: { ask: Ask; from: From }[]; listen: ReturnType<typeof createBattleAudio>['listen'] } => {
  const asks: { ask: Ask; from: From }[] = []
  const audio = createBattleAudio(earsThat((ask, from) => void asks.push({ ask, from })))
  return { asks, listen: audio.listen }
}

test('#710 a clip noise plays its index\'s file at the arm\'s volume and pitch, at the point, on the ring', { tag: '@nodata' }, () => {
  const { asks, listen } = heard()
  const at = { x: 1, y: 2, z: 3 }
  listen({ kind: 'clipNoise', pig: 4, noise: ClipNoise.Sand, volume: 60, pitch: 127, at })
  // exe: 0x4748C2 — `Sound::Play(0x15, 0x3C, …)`; index 0x15 of the bank is FT_SAND
  expect(asks).toEqual([{ ask: { sound: 'FT_SAND', volume: 60, pitch: 127, place: Place.Point }, from: at }])
  // the bank's names for every index an arm plays (anim/clip-event-sounds.md § The arms)
  expect(CLIP_NOISE_SOUNDS[ClipNoise.Moan]).toBe('P_MOAN')
  expect(CLIP_NOISE_SOUNDS[ClipNoise.WhooHoo]).toBe('P_WHOHO')
})

test('#710 R9 a bare step plays the ground alone; any other step the ground over FT_SAND', { tag: '@nodata' }, () => {
  const { asks, listen } = heard()
  const at = { x: 0, y: 0, z: 0 }
  // exe: 0x4753C5..0x4753CB — argument 4 set, past the second play
  listen({ kind: 'stepped', pig: 0, at, surface: 1, foot: 2, soft: false, bare: true })
  expect(asks.map(({ ask }) => ask.sound)).toEqual(['FT_GRASS'])
  asks.length = 0
  // exe: 0x4753FD — argument 4 clear, FT_SAND under it
  listen({ kind: 'stepped', pig: 0, at, surface: 1, foot: 2, soft: false, bare: false })
  expect(asks.map(({ ask }) => ask.sound)).toEqual(['FT_GRASS', 'FT_SAND'])
})

test('#1196 the ground\'s sound and FT_SAND share the pitch, and each rolls its own volume', { tag: '@nodata' }, () => {
  const { asks, listen } = heard()
  const at = { x: 0, y: 0, z: 0 }
  const random = Math.random
  // The LCG's answers in the order asked for, as `rand() & 15`.
  const rolls = [4, 12, 15, 1]
  let asked = 0
  Math.random = () => (rolls[asked++] + 0.5) / 16
  try {
    listen({ kind: 'stepped', pig: 0, at, surface: 1, foot: 2, soft: false, bare: false })
    listen({ kind: 'stepped', pig: 0, at, surface: 1, foot: 1, soft: true, bare: false })
  } finally {
    Math.random = random
  }
  // exe: anim/audio-events.md, 0x4753AA..0x4753B6 and 0x4753E6..0x4753FA — `rand() & 15`
  // drawn once for the ground's sound and again for FT_SAND, each off argument 2: 45 for
  // a loud step, 30 for a quiet one. 0x47539F and 0x4753D5 push the one pitch to both:
  // 108 for foot 2 (0x475374), 92 for foot 1 (0x4752F6).
  expect(asks.map(({ ask }) => ({ sound: ask.sound, volume: ask.volume, pitch: ask.pitch }))).toEqual([
    { sound: 'FT_GRASS', volume: 45 - 4, pitch: 108 },
    { sound: 'FT_SAND', volume: 45 - 12, pitch: 108 },
    { sound: 'FT_GRASS', volume: 30 - 15, pitch: 92 },
    { sound: 'FT_SAND', volume: 30 - 1, pitch: 92 }
  ])
  expect(asked).toBe(4)
})
