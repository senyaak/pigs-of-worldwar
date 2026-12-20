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
  listen({ kind: 'stepped', at, surface: 1, foot: 2, soft: false, bare: true })
  expect(asks.map(({ ask }) => ask.sound)).toEqual(['FT_GRASS'])
  asks.length = 0
  // exe: 0x4753FD — argument 4 clear, FT_SAND under it
  listen({ kind: 'stepped', at, surface: 1, foot: 2, soft: false, bare: false })
  expect(asks.map(({ ask }) => ask.sound)).toEqual(['FT_GRASS', 'FT_SAND'])
})
