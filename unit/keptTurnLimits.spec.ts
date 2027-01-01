// PHASE 002 (domain) — what limits a pig that keeps its turn: nothing counts
// its uses, a planted charge's wait shuts the skill menu, a mine's second lay
// leaves four seconds, and nothing is fired or chosen standing in the water.
//
// Read in `turns/kept-turn.md` and `turns/mine-four-seconds.md` (the disasm
// repo). Pure, no Electron: the real fire button and the real menu gate over a
// stub battle whose press goes off unless it was swallowed.

import { expect, test } from '@playwright/test'

import type { BattleCore } from '../src/lib/game/battle/core'
import { fireButton } from '../src/lib/game/battle/firing'
import { mineLaid } from '../src/lib/game/battle/mineLay'
import { createState } from '../src/lib/game/battle/state'
import type { BattleState } from '../src/lib/game/battle/state'
import { menuShut } from '../src/lib/game/battle/view'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createHiddenBarrel } from '../src/lib/game/hiddenBarrel'
import { createOwnAim } from '../src/lib/game/ownAim'
import { SKILL } from '../src/lib/game/skills'
import { terrain } from './fixture'
import { quietGate } from './quietGate'

const MINE = 35
const AP_MINE = 36
const SUPER_TNT = 38

interface Turn {
  core: BattleCore
  state: BattleState
  pig: Pig
  /** Seconds the clock was last cut to, if it was. */
  hurried: () => number | null
  /** Press FIRE with `skill` in hand, and play a mine's clip out; whether the
   * press was answered. */
  press: (skill: number) => boolean
  /** Put the pig in the water, `[pig+0x384]` above 0, or take it out. */
  soak: (frames: number) => void
}

/** A turn begun on the real battle state, nothing used yet. */
const turn = (): Turn => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['one'] },
      { name: 'B', pigNames: ['two'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0 },
      { x: 9000, z: 9000, heading: 0 }
    ]
  })
  const pig = game.currentPig
  const state = createState(game, terrain(() => 0), () => false)
  let hurried: number | null = null
  let soaked = 0
  let swallowed = false
  const core = {
    ...quietGate(),
    game: {
      get currentPig() {
        return pig
      },
      timeLeft: 60,
      hurryTurn: (seconds: number) => {
        hurried = seconds
      }
    },
    emit: () => {},
    attack: {
      swallow: () => {
        swallowed = true
      },
      begin: () => (swallowed ? 'none' : 'used'),
      elsewhere: () => false,
      striking: () => false,
      busy: () => false
    },
    state,
    drowning: { soaked: () => soaked },
    hiddenBarrel: createHiddenBarrel(),
    skipLadder: { used: () => {} },
    ejects: { live: () => 0 },
    ownAim: createOwnAim()
  } as unknown as BattleCore
  return {
    core,
    state,
    pig,
    hurried: () => hurried,
    press: (skill) => {
      swallowed = false
      pig.holding = skill
      state.holding = skill
      const weaponUses = state.weaponUses
      fireButton(core, pig)
      mineLaid(core)
      return state.weaponUses > weaponUses
    },
    soak: (frames) => {
      soaked = frames
    }
  }
}

test('R1 WHEN a pig has used a skill that keeps the turn THEN any skill it holds answers again, any number of times', { tag: '@nodata' }, () => {
  // exe: turns/kept-turn.md § FIRE again — the fire routine asks nothing of
  // the turn before its switch (0x493E40..0x493E9C): no count of uses.
  const one = turn()
  expect(one.press(SKILL.TNT)).toBe(true)
  expect(one.state.spent).toBe(false)
  // …a rifle in hand after the charge — the turn's second blow — is answered.
  expect(one.press(SKILL.RIFLE)).toBe(true)

  const mines = turn()
  // exe: the one count a turn keeps is the mines' `[game+0x534]` (0x493ED9),
  // which forces the wait and nothing else: a third mine still goes down.
  for (const skill of [MINE, AP_MINE, MINE]) expect(mines.press(skill), `${skill}`).toBe(true)
  expect(mines.state.weaponUses).toBe(3)

  const healer = turn()
  for (let k = 0; k < 3; k++) expect(healer.press(SKILL.HEALING_HANDS), `heal ${k}`).toBe(true)
  expect(healer.press(SKILL.RIFLE)).toBe(true)
})

test('UNCHANGED: a skill that ends the turn still ends it', { tag: '@nodata' }, () => {
  // exe: turns/notes.md § The per-SKILL wait — the record's +0x1C raises
  // `[game+0x517]`, the way to mode 13, on everything but the thirteen.
  const one = turn()
  expect(one.press(SKILL.RIFLE)).toBe(true)
  expect(one.state.spent).toBe(true)
})

test('R2 WHEN a pig has planted TNT or SUPER TNT, or a mine whose wait was forced, THEN the skill menu stays shut that turn', { tag: '@nodata' }, () => {
  // exe: turns/kept-turn.md § The skill menu opens again — the opening asks
  // `[game+0x519]` = 0 (0x492A36), and the planted charge's wait raises it
  // (0x494627) until the turn's end.
  for (const skill of [SKILL.TNT, SUPER_TNT]) {
    const one = turn()
    expect(menuShut(one.core), `${skill} before`).toBe(false)
    one.press(skill)
    expect(menuShut(one.core), `${skill}`).toBe(true)
  }
  // exe: turns/mine-four-seconds.md § The time test beside it — the second
  // mine forces the wait (0x494348..0x494359), the same arm.
  const mines = turn()
  mines.press(MINE)
  // …the first, laid with time to spare, leaves it open.
  expect(menuShut(mines.core)).toBe(false)
  mines.press(MINE)
  expect(menuShut(mines.core)).toBe(true)
  // exe: a press that cuts no clock leaves the byte down (0x494627 is the
  // waiting arm's alone).
  const healer = turn()
  healer.press(SKILL.HEALING_HANDS)
  expect(menuShut(healer.core)).toBe(false)
})

test('R3 WHEN a pig lays its second mine of a turn THEN the turn runs out four seconds later', { tag: '@nodata' }, () => {
  const one = turn()
  one.press(MINE)
  // exe: turns/mine-four-seconds.md § What follows a lay — the first mine,
  // four seconds or more left, leaves the clock alone.
  expect(one.hurried()).toBeNull()
  one.press(AP_MINE)
  // exe: turns/mine-four-seconds.md § The time test beside it — the wait
  // forced to 400 hundredths (0x494348..0x494359), the time left SET to it
  // (0x4945C9..0x4945F7).
  expect(one.hurried()).toBe(4)
})

test('R4 WHEN a pig stands in the water THEN FIRE and the skill menu do nothing until it is out', { tag: '@nodata' }, () => {
  const one = turn()
  one.soak(1)
  // exe: weapons/fire/may-act.md, 0x467A88 — `Pig::MayAct` refuses every
  // press while `[pig+0x384]` is above 0 (asked at 0x493739), SKIP TURN's
  // included (0x46963A).
  for (const skill of [SKILL.RIFLE, SKILL.SKIP_TURN, SKILL.HEALING_HANDS]) {
    expect(one.press(skill), `${skill}`).toBe(false)
  }
  // exe: turns/kept-turn.md § The skill menu opens again — 0x468B90 refuses
  // the same (0x468B90..0x468BCA, asked at 0x492A29).
  expect(menuShut(one.core)).toBe(true)
  one.soak(0)
  expect(menuShut(one.core)).toBe(false)
  expect(one.press(SKILL.RIFLE)).toBe(true)
})
