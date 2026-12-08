// What a barrel sounds like as it goes off — the battle's audio wiring heard
// end to end, from the engine's `fired` event to what the bank is asked to play.
// Pure, no Electron.
//
// Every weapon's fire arm hangs off one jump table, 0x47cf8c, indexed by
// `skill - 6`, and every arm that makes a report plays it with
// `Sound::Play(index, volume, pitch)` — both of the last two percentages of
// nominal (anim/audio-events.md). Index to file is `Audio/sfxday.srl`'s own
// order: 36 L_BAZOO, 37 L_FLAME, 38 L_HVYMG, 41 L_MORT, 42 L_PISTOL, 43 L_RIFLE.

import { test, expect } from '@playwright/test'

import { SILENT } from '../src/renderer/src/audio/bank'
import type { Bank } from '../src/renderer/src/audio/bank'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import type { BattleEvent } from '../src/lib/game/events'

interface Heard {
  name: string
  gain: number
  rate: number
}

/** The sounds one event asks the bank for. */
const heard = (event: BattleEvent): Heard[] => {
  const played: Heard[] = []
  const bank: Bank = {
    ...SILENT,
    play: (name, options) => void played.push({ name, gain: options?.gain ?? 1, rate: options?.rate ?? 1 })
  }
  createBattleAudio(() => bank).listen(event)
  return played
}

/** The sounds one `fired` of `skill` asks the bank for. */
const report = (skill: number): Heard[] => heard({ kind: 'fired', skill })

test('the RIFLE is L_RIFLE, flat', { tag: '@nodata' }, () => {
  // exe: weapons/fire/bazooka.md, skill 7's arm 0x47a2f6 — Sound::Play(0x2B, 100, 100) at 0x47a32b; 43 is L_RIFLE
  expect(report(7)).toEqual([{ name: 'L_RIFLE', gain: 1, rate: 1 }])
})

test('the SNIPER RIFLE is the rifle’s report played deeper, at pitch 90', { tag: '@nodata' }, () => {
  // exe: weapons/fire/bazooka.md, skill 11's arm 0x47a4cc — Sound::Play(0x2B, 100, 0x5A) at 0x47a501
  expect(report(11)).toEqual([{ name: 'L_RIFLE', gain: 1, rate: 0.9 }])
})

test('the HEAVY M-GUN is its own L_HVYMG, at pitch 85, every round', { tag: '@nodata' }, () => {
  // exe: weapons/fire/burst.md, skill 10's arm 0x47A67D — Sound::Play(0x26, 100, 0x55) at 0x47A6B2; 38 is L_HVYMG
  expect(report(10)).toEqual([{ name: 'L_HVYMG', gain: 1, rate: 0.85 }])
})

test('a FLAME THROWER round makes no report; its burst plays L_FLAME', { tag: '@nodata' }, () => {
  // exe: weapons/fire/burst.md, skill 14's arm 0x47A951..0x47AA0F calls Sound::Play nowhere
  expect(report(14)).toEqual([])
  // exe: weapons/fire/burst.md, the burst routine's Sound::Play(0x25, 100, 100) at 0x479E3C; 37 is L_FLAME
  expect(heard({ kind: 'burstNoise', skill: 14 })).toEqual([{ name: 'L_FLAME', gain: 1, rate: 1 }])
})

test('the PILLBOX\'s FLAME THROWER round makes no report and its burst plays the same L_FLAME', { tag: '@nodata' }, () => {
  // exe: weapons/emplaced.md — 46's arm 0x47B6B7..0x47B76C calls Sound::Play
  // nowhere ("the flamethrower makes no sound in its arm at all")
  expect(report(46)).toEqual([])
  // exe: weapons/fire/burst.md, 0x479D0C — the burst's sound test is for 14 and
  // 46 (`cmp eax, 0x2e` at 0x479D11), then the same Sound::Play(0x25, 100, 100)
  // at 0x479E3C; 37 is L_FLAME
  expect(heard({ kind: 'burstNoise', skill: 46 })).toEqual([{ name: 'L_FLAME', gain: 1, rate: 1 }])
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
  // exe: weapons/fire/bazooka.md — the arm for 37 and 38, 0x47b3b1..0x47b455,
  // calls Sound::Play nowhere; the 35 L_ARTIL once read for it is the BIG_GUN's
  // arm, 0x47b499. Even a `fired` of 37 is heard as nothing.
  expect(report(37)).toEqual([])
})

test('R1 a thrown grenade makes no report of its own', { tag: '@nodata' }, () => {
  // exe: weapons/fire/throw-sounds.md — the fire arm 0x47B1CA..0x47B2C3 serves
  // 19..22, 24..27 and 33 and plays Sound::Play on no path
  for (const skill of [19, 20, 21, 22, 24, 25, 26, 27, 33]) expect(report(skill), `skill ${skill}`).toEqual([])
})

test('R1 the heave grunts P_EXERT at 40..55, pitch 90..121', { tag: '@nodata' }, () => {
  // exe: weapons/fire/throw-sounds.md, 0x473C0A — Sound::Play(0x3D, 0x28 + (rand & 0xF),
  // 0x5A + (rand & 0x1F)); 61 is P_EXERT
  const grunt = (draw: number): Heard[] => {
    const random = Math.random
    Math.random = () => draw
    try {
      return heard({ kind: 'exerted', pig: 0, at: { x: 0, y: 0, z: 0 } })
    } finally {
      Math.random = random
    }
  }
  expect(grunt(0)).toEqual([{ name: 'P_EXERT', gain: 0.55, rate: 0.9 }])
  expect(grunt(0.999999)).toEqual([{ name: 'P_EXERT', gain: 0.4, rate: 1.21 }])
})

test('R1 the medicine ball’s press sniffs: P_SNIFF, flat', { tag: '@nodata' }, () => {
  // exe: weapons/fire/throw-sounds.md, 0x4694F4 — Sound::Play(0x56, 100, 100); 86 is P_SNIFF
  expect(heard({ kind: 'sniffed', pig: 0, at: { x: 0, y: 0, z: 0 } })).toEqual([
    { name: 'P_SNIFF', gain: 1, rate: 1 }
  ])
})
