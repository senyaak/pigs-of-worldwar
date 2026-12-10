// PHASE 002 (domain) — the healing hands. Pure, no Electron.
//
// The numbers are the exe's, read 2026-08-26: the nearest pig within 1024
// units and ±45° of the healer's facing gets `min(missing, 20)` points back,
// the charge goes only on a heal that LANDED, and the turn is not spent
// (lib/game/healing.ts, lib/game/spend.ts).

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { Game } from '../src/lib/game/game'
import {
  HEAL_POINTS,
  HEAL_RANGE,
  createHealing,
  healTarget,
  healableAmount
} from '../src/lib/game/healing'
import { maxHealthFor } from '../src/lib/game/health'
import { amountOf } from '../src/lib/game/inventory'
import { SKILL } from '../src/lib/game/skills'
import { endsTurn } from '../src/lib/game/spend'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'

/** An ORDERLY at the origin facing +z, and whoever else the spec stands up.
 * Both sides in one game, because the hands carry no team filter. */
const field = (spawns: { x: number; z: number; pigClass?: number }[]): Pig[] => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['medic'] },
      { name: 'B', pigNames: spawns.slice(1).map((_, i) => `other${i}`) }
    ],
    spawns: spawns.map((one) => ({ ...one, heading: 0 }))
  })
  return game.players.flatMap((player) => player.pigs)
}

test('the nearest pig in the cone is taken, friend or foe', { tag: '@nodata' }, () => {
  // Two bodies ahead, one nearer; the nearer one wins although both qualify.
  const pigs = field([
    { x: 0, z: 0, pigClass: 11 },
    { x: 0, z: 400 },
    { x: 0, z: 200 }
  ])
  const { chosen } = healTarget(pigs[0], pigs)
  expect(chosen).toBe(pigs[2])
})

test('a body out of the arc loses to a farther one in it', { tag: '@nodata' }, () => {
  // One pig at the healer's back and nearer, one ahead: the cone decides, not
  // the distance — |diff| < 45° of the facing (0x47bcfe).
  const pigs = field([
    { x: 0, z: 0, pigClass: 11 },
    { x: 0, z: -100 },
    { x: 0, z: 600 }
  ])
  const { chosen, candidates } = healTarget(pigs[0], pigs)
  expect(chosen).toBe(pigs[2])
  expect(candidates.find((one) => one.name === pigs[1].name)?.inArc).toBe(false)
})

test('past 1024 units nobody is reached, and a corpse never is', { tag: '@nodata' }, () => {
  const pigs = field([
    { x: 0, z: 0, pigClass: 11 },
    { x: 0, z: HEAL_RANGE + 1 },
    { x: 0, z: 300 }
  ])
  // The near one is dead: the far one is out of range, so nobody is taken.
  pigs[2].health = 0
  const { chosen, candidates } = healTarget(pigs[0], pigs)
  expect(chosen).toBeNull()
  expect(candidates.find((one) => one.name === pigs[1].name)?.inRange).toBe(false)
})

test('the hands put back the missing health, twenty at most', { tag: '@nodata' }, () => {
  const pigs = field([
    { x: 0, z: 0, pigClass: 11 },
    { x: 0, z: 200, pigClass: 0 }
  ])
  const grunt = pigs[1]
  grunt.health = 10
  expect(healableAmount(grunt)).toBe(HEAL_POINTS)
  // Five short of the grunt's fifty: the clamp is the MISSING health, not the
  // twenty — the one capped heal in the game (0x47bf1f).
  grunt.health = 45
  expect(healableAmount(grunt)).toBe(5)
  grunt.health = maxHealthFor(0)
  expect(healableAmount(grunt)).toBe(0)
})

