// PHASE 002 (audio) — three moments the exe plays nothing at, and the remake
// once did: a crate's canopy opening, a blade that catches nothing, SKIP TURN
// used. Heard end to end, from what raises the events to what the bank is asked
// to play. Pure, no Electron.
//
// The read is `anim/moment-sounds.md` § Three moments that play nothing.

import { test, expect } from '@playwright/test'

import { createAirDrops } from '../src/lib/game/airDrop'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { SKILL } from '../src/lib/game/skills'
import { createStrikes } from '../src/lib/game/strikes'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { earsThat, noted } from './listening'
import type { Noted } from './listening'

/** Ears on a battle: what it has asked the bank for so far. */
const hearing = (): { emit: (event: BattleEvent) => void; heard: Noted[] } => {
  const heard: Noted[] = []
  const { listen } = createBattleAudio(earsThat((ask) => void heard.push(noted(ask))))
  return { emit: listen, heard }
}

test('a crate comes down to the plane alone, and nothing more until its thud on the ground', { tag: '@nodata' }, () => {
  const { emit, heard } = hearing()
  let hanging: Noted[] = []
  let down = false
  const drops = createAirDrops({ groundOf: () => 0, at: () => ({ x: 0, y: 0, z: 0 }) }, (event) => {
    if (event.kind === 'crateThud') hanging = [...heard]
    emit(event)
    if (event.kind === 'crateLanded') down = true
  })
  drops.send(7, 0, 3072)
  for (let frame = 0; frame < 25 * 60 && !down; frame++) drops.update(FRAME_SECONDS)
  expect(down, 'the crate came down').toBe(true)
  // exe: 0x46606B — BG_PLANE at 70, the one play 0x466010 reaches. P_CHUTE's
  // one site is the pig's, 0x471777, and the canopy's kind 0x1D has no arm in
  // the breakable's update (0x48DC54..0x48DF54).
  const plane = { name: 'BG_PLANE', gain: 0.7, rate: 1 }
  expect(hanging).toEqual([plane])
  // exe: 0x4663F2 — `I_PICKUP` at 30, pitch 100.
  expect(heard).toEqual([plane, { name: 'I_PICKUP', gain: 0.3, rate: 1 }])
})

test('a swing that catches nothing makes its one whoosh', { tag: '@nodata' }, () => {
  const { emit, heard } = hearing()
  const swinger = {
    id: 1,
    name: 'GRUNT',
    holding: SKILL.BAYONET,
    carrying: [{ skill: SKILL.BAYONET, amount: 99 }],
    position: { x: 0, y: 0, z: 0 },
    body: NO_BODY,
    heading: 0,
    gone: false
  } as unknown as Pig
  const strikes = createStrikes(
    {
      pigs: () => [swinger],
      targets: [],
      present: () => true,
      training: false,
      pose: { boneToWorld: () => ({ x: 0, y: 0, z: 200 }) },
      clips: Array.from({ length: 128 }, () => ({ frameCount: 36 }))
    },
    emit
  )
  expect(strikes.begin(swinger)).toBe(true)
  for (let step = 0; step < 600 && strikes.running(); step++) strikes.update(1 / 60, swinger)
  expect(strikes.lastStrike(), 'it struck').not.toBeNull()
  // exe: 0x474C89 — I_SWMISS at 100/100 off clip event 61, whether or not
  // anything is there; its other site is the boot's, 0x474CB2, and the strike
  // 0x475A00 plays only on a hit.
  expect(heard).toEqual([{ name: 'I_SWMISS', gain: 1, rate: 1 }])
})

test('SKIP TURN used plays nothing of its own', { tag: '@nodata' }, () => {
  const { emit, heard } = hearing()
  // exe: 0x49424C → `Pig::Fire`, whose switch ends at 62 (0x4693FD), and
  // `Pig::Attack`'s own arm for 65, 0x469629..0x46964D: no play on the way. What
  // is heard is the card put away, which is `holstered`'s.
  emit({ kind: 'skillUsed' })
  expect(heard).toEqual([])
})
