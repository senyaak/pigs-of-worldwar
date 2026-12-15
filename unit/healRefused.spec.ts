// A HEAL THAT FINDS NOTHING TO HEAL, end to end: the engine's healing hands on
// a bus, the battle's audio and the briefing bar listening to it. Pure, no
// Electron.
//
// Both failure exits of the skill-52 arm reach the piece it shares with PICK
// POCKET past the pickpocket's bar call: it plays sound 0x4F, P_OWW, at the
// healer, at volume 100 and pitch 100, prints no line, and spends no round
// (`weapons/healing-hands.md` § The arm 0x47B894).

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { createHealing } from '../src/lib/game/healing'
import { maxHealthFor } from '../src/lib/game/health'
import { amountOf } from '../src/lib/game/inventory'
import { SKILL } from '../src/lib/game/skills'
import type { Pig } from '../src/lib/game/game'
import { SILENT } from '../src/renderer/src/audio/bank'
import type { Bank } from '../src/renderer/src/audio/bank'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { listenBar } from '../src/renderer/src/ui/battle/bar'
import type { UiCore } from '../src/renderer/src/ui/battle/core'

interface Heard {
  name: string
  gain: number
  rate: number
}

/** An ORDERLY at the origin facing +z and a grunt where the spec puts it,
 * with the hands, the audio and the bar on one bus. */
const scene = (grunt: { x: number; z: number; health: number }) => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['medic'] },
      { name: 'B', pigNames: ['grunt'] }
    ],
    spawns: [
      { x: 0, z: 0, pigClass: 11, heading: 0 },
      { x: grunt.x, z: grunt.z, pigClass: 0, heading: 0 }
    ]
  })
  const pigs: Pig[] = game.players.flatMap((player) => player.pigs)
  const [medic, other] = [pigs[0], pigs[1]]
  other.health = grunt.health

  const bus = createBus()
  const heard: Heard[] = []
  const bank: Bank = {
    ...SILENT,
    play: (name, options) => void heard.push({ name, gain: options?.gain ?? 1, rate: options?.rate ?? 1 })
  }
  bus.on(createBattleAudio(() => bank).listen)
  const said: string[] = []
  const core = {
    hud: { say: (text: string) => void said.push(text) },
    state: { battleText: [], game: null, step: 0, mineLineArmed: false }
  } as unknown as UiCore
  listenBar(core, bus)

  const clips = Array.from({ length: 83 }, () => ({ frameCount: 74 }))
  const heals = createHealing({ pigs: () => pigs, clips, afflicted: () => false }, bus.emit)
  /** Press 52 and run the fuse and the whole clip out, the arm at its event
   * 65 included (`weapons/healing-hands.md` § From FIRE to the heal). */
  const layHands = (): void => {
    expect(heals.begin(medic)).toBe(true)
    for (let step = 0; step < 120; step++) heals.update(FRAME_SECONDS, medic)
  }
  return { medic, other, heals, heard, said, layHands }
}

/** What the press of 51..53 always plays first, whatever the arm then finds.
 * exe: weapons/fire/hero-five.md, 0x469547 — sound 0x4E at 100/100, P_MUTTER. */
const MUTTER: Heard = { name: 'P_MUTTER', gain: 1, rate: 1 }

/** exe: weapons/healing-hands.md, 0x47C6EC..0x47C6F2 — sound 0x4F, P_OWW, at
 * volume 100 and pitch 100. */
const OWW: Heard = { name: 'P_OWW', gain: 1, rate: 1 }

test('R1 R2 laid on NOBODY: P_OWW at the healer, no line, no round spent', { tag: '@nodata' }, () => {
  // Behind the healer, so the 45° cone cannot take it.
  const { medic, heard, said, layHands } = scene({ x: 0, z: -300, health: 1 })
  layHands()
  // exe: weapons/healing-hands.md, 0x47BD3C → 0x47C6D2 — nobody chosen: the
  // pig says "oww" and nothing more.
  expect(heard).toEqual([MUTTER, OWW])
  // …and no line on the bar: the shared piece pushes no string (0x47C6D2..0x47C6F7).
  expect(said).toEqual([])
  // exe: 0x47B894..0x47BF43 — the round is debited only on the heal path
  // (0x47BD70), which this exit never reaches.
  expect(amountOf(medic.carrying, SKILL.HEALING_HANDS)).toBe(3)
})

test('R1 R2 laid on a pig at full health with no status: P_OWW, no line, no round spent', { tag: '@nodata' }, () => {
  const { medic, heard, said, layHands } = scene({ x: 0, z: 200, health: maxHealthFor(0) })
  layHands()
  // exe: weapons/healing-hands.md, 0x47BD53..0x47BD6B → 0x47C6DC — nothing
  // lacking and no status byte: the same P_OWW and nothing else.
  expect(heard).toEqual([MUTTER, OWW])
  expect(said).toEqual([])
  // exe: 0x47B894..0x47BF43 — no debit off the heal path.
  expect(amountOf(medic.carrying, SKILL.HEALING_HANDS)).toBe(3)
})

test('R1 R2 a cone emptied before the hands land: P_OWW, no line, no round spent', { tag: '@nodata' }, () => {
  const { medic, other, heals, heard, said } = scene({ x: 0, z: 200, health: 25 })
  expect(heals.begin(medic)).toBe(true)
  // The grunt walks behind the healer while the fuse burns; the arm searches
  // at clip 78's event 65, from where the pigs stand then (0x47B8C4).
  other.position.z = -200
  for (let step = 0; step < 120; step++) heals.update(FRAME_SECONDS, medic)
  // exe: weapons/healing-hands.md, 0x47BD3C → 0x47C6D2 — nobody chosen.
  expect(heard.filter((one) => one.name !== MUTTER.name)).toEqual([OWW])
  expect(said).toEqual([])
  expect(amountOf(medic.carrying, SKILL.HEALING_HANDS)).toBe(3)
  expect(other.health).toBe(25)
})

test('UNCHANGED a heal that lands plays P_HEAL and no P_OWW, and spends a round', { tag: '@nodata' }, () => {
  const { medic, other, heard, said, layHands } = scene({ x: 0, z: 200, health: 25 })
  layHands()
  // exe: weapons/healing-hands.md, 0x47BE0F..0x47BE11 — sound 0x43, P_HEAL, at
  // the healer; the round off at 0x47BDA3..0x47BDB1.
  expect(heard).toContainEqual({ name: 'P_HEAL', gain: 1, rate: 1 })
  expect(heard.some((one) => one.name === OWW.name)).toBe(false)
  expect(amountOf(medic.carrying, SKILL.HEALING_HANDS)).toBe(2)
  expect(other.health).toBeGreaterThan(25)
  expect(said).toEqual([])
})
