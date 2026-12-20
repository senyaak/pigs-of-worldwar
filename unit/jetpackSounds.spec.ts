// PHASE 002 (audio) — what 50 JETPACK is HEARD as: the rocket's launch at the
// take-off, the thousand-pounder's boom when the pack bursts, and the canopy's
// flap when the rider lets go. Heard end to end: the engine's jetpack
// (lib/game/jetpack.ts) raises its events, and the battle's listener
// (audio/battleAudio.ts) asks the bank for what they play. Pure, no Electron.
//
// The read is `weapons/jetpack.md` (the disasm repo): the fire arm 0x47C70A,
// the destructor 0x434E48 and the hand-cut, kind 47's arm of 0x435B90.
// `Sound::Play` (0x43A9D0) takes the index, the volume, then the pitch; the
// bank's gain is the volume over 100 and its rate the pitch over 100. Index to
// file is `Audio/sfxday.srl`'s order: 13 E_1000P, 44 L_ROC, 53 P_CHUTE.

import { test, expect } from '@playwright/test'

import { SILENT } from '../src/renderer/src/audio/bank'
import type { Bank } from '../src/renderer/src/audio/bank'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { ARMING_FRAMES, createJetpack } from '../src/lib/game/jetpack'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { BattleEvent } from '../src/lib/game/events'
import { canopyOver } from './canopyFixture'
import { terrain } from './fixture'

interface Heard {
  name: string
  gain: number
  rate: number
}

/** 45° in the aim's own units, the jetpack's floor (lib/game/aim.ts). */
const AIM_45 = 512
/** Class 4, the COMMANDO, carries the jetpack (lib/game/kits.ts). */
const COMMANDO = 4

/** A commando with a jetpack over flat ground, the events it raises kept. */
function rig(): { pig: Pig; jetpack: ReturnType<typeof createJetpack>; events: BattleEvent[]; frame: () => void } {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['pilot'] }],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass: COMMANDO }]
  })
  const pigs = game.players.flatMap((player) => player.pigs)
  const events: BattleEvent[] = []
  const jetpack = createJetpack(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      mines: { tread: () => false },
      knock: () => {},
      obstacles: NO_OBSTACLES,
      crates: { touching: () => null, touched: () => {} },
      canopy: canopyOver(terrain(() => 0))
    },
    (event) => events.push(event)
  )
  return { pig: pigs[0], jetpack, events, frame: () => jetpack.update(FRAME_SECONDS) }
}

/** What the battle's listener asks the bank to play for these events. */
function hear(batch: BattleEvent[]): Heard[] {
  const played: Heard[] = []
  const bank: Bank = {
    ...SILENT,
    play: (name, options) => void played.push({ name, gain: options?.gain ?? 1, rate: options?.rate ?? 1 })
  }
  const audio = createBattleAudio(() => bank)
  for (const event of batch) audio.listen(event)
  return played
}

/** Step until the jetpack has let go of everything. */
function rideOut(jetpack: ReturnType<typeof createJetpack>, frame: () => void): void {
  let frames = 0
  while (jetpack.live() && frames < 4000) {
    frame()
    frames++
  }
  expect(jetpack.live(), 'the jetpack came down').toBe(false)
}

const blasts = (events: BattleEvent[]): BattleEvent[] => events.filter((event) => event.kind === 'blasted')

test('R1 the take-off plays L_ROC at 100/100', { tag: '@nodata' }, () => {
  const { pig, jetpack, events } = rig()
  expect(jetpack.begin(pig, AIM_45)).toBe(true)
  // exe: weapons/jetpack.md § The fire arm, 0x47C70A — Sound::Play(0x2C, 100, 100);
  // 44 is L_ROC. Nothing else the take-off raises is heard.
  expect(hear(events)).toEqual([{ name: 'L_ROC', gain: 1, rate: 1 }])
})

test('R2 the ridden pack bursts with E_1000P at 100/100, not the ordinary E_1', { tag: '@nodata' }, () => {
  const { pig, jetpack, events, frame } = rig()
  jetpack.begin(pig, AIM_45)
  rideOut(jetpack, frame)
  const burst = blasts(events)
  expect(burst).toHaveLength(1)
  // exe: weapons/jetpack.md § Coming down, 0x434E66 — the destructor's
  // Sound::Play(13, 100, 100); 13 is E_1000P. Its blast, effect 0x52, plays
  // nothing of its own (0x434F91).
  expect(hear(burst)).toEqual([{ name: 'E_1000P', gain: 1, rate: 1 }])
})

test('R2 a pack let go bursts on its own with the same E_1000P', { tag: '@nodata' }, () => {
  const { pig, jetpack, events, frame } = rig()
  jetpack.begin(pig, AIM_45)
  for (let k = 0; k <= ARMING_FRAMES; k++) frame()
  expect(jetpack.bail()).toBe(true)
  rideOut(jetpack, frame)
  const burst = blasts(events)
  expect(burst).toHaveLength(1)
  // exe: weapons/jetpack.md § Letting go — the let-go pack bursts through the
  // same destructor 0x434E48, whose 0x434E66 plays 13 E_1000P at 100/100
  // before it asks for an owner (0x434EF7).
  expect(hear(burst)).toEqual([{ name: 'E_1000P', gain: 1, rate: 1 }])
})

test('R3 letting go opens the canopy with P_CHUTE at 80/100', { tag: '@nodata' }, () => {
  const { pig, jetpack, events, frame } = rig()
  jetpack.begin(pig, AIM_45)
  for (let k = 0; k <= ARMING_FRAMES; k++) frame()
  const from = events.length
  expect(jetpack.bail()).toBe(true)
  // exe: weapons/jetpack.md § Letting go, 0x435DB8 — Pig::StartParachuting(owner, 1);
  // anim/moment-sounds.md § The parachute — with 1 it plays 53 P_CHUTE at
  // volume 80, pitch 100 (0x471755, 0x471777). The arm's listing in the note
  // (0x435BFE..0x435E1B) has no other Sound::Play.
  expect(hear(events.slice(from))).toEqual([{ name: 'P_CHUTE', gain: 0.8, rate: 1 }])
})
