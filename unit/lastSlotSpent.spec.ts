// PHASE 002 (domain) — a press that spends its last slot empties the hand, and
// still spends the turn by the record of the skill PRESSED
// (lib/game/battle/firing.ts). Pure: the fire button over a stub battle whose
// press goes off and leaves the hand empty, as 57 SPECIAL OPS's does
// (lib/game/specialOps.ts).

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

/** Presses FIRE with the last `skill` in hand; whether the turn is spent. */
const spentBy = (skill: number): boolean => {
  const acting = { id: 1, holding: skill } as unknown as Pig
  const state = {
    holding: skill,
    clockHold: ClockHold.Down,
    press: null,
    handRow: HandRow.Thrown,
    weaponUses: 0,
    spent: false,
    minesLaid: 0,
    mineLay: null,
    mineAgainFrom: null,
    chargeWait: false,
    airCalled: false,
    ...standing()
  } as unknown as BattleState
  const core = {
    ...quietGate(),
    game: { currentPig: acting, hurryTurn: () => {} },
    emit: () => {},
    attack: {
      swallow: () => {},
      begin: () => {
        acting.holding = null
        return 'used'
      },
      elsewhere: () => false,
      striking: () => false
    },
    state,
    hiddenBarrel: createHiddenBarrel(),
    skipLadder: { used: () => {} }
  } as unknown as BattleCore
  fireButton(core, acting)
  return state.spent
}

test('#687: the last SPECIAL OPS spends the turn though it left the hand empty', { tag: '@nodata' }, () => {
  // exe: ai/targeting-arm-after.md § The mode each press leaves — 57's record
  // has +0x1C and +0x1D 1, copied by the fire routine's tail
  // (0x494315..0x494340), and its press goes straight into mode 13.
  expect(spentBy(SKILL.SPECIAL_OPS)).toBe(true)
  // exe: turns/kept-turn.md — 52 HEALING HANDS' record keeps the turn.
  expect(spentBy(SKILL.HEALING_HANDS)).toBe(false)
})
