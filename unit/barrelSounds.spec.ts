// What a barrel sounds like as it goes off — the battle's audio wiring heard
// end to end, from the engine's `fired` event to what the bank is asked to play.
// Pure, no Electron.
//
// Every weapon's fire arm hangs off one jump table, 0x47cf8c, indexed by
// `skill - 6`, and every arm that makes a report plays it with
// `Sound::Play(index, volume, pitch)` — both of the last two percentages of
// nominal (anim/audio-events.md). Index to file is `Audio/sfxday.srl`'s own
// order: 35 L_ARTIL, 36 L_BAZOO, 37 L_FLAME, 38 L_HVYMG, 39 L_MGUN, 41 L_MORT,
// 42 L_PISTOL, 43 L_RIFLE, 44 L_ROC, 45 L_SHOTG.

import { test, expect } from '@playwright/test'

import { SILENT } from '../src/renderer/src/audio/bank'
import type { Bank } from '../src/renderer/src/audio/bank'
import { BARREL_SOUND } from '../src/renderer/src/audio/battle'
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

test('R1 the MACHINE GUN is L_MGUN, flat, every round', { tag: '@nodata' }, () => {
  // exe: weapons/fire/burst.md "One round, one call", skill 9's arm 0x47A588 —
  // Sound::Play(0x27, 100, 100) at 0x47A5BD, once a round; 39 is L_MGUN
  expect(report(9)).toEqual([{ name: 'L_MGUN', gain: 1, rate: 1 }])
  // UNCHANGED: the RIFLE BURST keeps the rifle's report — skill 8's arm
  // 0x47A3EA, Sound::Play(0x2B, 100, 100) at 0x47A41F; 43 is L_RIFLE
  expect(report(8)).toEqual([{ name: 'L_RIFLE', gain: 1, rate: 1 }])
})

test('the HEAVY M-GUN is its own L_HVYMG, at pitch 85, every round', { tag: '@nodata' }, () => {
  // exe: weapons/fire/burst.md, skill 10's arm 0x47A67D — Sound::Play(0x26, 100, 0x55) at 0x47A6B2; 38 is L_HVYMG
  expect(report(10)).toEqual([{ name: 'L_HVYMG', gain: 1, rate: 0.85 }])
})

test('the SHOTGUN and the SUPER SHOTGUN are L_SHOTG, flat, once a volley', { tag: '@nodata' }, () => {
  // exe: weapons/fire/shotgun.md, the one arm 0x47a776 for 12 and 13 (entries 6
  // and 7 of 0x47cf8c) — Sound::Play(0x2D, 100, 100) at 0x47a7ab, before the
  // ten-pellet loop; 45 is L_SHOTG
  for (const skill of [12, 13]) {
    expect(report(skill), `skill ${skill}`).toEqual([{ name: 'L_SHOTG', gain: 1, rate: 1 }])
  }
})

test('the ROCKET is L_ROC, flat', { tag: '@nodata' }, () => {
  // exe: weapons/missiles/fire-arms.md, skill 15's arm 0x47AA14 — Sound::Play(0x2C, 100, 100)
  // at 0x47AA49; 44 is L_ROC
  expect(report(15)).toEqual([{ name: 'L_ROC', gain: 1, rate: 1 }])
})