test('a heal that lands spends the charge; a refused press spends nothing', { tag: '@nodata' }, () => {
  const pigs = field([
    { x: 0, z: 0, pigClass: 11 },
    { x: 0, z: 200, pigClass: 0 }
  ])
  const [medic, grunt] = [pigs[0], pigs[1]]
  const events: BattleEvent[] = []
  const clips = Array.from({ length: 83 }, () => ({ frameCount: 25 }))
  const heals = createHealing({ pigs: () => pigs, clips, afflicted: () => false }, (event) => events.push(event))

  // A body at its ceiling refuses the press: no points, no charge, the pig
  // complains (P_OWW rides `healFailed`) and the report says why (exe: the
  // failure exit past 0x47bd42 debits nothing).
  expect(heals.begin(medic)).toBe(false)
  expect(amountOf(medic.carrying, SKILL.HEALING_HANDS)).toBe(3)
  expect(heals.lastAttempt()?.amount).toBe(0)
  // …and WHY it refused travels with it, because the bar prints a different
  // line for each (ui/battle.ts). A body at its ceiling is `full`.
  expect(events).toContainEqual(
    expect.objectContaining({ kind: 'healFailed', pig: medic.id, reason: 'full' })
  )

  grunt.health = 25
  expect(heals.begin(medic)).toBe(true)
  expect(amountOf(medic.carrying, SKILL.HEALING_HANDS)).toBe(2)
  // The press is the sound (`healBegan` → P_HEAL) and clip 78; the heal
  // itself lands at the clip's event 65 (HEAL_PHASE, the R1 spec below),
  // not on the press.
  expect(events).toContainEqual(expect.objectContaining({ kind: 'healBegan', pig: medic.id }))
  expect(events).toContainEqual(expect.objectContaining({ kind: 'clip', pig: medic.id, index: 78 }))
  expect(grunt.health).toBe(25)
  expect(events.some((one) => one.kind === 'healed')).toBe(false)
  // …and the pig is held while the clip plays: a second press inside it is
  // refused without touching anything.
  expect(heals.running()).toBe(true)
  expect(heals.begin(medic)).toBe(false)
  expect(amountOf(medic.carrying, SKILL.HEALING_HANDS)).toBe(2)
  // Past phase 1815 of the one-second clip the hands are laid on: the points
  // land and the number floats off the healed body.
  heals.update(0.6, medic)
  expect(grunt.health).toBe(45)
  expect(events).toContainEqual(expect.objectContaining({ kind: 'healed', amount: 20, pig: grunt.id }))
})

test('R1 the points go on at clip 78\'s event 65, phase 1815 — frame 33 of its 74', { tag: '@nodata' }, () => {
  // Regression for #534: the heal landed at half the clip (frame 37).
  // exe: `weapons/fire/press-camera.md` § How long it lasts — the skill's arm
  // runs off clip 78's key-frame event 65 at phase 1815 of 4096 (the event
  // switch's case, 0x474DA8), on frame 33 of the clip's 74.
  const pigs = field([
    { x: 0, z: 0, pigClass: 11 },
    { x: 0, z: 200, pigClass: 0 }
  ])
  const [medic, grunt] = [pigs[0], pigs[1]]
  grunt.health = 25
  const events: BattleEvent[] = []
  // Clip 78 runs 74 frames (`weapons/fire/press-camera.md`, the table).
  const clips = Array.from({ length: 83 }, () => ({ frameCount: 74 }))
  const heals = createHealing({ pigs: () => pigs, clips, afflicted: () => false }, (event) => events.push(event))
  expect(heals.begin(medic)).toBe(true)

  // 1815/4096 of 74 frames is 32.8: on frame 32 the hands are not yet on…
  for (let frame = 1; frame <= 32; frame++) heals.update(FRAME_SECONDS, medic)
  expect(grunt.health).toBe(25)
  expect(events.some((one) => one.kind === 'healed')).toBe(false)
  // …and on frame 33 the points land, the clip still playing to its 74th.
  heals.update(FRAME_SECONDS, medic)
  expect(grunt.health).toBe(45)
  expect(events).toContainEqual(expect.objectContaining({ kind: 'healed', amount: 20, pig: grunt.id }))
  expect(heals.running()).toBe(true)
})

