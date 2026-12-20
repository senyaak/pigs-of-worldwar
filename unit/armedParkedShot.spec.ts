// PHASE 002 (domain) — the dashboard's ARMED set and the computer's set-off
// follow the shot PARKED on the pig, not whatever lobs are in the air. Pure.
//
// Read out of the exe (the disasm repo):
//
// - `weapons/missiles/pad-steering.md`, 0x494829: the battle input handler
//   hands a FIRE press to the shot the fire arm parked on the pig,
//   and only when it is nil to the pig's own controls. The remake's `armed`
//   set is the one in which the press goes to the shot.
// - `ai/executor-arms.md` § 0x449E40: the second press: the computer's
//   second press answers 0 with no shot parked, or for one whose copy of its
//   row's hand-detonate flag is clear; otherwise it measures
//   THAT shot against the point it aimed at.
// - `weapons/missiles/press-chain.md` § Which shots one press reaches: an
//   AIRBURST's end leaves the pointer nil while its five sub-shells fall
//   (0x4358BB); a sub-shell's end hands it to a neighbour (0x4358C3..0x4358D9),
//   whose row 11 has no hand-detonate flag.
// - `weapons/fire/water-douse.md`, 0x437D44: a doused grenade's hand-detonate
//   flag is cleared; it sinks with the pointer still on it.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { situationOf } from '../src/lib/game/battle/view'
import { machineStep } from '../src/lib/game/battle/machine'
import { createState } from '../src/lib/game/battle/state'
import type { BattleState } from '../src/lib/game/battle/state'
import type { BattleCore } from '../src/lib/game/battle/core'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { ObstacleField } from '../src/lib/game/obstacles'
import { SKILL } from '../src/lib/game/skills'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { terrain } from './fixture'

const AIRBURST = 31
const PYROTECH = 3
const AIM = 0x300
/** A full gauge, and a weak one that drops the grenade close by. */
const FULL = 0xfff
const WEAK = 0x400

/** Whatever part of the battle a spec does not stand up: called, or any of
 * its methods called, it answers false — nothing running, nothing live. */
const inert: unknown = new Proxy(() => false, { get: () => () => false })

/** The seat reached the brain: `factsFor` reads a part of the core the
 * machine's own step never touches. */
const ASKED = new Error('the seat asked the brain')

interface Rig {
  pig: Pig
  lobs: Lobs
  state: BattleState
  /** The core `situationOf` reads: the real game, lobs and turn state. */
  view: BattleCore
  /** The core `machineStep` reads; touching anything else is an ask. */
  seat: BattleCore
  frame: () => void
}

/** A PYROTECH on flat ground at 0 holding `skill`, on the REAL lobs, game and
 * turn state; water everywhere when `wet`. */
function rig(skill: number, wet = false): Rig {
  const query = terrain(
    () => 0,
    () => (wet ? { type: TILE_WATER | 4 } : {})
  )
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query,
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => ({ x: 0, y: -300, z: 0 }) },
      random: () => 0
    },
    () => {}
  )
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass: PYROTECH }]
  })
  const pig = game.players[0].pigs[0]
  pig.holding = skill
  const state = createState(game, query, () => false)
  state.holding = skill
  // No opening drop (lib/game/battle/waits.ts, `dropHolds`).
  state.wasDropping = false
  const real = { game, grenades: lobs, state }
  const view = new Proxy(real, {
    get: (target, key) => (Reflect.has(target, key) ? Reflect.get(target, key) : inert)
  }) as unknown as BattleCore
  const seatParts = {
    game: { starting: false, timeLeft: 60 },
    grenades: lobs,
    state,
    proving: false,
    tumbles: { has: () => false },
    indoors: { inside: () => null },
    actuator: { idle: () => true, outcome: () => null },
    brain: { thinking: () => false },
    // No jetpack of the pig's going (lib/game/battle/machine.ts, `jetGoing`).
    jetpack: { holds: () => false },
    attack: { firing: () => null }
  }
  const seat = new Proxy(seatParts, {
    get: (target, key) => {
      if (Reflect.has(target, key)) return Reflect.get(target, key)
      throw ASKED
    }
  }) as unknown as BattleCore
  return { pig, lobs, state, view, seat, frame: () => lobs.update(FRAME_SECONDS) }
}

