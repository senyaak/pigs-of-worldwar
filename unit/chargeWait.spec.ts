// PHASE 002 (domain) — `[game+0x519]`, a planted charge's wait
// (lib/game/battle/state.ts, `chargeWait`): raised with the clock's cut,
// lowered with the turn. The computer's charge arm stands while it is up
// (lib/game/chargeArm.ts). Pure, no Electron: who raises it, the fire button
// over a stub battle whose press always goes off; that the next turn starts
// with it down, a TNT really planted and the turn handed over in a whole
// headless engine (unit/twoSappers.ts).

import { expect, test } from '@playwright/test'

import type { BattleCore } from '../src/lib/game/battle/core'
import { fireButton } from '../src/lib/game/battle/firing'
import { mineLaid } from '../src/lib/game/battle/mineLay'
import type { BattleState } from '../src/lib/game/battle/state'
import { ClockHold } from '../src/lib/game/clockHold'
import { modeOf, verbOf } from '../src/lib/game/controls'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import type { Pig } from '../src/lib/game/game'
import { HandRow } from '../src/lib/game/handRow'
import { createHiddenBarrel } from '../src/lib/game/hiddenBarrel'
import { createOwnAim } from '../src/lib/game/ownAim'
import { SKILL } from '../src/lib/game/skills'
import { quietGate, standing } from './quietGate'
import { CAP, plantTnt, twoSappers } from './twoSappers'
import type { TwoSappers } from './twoSappers'

const MINE = 35
const SUPER_TNT = 38

/** A turn begun, nothing used: the state's fields the fire button writes. */
const fresh = (): BattleState =>
  ({
    holding: null,
    clockHold: ClockHold.Down,
    press: null,
    handRow: HandRow.Thrown,
    weaponUses: 0,
    spent: false,
    minesLaid: 0,
    mineLay: null,
    mineAgainFrom: null,
    clock: 0,
    chargeWait: false,
    ...standing()
  }) as unknown as BattleState

/** Presses FIRE with `skill` in hand on a battle whose press goes off, and plays a
 * mine's clip out; the seconds the clock was cut to, if it was. */
const press = (state: BattleState, skill: number): number | null => {
  let hurried: number | null = null
  const acting = { id: 1, holding: skill, carrying: [{ skill, amount: 2 }] } as unknown as Pig
  state.holding = skill
  const core = {
    ...quietGate(),
    game: { currentPig: acting, timeLeft: 60, hurryTurn: (seconds: number) => (hurried = seconds) },
    emit: () => {},
    attack: { swallow: () => {}, begin: () => 'used', elsewhere: () => false, striking: () => false, busy: () => false },
    state,
    hiddenBarrel: createHiddenBarrel(),
    skipLadder: { used: () => {} },
    ownAim: createOwnAim()
  } as unknown as BattleCore
  fireButton(core, acting)
  mineLaid(core)
  return hurried
}

test('#439: a TNT or a SUPER TNT planted raises the wait with the clock’s cut', { tag: '@nodata' }, () => {
  // exe: turns/kept-turn.md § `[game+0x519]` — the arm that cuts the turn's
  // clock to the record's wait (0x4945C9..0x4945F7) raises it (0x494627).
  for (const skill of [SKILL.TNT, SUPER_TNT]) {
    const state = fresh()
    expect(press(state, skill), `${skill}`).toBe(4)
    expect(state.chargeWait, `${skill}`).toBe(true)
  }
})

test('#439: a first mine, a shot or a heal leaves it down; the mine whose wait is forced raises it', { tag: '@nodata' }, () => {
  // exe: 0x494627 is written in the waiting arm alone: a press that cuts no
  // clock leaves the byte as it was.
  for (const skill of [SKILL.RIFLE, SKILL.HEALING_HANDS, MINE]) {
    const state = fresh()
    press(state, skill)
    expect(state.chargeWait, `${skill}`).toBe(false)
  }
  // exe: turns/mine-four-seconds.md § The time test beside it — the second
  // mine of a turn forces the wait to 400 hundredths and `[game+0x516]` up
  // (0x494348..0x494359): the same arm, at its clip's end.
  const state = fresh()
  press(state, MINE)
  expect(press(state, MINE)).toBe(4)
  expect(state.chargeWait).toBe(true)
})

/** What the menu's button does now, asked as the input layer asks it: the live
 * control set's verb, then the gate (input/battleInput.ts). */
const menuOpens = (engine: Engine): boolean => {
  const { sights, ...situation } = engine.battle.situation()
  const mode = modeOf({ ...situation, inventory: false, sighting: false })
  return verbOf(mode, 'skills') !== null && !situation.menuShut
}

/** Step until `done`, within a minute. */
const until = ({ engine }: TwoSappers, what: string, done: () => boolean): void => {
  for (let at = 0; !done(); at++) {
    if (at > CAP) throw new Error(`not in a minute: ${what}`)
    engine.update(STEP_SECONDS)
  }
}

/** TNT planted and its four seconds begun, the pig in hand. */
const planted = (): TwoSappers => {
  const one = twoSappers()
  expect(menuOpens(one.engine), 'the menu before the charge').toBe(true)
  plantTnt(one)
  until(one, 'the pig is handed back', () => !one.engine.battle.situation().locked)
  return one
}

/** …the turn run out and handed over, and the next pig's card cut: the beat it
 * stands for runs on the clock, and would wait with it. */
const handedOver = (one: TwoSappers): void => {
  until(one, 'the turn is handed over', () => one.game.currentPlayer === one.game.players[1])
  one.game.cutTurnStart()
}

test('#1008: WHEN the turn is handed over with a planted charge\'s wait up THEN the next turn\'s menu opens', { tag: '@nodata' }, () => {
  const one = planted()
  // exe: turns/kept-turn.md § The skill menu opens again — the byte up refuses
  // the opening (0x492A36), with the pig on its feet and in hand.
  expect(one.engine.battle.situation().menuShut, 'the menu in the four seconds').toBe(true)
  expect(menuOpens(one.engine)).toBe(false)
  handedOver(one)
  // exe: turns/kept-turn.md § `[game+0x519]` — `Game::NextTurn` lowers the byte
  // on every call (0x48F51B): the next pig finds it down at the same gate.
  expect(menuOpens(one.engine), 'the menu in the next turn').toBe(true)
})

test('#1008: …and its clock runs, which is the clock\'s own hold let go and not the wait', { tag: '@nodata' }, () => {
  const one = planted()
  handedOver(one)
  // exe: turns/clock-hold.md § `[game+0x4D8]` — the turn's end raises the
  // clock's hold (0x4944B0) and `Game::NextTurn` lowers it (0x48F591). Nothing
  // of the clock reads `[game+0x519]` (turns/kept-turn.md § `[game+0x519]`, its
  // five readers), so this holds whatever becomes of the wait.
  for (let at = 0; at < 60; at++) {
    const left = one.game.timeLeft
    one.engine.update(STEP_SECONDS)
    expect(left - one.game.timeLeft, `step ${at}`).toBeCloseTo(STEP_SECONDS, 9)
  }
})
