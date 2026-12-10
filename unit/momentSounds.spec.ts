// PHASE 002 (audio) — the sounds of the moments the battle already announced
// and nobody heard: a skill chosen out of the menu and drawn, a promotion point
// picked up, a corpse going off by how it died, and a thing on the map
// breaking. Heard end to end, from the engine's event to what the bank is asked
// to play. Pure, no Electron.
//
// The read is `anim/moment-sounds.md` (senyaak/pigs-disasm#17), with
// `damage/remains.md` for the corpse. Both of the exe's play entries take the
// index first and the volume second; 0x43A9D0 takes the pitch third, 0x43A780
// takes the PAN third and the pitch fourth (§ The two entries). Indices are
// `Audio/sfxday.srl`'s own order: 12 E_1, 31 I_SPLASH, 32 I_STAB, 37 L_FLAME,
// 63 P_FART2, 89/90 P_SQUEA1/2, 94 P_WHOOPE, 96 S_OPEN, 97 S_SELECT, 98 S_UNHOLS.

import { test, expect } from '@playwright/test'

import { SILENT } from '../src/renderer/src/audio/bank'
import type { Bank } from '../src/renderer/src/audio/bank'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { PAN_HARD, channelGains, directSoundPan } from '../src/renderer/src/audio/pan'
import { burst, SUICIDE_EFFECT_ID, LOB_EFFECT_ID } from '../src/lib/game/blast'
import { isBog } from '../src/lib/game/breakable'
import { DeathKind } from '../src/lib/game/corpses'
import type { BattleEvent } from '../src/lib/game/events'
import type { MapObject } from '../src/lib/formats/pog'
import { targetsOf } from '../src/lib/game/targets'

interface Heard {
  name: string
  gain: number
  rate: number
  pan?: number
}

/** The sounds one event asks the bank for, the pan only where there is one. */
const heard = (event: BattleEvent): Heard[] => {
  const played: Heard[] = []
  const bank: Bank = {
    ...SILENT,
    play: (name, options) =>
      void played.push({
        name,
        gain: options?.gain ?? 1,
        rate: options?.rate ?? 1,
        ...(options?.pan === undefined ? {} : { pan: options.pan })
      })
  }
  createBattleAudio(() => bank).listen(event)
  return played
}

const AT = { x: 0, y: 0, z: 0 }
const remains = (death: DeathKind): BattleEvent => ({ kind: 'remains', pig: 1, at: AT, heading: 0, boots: false, death })

// ——— R1 choosing ———

test('R1 a skill chosen clicks twice on the right: S_OPEN, then S_SELECT, both 90/100', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md § A skill chosen, 0x493355 — 0x43A780(96 S_OPEN, volume 90, pan 100, pitch 100)
  // exe: 0x49336E — 0x43A780(97 S_SELECT, volume 90, pan 100, pitch 100), right after it
  expect(heard({ kind: 'chose', skill: 7 })).toEqual([
    { name: 'S_OPEN', gain: 0.9, rate: 1, pan: 100 },
    { name: 'S_SELECT', gain: 0.9, rate: 1, pan: 100 }
  ])
})

test('R1 pan 100 is hard right: the left speaker silent, the right whole', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md § The two entries, the pan setter 0x43CA60 —
  // held to −100..100, times 40, past ±3500 snapped to ±10000 (0x43CAB3..0x43CAD6)
  expect(directSoundPan(100)).toBe(PAN_HARD)
  expect(directSoundPan(-100)).toBe(-PAN_HARD)
  expect(directSoundPan(250)).toBe(PAN_HARD)
  expect(directSoundPan(50)).toBe(2000)
  expect(directSoundPan(-87)).toBe(-3480)
  expect(directSoundPan(-88)).toBe(-PAN_HARD)
  expect(directSoundPan(0)).toBe(0)
  // DirectSound's SetPan: hundredths of a decibel off the other side — 10000
  // is the left at −100 dB.
  const right = channelGains(100)
  expect(right.right).toBe(1)
  expect(right.left).toBeCloseTo(1e-5, 10)
  expect(channelGains(0)).toEqual({ left: 1, right: 1 })
  // −20 dB on the right for −2000.
  expect(channelGains(-50).right).toBeCloseTo(0.1, 10)
})

test('R1 the draw is S_UNHOLS at volume 60, pitch 130', { tag: '@nodata' }, () => {
  // exe: anim/audio-events.md, id 45 — drawing plays Sound::Play(98 S_UNHOLS, 60, 130) (0x474662)
  expect(heard({ kind: 'drew', pig: 1, skill: 7 })).toEqual([{ name: 'S_UNHOLS', gain: 0.6, rate: 1.3 }])
})

// ——— R2 a promotion point ———

test('R2 a promotion point whoops like a crate: P_WHOOPE at 50/100', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md § A promotion point — case 3 calls 0x475960 (0x4659DB),
  // which plays Sound::Play(94 P_WHOOPE, 50, 100) (0x4759F4) and nothing else
  expect(heard({ kind: 'promotionPoint', pig: 1, id: 5, total: 1 })).toEqual([
    { name: 'P_WHOOPE', gain: 0.5, rate: 1 }
  ])
  // …the same as the crate's, through the same wrapper (0x4656E5).
  expect(heard({ kind: 'collected', pig: 1, skill: 7, amount: 1, given: 1 })).toEqual([
    { name: 'P_WHOOPE', gain: 0.5, rate: 1 }
  ])
})

// ——— R3 the remains ———

