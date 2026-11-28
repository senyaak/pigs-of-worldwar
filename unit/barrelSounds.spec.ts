// What a barrel sounds like as it goes off — the battle's audio wiring heard
// end to end, from the engine's `fired` event to what the bank is asked to play.
// Pure, no Electron.
//
// Every weapon's fire arm hangs off one jump table, 0x47cf8c, indexed by
// `skill - 6`, and every arm that makes a report plays it with
// `Sound::Play(index, volume, pitch)` — both of the last two percentages of
// nominal (anim/audio-events.md). Index to file is `Audio/sfxday.srl`'s own
// order: 36 L_BAZOO, 41 L_MORT, 42 L_PISTOL, 43 L_RIFLE.

import { test, expect } from '@playwright/test'

import { SILENT } from '../src/renderer/src/audio/bank'
import type { Bank } from '../src/renderer/src/audio/bank'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'

interface Heard {
  name: string
  gain: number
  rate: number
}

/** The sounds one `fired` of `skill` asks the bank for. */
const report = (skill: number): Heard[] => {
  const played: Heard[] = []
  const bank: Bank = {
    ...SILENT,
    play: (name, options) => void played.push({ name, gain: options?.gain ?? 1, rate: options?.rate ?? 1 })
  }
  createBattleAudio(() => bank).listen({ kind: 'fired', skill })
  return played
}

test('the RIFLE is L_RIFLE, flat', { tag: '@nodata' }, () => {
  // exe: weapons/fire/bazooka.md, skill 7's arm 0x47a2f6 — Sound::Play(0x2B, 100, 100) at 0x47a32b; 43 is L_RIFLE
  expect(report(7)).toEqual([{ name: 'L_RIFLE', gain: 1, rate: 1 }])
})

test('the SNIPER RIFLE is the rifle’s report played deeper, at pitch 90', { tag: '@nodata' }, () => {
  // exe: weapons/fire/bazooka.md, skill 11's arm 0x47a4cc — Sound::Play(0x2B, 100, 0x5A) at 0x47a501
  expect(report(11)).toEqual([{ name: 'L_RIFLE', gain: 1, rate: 0.9 }])
})

test('the GRENADE LAUNCHER is the bazooka’s L_BAZOO', { tag: '@nodata' }, () => {
  // exe: weapons/fire/bazooka.md, skill 30's arm 0x47b10e — Sound::Play(0x24, 100, 100) at 0x47b143; 36 is L_BAZOO
  expect(report(30)).toEqual([{ name: 'L_BAZOO', gain: 1, rate: 1 }])
})

test('the reports already wired keep their own', { tag: '@nodata' }, () => {
  // exe: anim/audio-events.md, skill 6's Sound::Play(0x2A, 100, 100) at 0x47a26f; 42 is L_PISTOL
  expect(report(6)).toEqual([{ name: 'L_PISTOL', gain: 1, rate: 1 }])
  // exe: weapons/fire/bazooka.md, skill 29's arm 0x47ae6e — Sound::Play(0x24, 100, 100) at 0x47ae9d
  expect(report(29)).toEqual([{ name: 'L_BAZOO', gain: 1, rate: 1 }])
  // exe: weapons/cluster.md, skill 28's arm — Sound::Play(0x29, 100, 100) at 0x47ade5; 41 is L_MORT
  expect(report(28)).toEqual([{ name: 'L_MORT', gain: 1, rate: 1 }])
})

test('37 TNT still plays none', { tag: '@nodata' }, () => {
  // play: src/renderer/src/audio/battle.ts records it — "какой ещё файред на
  // динамит": a charge put down is not a weapon going off (lib/game/lobs.ts emits
  // no `fired` for it), and even a `fired` of 37 is heard as nothing.
  expect(report(37)).toEqual([])
})