/** One step of the computer's seat: true when it asked the brain. */
function asks(one: Rig): boolean {
  try {
    machineStep(one.seat, one.pig, FRAME_SECONDS)
    return false
  } catch (error) {
    if (error === ASKED) return true
    throw error
  }
}

/** Throw the AIRBURST and burst it by hand once it is armed: back with its
 * five sub-shells falling. */
function burst(one: Rig): void {
  expect(one.lobs.throwOne(one.pig, AIM, FULL)).toBe(true)
  for (let i = 0; i < 5; i++) one.frame()
  one.lobs.detonateNow(one.pig.id)
  // exe: weapons/cluster.md, 0x4333DC — five sub-shells are out
  expect(one.lobs.thrown()).toBe(5)
  // exe: weapons/missiles/press-chain.md — the AIRBURST's arm leaves the
  // pointer nil (0x4358BB)
  expect(one.lobs.parked(one.pig.id)).toBe(false)
}

test('R1: sub-shells falling with nothing parked are not armed, and owe the computer no press', { tag: '@nodata' }, () => {
  const one = rig(AIRBURST)
  burst(one)
  // exe: weapons/missiles/pad-steering.md, 0x494829 — nothing parked, so a
  // press is the pig's own and not the shot's: not the armed set
  expect(situationOf(one.view).armed).toBe(false)
  // exe: ai/executor-arms.md, 0x449E40 — nothing parked, the second
  // press answers 0: with the turn spent the seat is done and does not ask
  one.state.spent = true
  expect(asks(one)).toBe(false)
  // …and with the turn not spent it mulls as with nothing in the air.
  one.state.spent = false
  expect(asks(one)).toBe(false)
})

test('R1: once a sub-shell has ended the press goes to its neighbour, which the computer cannot set off', { tag: '@nodata' }, () => {
  const one = rig(AIRBURST)
  burst(one)
  for (let i = 0; i < 600 && one.lobs.thrown() === 5; i++) one.frame()
  expect(one.lobs.thrown()).toBeGreaterThan(0)
  expect(one.lobs.thrown()).toBeLessThan(5)
  // exe: weapons/missiles/press-chain.md, 0x4358C3..0x4358D9 — the pointer
  // is on a neighbour now: the press goes to it, the armed set
  expect(one.lobs.parked(one.pig.id)).toBe(true)
  expect(situationOf(one.view).armed).toBe(true)
  // exe: ai/executor-arms.md, 0x449E40 — its hand-detonate flag is clear
  // (row 11's), so the second press answers 0
  one.state.spent = true
  expect(asks(one)).toBe(false)
})

test('R1: a doused grenade still parked is armed, and owes the computer no press', { tag: '@nodata' }, () => {
  const one = rig(SKILL.GRENADE, true)
  expect(one.lobs.throwOne(one.pig, AIM, WEAK)).toBe(true)
  const shot = one.lobs.all()[0]
  for (let i = 0; i < 200 && !shot.doused; i++) one.frame()
  expect(shot.doused).toBe(true)
  // A sinking lob is not live, so none is counted thrown…
  expect(one.lobs.thrown()).toBe(0)
  // exe: weapons/fire/water-douse.md — the douse leaves the pointer on the
  // sinking grenade, and 0x494829 hands the press to it: the armed set
  expect(one.lobs.parked(one.pig.id)).toBe(true)
  expect(situationOf(one.view).armed).toBe(true)
  // exe: weapons/fire/water-douse.md, 0x437D44 — the douse clears the flag,
  // so the computer's second press answers 0 (ai/executor-arms.md, 0x449E40)
  one.state.spent = true
  expect(asks(one)).toBe(false)
})

test('UNCHANGED: a grenade in flight, parked, is armed and owes the computer its press', { tag: '@nodata' }, () => {
  const one = rig(SKILL.GRENADE)
  // Nothing thrown: neither.
  expect(situationOf(one.view).armed).toBe(false)
  one.state.spent = true
  expect(asks(one)).toBe(false)
  expect(one.lobs.throwOne(one.pig, AIM, FULL)).toBe(true)
  one.frame()
  // exe: weapons/missiles/pad-steering.md, 0x494829 — the throw parks it
  expect(one.lobs.parked(one.pig.id)).toBe(true)
  expect(situationOf(one.view).armed).toBe(true)
  // exe: ai/executor-arms.md, 0x449E40 — parked, with row 19's hand-detonate
  // flag set: the second press is still the computer's to decide, so the
  // spent seat goes on asking
  expect(asks(one)).toBe(true)
})