test('R3 a death on land is E_1 at 80/100, and no E_1000P', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md § The boots, kind 0 — Sound::Play(12 E_1, 80, 100) (0x4688B2..0x4688C9)
  expect(heard(remains(DeathKind.Land))).toEqual([{ name: 'E_1', gain: 0.8, rate: 1 }])
})

test('R3 a death in water is E_1 at 100/100, then I_SPLASH at 100/100', { tag: '@nodata' }, () => {
  // exe: kind 1 — Sound::Play(12 E_1, 100, 100) at 0x46894B, then (31 I_SPLASH, 100, 100) at 0x468AA3
  expect(heard(remains(DeathKind.Water))).toEqual([
    { name: 'E_1', gain: 1, rate: 1 },
    { name: 'I_SPLASH', gain: 1, rate: 1 }
  ])
})

test('R3 a death in type-11 water is L_FLAME at 100/110, then a squeal at 90/120, and no bang', { tag: '@nodata' }, () => {
  const played = heard(remains(DeathKind.Swamp))
  expect(played).toHaveLength(2)
  // exe: kind 2 — Sound::Play(37 L_FLAME, 100, 110) at 0x468A01
  expect(played[0]).toEqual({ name: 'L_FLAME', gain: 1, rate: 1.1 })
  // exe: 0x468AA3 — 89 + (rand & 1), P_SQUEA1 or P_SQUEA2, at 90, 120
  expect(['P_SQUEA1', 'P_SQUEA2']).toContain(played[1].name)
  expect(played[1].gain).toBeCloseTo(0.9, 6)
  expect(played[1].rate).toBeCloseTo(1.2, 6)
})

test('R3 a gibbed pig is I_STAB at 80/130, then P_FART2 at 100/120', { tag: '@nodata' }, () => {
  // exe: kind 3 — Sound::Play(32 I_STAB, 80, 130) at 0x468A86, then (63 P_FART2, 100, 120) at 0x468AA3
  expect(heard(remains(DeathKind.Gibbed))).toEqual([
    { name: 'I_STAB', gain: 0.8, rate: 1.3 },
    { name: 'P_FART2', gain: 1, rate: 1.2 }
  ])
})

test('R3 UNCHANGED: a SUICIDE still sounds E_1000P, and a grenade E_1', { tag: '@nodata' }, () => {
  // The corpse's blast is quiet now (lib/game/corpses.ts), so 0x56 heard
  // aloud is the suicide's own: its arm plays E_1000P (weapons/suicide.md).
  expect(heard({ kind: 'blasted', at: AT, effect: SUICIDE_EFFECT_ID, radius: 1, force: 0 }).map((one) => one.name)).toEqual([
    'E_1000P'
  ])
  // exe: the grenade's destructor, Sound::Play(12 E_1, 100, 100) at 0x4353a0
  expect(heard({ kind: 'blasted', at: AT, effect: LOB_EFFECT_ID, radius: 1, force: 0 })).toEqual([
    { name: 'E_1', gain: 1, rate: 1 }
  ])
  // …and a quiet blast says nothing, whatever its id.
  expect(heard({ kind: 'blasted', at: AT, effect: SUICIDE_EFFECT_ID, radius: 1, force: 0, quiet: true })).toEqual([])
})

// ——— R4 a break ———

test('R4 a dummy, or any breakable, breaks in silence', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md § A thing breaking — the break handler 0x48D750's
  // other arms (0x48D8D3..0x48D968) and its head (0x48D750..0x48D83C) play nothing
  expect(heard({ kind: 'broke', target: 3, at: AT, bog: false })).toEqual([])
})

test('R4 the BOG breaks with E_1 at 100/100, then P_SQUEA1 at 100/100', { tag: '@nodata' }, () => {
  // exe: the 0x1F arm — Sound::Play(12 E_1, 100, 100) at 0x48D8AC, then (89 P_SQUEA1, 100, 100) at 0x48D8C9
  expect(heard({ kind: 'broke', target: 3, at: AT, bog: true })).toEqual([
    { name: 'E_1', gain: 1, rate: 1 },
    { name: 'P_SQUEA1', gain: 1, rate: 1 }
  ])
})

const record = (name: string, id: number): MapObject =>
  ({ name, id, type: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fields: Array(16).fill(0xff) }) as unknown as MapObject

test('R4 the BOG is the one breakable whose break is the outhouse’s', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md § A thing breaking — the switch on [+0x84] at 0x48D842;
  // 0x1F is name-table index 0x3B, BOG (objects/name-table.md)
  expect(isBog('BOG')).toBe(true)
  expect(isBog('bog')).toBe(true)
  expect(isBog('DUMMY')).toBe(false)
  const [bog, dummy] = targetsOf([record('BOG', 1), record('DUMMY', 2)])
  expect(bog.bog).toBe(true)
  expect(dummy.bog).toBe(false)
})

test('R4 a blast that breaks the BOG says so on its `broke`', { tag: '@nodata' }, () => {
  const events: BattleEvent[] = []
  const targets = targetsOf([record('BOG', 1), record('DUMMY', 2)])
  for (const one of targets) one.health = 1
  burst(AT, { damage: 0x2000, reach: 1000 }, { pigs: () => [], targets, present: () => true, training: false }, (event) =>
    events.push(event)
  )
  const broke = events.flatMap((one) => (one.kind === 'broke' ? [{ target: one.target, bog: one.bog }] : []))
  expect(broke).toEqual([
    { target: 2, bog: false },
    { target: 1, bog: true }
  ])
})