test('the PILLBOX\'s HEAVY M-GUN is L_MGUN, at pitch 85, every round', { tag: '@nodata' }, () => {
  // exe: weapons/emplaced.md, skill 45's arm 0x47B5EC (entry 39 of 0x47cf8c) —
  // Sound::Play(0x27, 100, 0x55) at 0x47B62F; 39 is L_MGUN
  expect(report(45)).toEqual([{ name: 'L_MGUN', gain: 1, rate: 0.85 }])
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

test('the PISTOL is L_PISTOL, flat', { tag: '@nodata' }, () => {
  // exe: anim/audio-events.md, weapons/fire/bazooka.md — skill 6's arm 0x47a23a,
  // Sound::Play(0x2A, 100, 100) at 0x47a26f; 42 is L_PISTOL
  expect(report(6)).toEqual([{ name: 'L_PISTOL', gain: 1, rate: 1 }])
})

test('the BAZOOKA is L_BAZOO, flat', { tag: '@nodata' }, () => {
  // exe: weapons/fire/bazooka.md, skill 29's arm 0x47ae6e — Sound::Play(0x24, 100, 100) at 0x47ae9d; 36 is L_BAZOO
  expect(report(29)).toEqual([{ name: 'L_BAZOO', gain: 1, rate: 1 }])
})

test('the MORTAR is L_MORT, flat', { tag: '@nodata' }, () => {
  // exe: weapons/cluster.md, skill 28's arm 0x47adb2 — Sound::Play(0x29, 100, 100) at 0x47ade5; 41 is L_MORT
  expect(report(28)).toEqual([{ name: 'L_MORT', gain: 1, rate: 1 }])
})

test('R1 the AIRBURST and the SUPER AIRBURST are L_MORT a touch low, at pitch 95', { tag: '@nodata' }, () => {
  // exe: weapons/cluster.md § 31 AIRBURST and 32 SUPER, the one fire arm 0x47AF2A
  // for 31 and 32 — Sound::Play(0x29 L_MORT, 100, 95); 41 is L_MORT
  for (const skill of [31, 32]) {
    expect(report(skill), `skill ${skill}`).toEqual([{ name: 'L_MORT', gain: 1, rate: 0.95 }])
  }
  // UNCHANGED: the MORTAR's own arm is still the same sample at 100
  // (exe: weapons/cluster.md, 0x47ade5 — Sound::Play(0x29, 100, 100))
  expect(report(28)).toEqual([{ name: 'L_MORT', gain: 1, rate: 1 }])
})

test('the GUIDED MISSILE is L_ROC a tenth high, at pitch 110', { tag: '@nodata' }, () => {
  // exe: weapons/missiles/fire-arms.md, skill 16's arm 0x47AB08 — Sound::Play(0x2C, 100, 0x6E)
  // at 0x47AB40; 44 is L_ROC
  expect(report(16)).toEqual([{ name: 'L_ROC', gain: 1, rate: 1.1 }])
})

test('the HOMING MISSILE is L_ROC a tenth low, at pitch 90', { tag: '@nodata' }, () => {
  // exe: weapons/missiles/fire-arms.md, skill 34's arm 0x47AFE6 — Sound::Play(0x2C, 100, 0x5A)
  // at 0x47B01B; 44 is L_ROC
  expect(report(34)).toEqual([{ name: 'L_ROC', gain: 1, rate: 0.9 }])
})

test('R1 the JETPACK takes off with L_ROC, flat', { tag: '@nodata' }, () => {
  // exe: weapons/jetpack.md § The fire arm, skill 50's arm 0x47C70A — Sound::Play(0x2C, 100, 100)
  // first; 44 is L_ROC
  expect(report(50)).toEqual([{ name: 'L_ROC', gain: 1, rate: 1 }])
})

test('every BIG_GUN shell but 40 is L_ARTIL, flat', { tag: '@nodata' }, () => {
  // exe: weapons/artillery.md § The fire arm, weapons/fire/bazooka.md — one arm,
  // 0x47B456, serves 39, 41, 42, 43 and 44 (the table at 0x47cf8c, `skill - 6`):
  // Sound::Play(0x23, 100, 100) at 0x47B499; 35 is L_ARTIL
  for (const skill of [39, 41, 42, 43, 44]) {
    expect(report(skill), `skill ${skill}`).toEqual([{ name: 'L_ARTIL', gain: 1, rate: 1 }])
  }
})

test('…and 40, fired from the arm’s twin, is the same L_ARTIL', { tag: '@nodata' }, () => {
  // exe: weapons/artillery.md § The fire arm — 40's arm 0x47B521 is 0x47B456's
  // copy, Sound::Play(0x23, 100, 100) at 0x47B564 (the 0x23 pushed at 0x47B562)
  expect(report(40)).toEqual([{ name: 'L_ARTIL', gain: 1, rate: 1 }])
})

/**
 * Every skill `BARREL_SOUND` names and a test above pins against its fire arm.
 * A list, not a reading: it is here so that an entry added to the table
 * without a case fails the check below instead of going unheard by the suite.
 */
const PINNED = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 28, 29, 30, 31, 32, 34, 39, 40, 41, 42, 43, 44, 45, 46, 50]

test('every entry of BARREL_SOUND has its case here', { tag: '@nodata' }, () => {
  const named = Object.keys(BARREL_SOUND).map(Number).sort((a, b) => a - b)
  expect(named).toEqual(PINNED)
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