test('the last charge puts the hands away, and none of it spends the turn', { tag: '@nodata' }, () => {
  const pigs = field([
    { x: 0, z: 0, pigClass: 11 },
    { x: 0, z: 200, pigClass: 0 }
  ])
  const [medic, grunt] = [pigs[0], pigs[1]]
  medic.holding = SKILL.HEALING_HANDS
  const clips = Array.from({ length: 83 }, () => ({ frameCount: 25 }))
  const heals = createHealing({ pigs: () => pigs, clips, afflicted: () => false }, () => {})
  for (let use = 0; use < 3; use++) {
    grunt.health = 10
    expect(heals.begin(medic)).toBe(true)
    heals.update(2, medic)
  }
  // The rounds ran out as the clip finished: the holster is the last
  // bayonet's (lib/game/strikes.ts).
  expect(amountOf(medic.carrying, SKILL.HEALING_HANDS)).toBe(0)
  expect(medic.holding).toBeNull()
  // HEALING HANDS is on the keeps-the-turn list (lib/game/spend.ts).
  expect(endsTurn(SKILL.HEALING_HANDS)).toBe(false)
})

test('a poisoned pig at full health is healed for nothing; a clean one is still refused', { tag: '@nodata' }, () => {
  // Regression for #317. The arm passes a body with no deficit through to the
  // heal path when ANY status bit is on it — the deficit test 0x47BD53, then
  // the status test 0x47BD57 into 0x47BD70 — and refuses only a clean one
  // (`weapons/medic.md`, the readers of `[pig+0x3A4]`; `weapons/gas.md`).
  const pigs = field([
    { x: 0, z: 0, pigClass: 11 },
    { x: 0, z: 200, pigClass: 0 }
  ])
  const [medic, grunt] = [pigs[0], pigs[1]]
  grunt.health = maxHealthFor(0)
  const poisoned = new Set<number>()
  const events: BattleEvent[] = []
  const clips = Array.from({ length: 83 }, () => ({ frameCount: 25 }))
  const heals = createHealing(
    { pigs: () => pigs, clips, afflicted: (pig) => poisoned.has(pig.id) },
    (event) => events.push(event)
  )

  // Clean, at its ceiling: refused as before, the charge kept.
  // exe: 0x47BD57 — no status bit, so the failure exit, which debits nothing.
  expect(heals.begin(medic)).toBe(false)
  expect(amountOf(medic.carrying, SKILL.HEALING_HANDS)).toBe(3)
  expect(events).toContainEqual(expect.objectContaining({ kind: 'healFailed', reason: 'full' }))

  // Poisoned, at its ceiling: the hands go on and the charge is spent.
  // exe: 0x47BD57 — a status bit sends it to the heal path 0x47BD70, whose
  // debit is the charge's (`skills/notes.md`, 0x47BDC7).
  poisoned.add(grunt.id)
  events.length = 0
  expect(heals.begin(medic)).toBe(true)
  expect(amountOf(medic.carrying, SKILL.HEALING_HANDS)).toBe(2)
  expect(events.some((one) => one.kind === 'healFailed')).toBe(false)
  heals.update(0.6, medic)
  // …for NOTHING: `min(missing, 20)` of no deficit is zero (0x47BF1F), and
  // `Pig::Heal` adds nothing for it (0x467FEF) but still runs its tail, which
  // clears the status (0x4680A6) — the engine cures on this `healed`.
  expect(grunt.health).toBe(maxHealthFor(0))
  expect(events).toContainEqual(expect.objectContaining({ kind: 'healed', amount: 0, pig: grunt.id }))
})

test('a press with NOBODY in the cone refuses for a different reason', { tag: '@nodata' }, () => {
  // The other half of the split the bar reads: no body in front at all, as
  // against one that is simply already well. The exe says nothing either way
  // — the words are the remake's (CLAUDE.md, `[deliberate]`).
  const pigs = field([
    { x: 0, z: 0, pigClass: 11 },
    // Well behind the healer, so the cone cannot reach: HEAL_ARC is 45° off
    // the facing and this one is at 180°.
    { x: 0, z: -3000, pigClass: 0 }
  ])
  pigs[1].health = 1
  const events: BattleEvent[] = []
  const clips = Array.from({ length: 83 }, () => ({ frameCount: 25 }))
  const heals = createHealing({ pigs: () => pigs, clips, afflicted: () => false }, (event) => events.push(event))

  expect(heals.begin(pigs[0])).toBe(false)
  expect(amountOf(pigs[0].carrying, SKILL.HEALING_HANDS)).toBe(3)
  expect(events).toContainEqual(
    expect.objectContaining({ kind: 'healFailed', pig: pigs[0].id, reason: 'nobody' })
  )
  expect(events.some((one) => one.kind === 'healBegan')).toBe(false)
})
