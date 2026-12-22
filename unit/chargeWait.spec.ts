// PHASE 002 (domain) — `[game+0x519]`, a planted charge's wait
// (lib/game/battle/state.ts, `chargeWait`): raised with the clock's cut,
// lowered with the turn. The computer's charge arm stands while it is up
// (lib/game/chargeArm.ts). Pure, no Electron: the fire button over a stub
// battle whose press always goes off.

import { expect, test } from '@playwright/test'

import type { BattleCore } from '../src/lib/game/battle/core'
import { fireButton } from '../src/lib/game/battle/firing'
import type { BattleState } from '../src/lib/game/battle/state'
import { ClockHold } from '../src/lib/game/clockHold'
import type { Pig } from '../src/lib/game/game'
import { HandRow } from '../src/lib/game/handRow'
import { createHiddenBarrel } from '../src/lib/game/hiddenBarrel'
import { SKILL } from '../src/lib/game/skills'
import { quietGate, standing } from './quietGate'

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
    chargeWait: false,
    ...standing()
  }) as unknown as BattleState

/** Presses FIRE with `skill` in hand on a battle whose press goes off; the
 * seconds the clock was cut to, if it was. */
const press = (state: BattleState, skill: number): number | null => {
  let hurried: number | null = null
  const acting = { id: 1, holding: skill } as unknown as Pig
  state.holding = skill
  const core = {
    ...quietGate(),
    game: { currentPig: acting, hurryTurn: (seconds: number) => (hurried = seconds) },
    emit: () => {},
    attack: { swallow: () => {}, begin: () => 'used', elsewhere: () => false, striking: () => false },
    state,
    hiddenBarrel: createHiddenBarrel(),
    skipLadder: { used: () => {} }
  } as unknown as BattleCore
  fireButton(core, acting)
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
  // (0x494348..0x494359): the same arm.
  const state = fresh()
  press(state, MINE)
  expect(press(state, MINE)).toBe(4)
  expect(state.chargeWait).toBe(true)
})
