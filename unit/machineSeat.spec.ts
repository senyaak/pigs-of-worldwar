// The computer's seat (lib/game/battle/machine.ts): the wait at its turn's
// head and the late drop of a walk still going. Pure, no Electron.
//
// The seat is stepped on a core cut down to what `machineStep` touches: the
// game's card and clock, the hands, and whether the pig is inside. Each part
// counts what was done to it, so the spec asserts what the seat did, not what
// it computed.

import { test, expect } from '@playwright/test'

import { machineStep } from '../src/lib/game/battle/machine'
import type { BattleCore } from '../src/lib/game/battle/core'
import type { Pig } from '../src/lib/game/game'
import type { Order } from '../src/lib/game/orders'

interface Seat {
  core: BattleCore
  /** What the seat did, counted. */
  did: { begun: number; resets: number; steps: number; asks: number }
  game: { starting: boolean; timeLeft: number }
}

const seat = (over: {
  starting?: boolean
  timeLeft?: number
  lastOrder?: Order['kind'] | null
  busy?: boolean
  inside?: boolean
  inTheAir?: number
}): Seat => {
  const did = { begun: 0, resets: 0, steps: 0, asks: 0 }
  const game = {
    starting: over.starting ?? false,
    timeLeft: over.timeLeft ?? 60,
    beginTurn(): boolean {
      did.begun++
      game.starting = false
      return true
    }
  }
  const core = {
    game,
    grenades: { thrown: (): number => over.inTheAir ?? 0 },
    tumbles: { has: (): boolean => false },
    indoors: { inside: (): object | null => (over.inside === true ? { id: 1, mount: 'building' } : null) },
    proving: false,
    actuator: {
      idle: (): boolean => !(over.busy ?? false),
      reset: (): void => {
        did.resets++
      },
      step: (): void => {
        did.steps++
      },
      outcome: (): null => null,
      refusal: (): null => null
    },
    brain: {
      drop: (): void => {},
      thinking: (): boolean => false,
      answer: (): null => null,
      ask: (): void => {
        did.asks++
      }
    },
    state: {
      loco: { airborne: null, getUp: 0 },
      cardSeconds: 0,
      mullSeconds: 0,
      lastOrder: over.lastOrder ?? null,
      spent: false
    }
  } as unknown as BattleCore
  return { core, did, game }
}

const pig = { health: 100 } as unknown as Pig

test('WHEN its turn opens THEN the computer waits 1.5 s before it answers the card', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The turn, step by step, 0x441571..0x44159F — the input
  // routine stamps the clock at the turn's head and answers nothing for 150
  // hundredths; only then the card's 0x2000 (0x4415E5).
  const { core, did } = seat({ starting: true })
  // Steps of exact binary fractions, so the sums are exact: 1.25, 1.375,
  // 1.4375, 1.46875 s and nothing; 1.5 s and the card is answered, once.
  for (const delta of [1.25, 0.125, 0.0625, 0.03125]) {
    machineStep(core, pig, delta)
    expect(did.begun).toBe(0)
  }
  machineStep(core, pig, 0.03125)
  expect(did.begun).toBe(1)
  machineStep(core, pig, 0.03125)
  expect(did.begun).toBe(1)
  expect(did.asks).toBe(0)
})

test('WHEN 500 hundredths or less are left THEN a walk still going is dropped', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The turn, 0x44165C..0x441689 — with `[game+0x490] −
  // [game+0x4CC]` at 500 hundredths or less, nothing in hand, the plan is
  // dropped: "a walk still going five seconds before the end is abandoned".
  for (const lastOrder of ['walkPath', 'walkTo'] as const) {
    const late = seat({ busy: true, lastOrder, timeLeft: 5 })
    machineStep(late.core, pig, 0.04)
    expect(late.did.resets).toBe(1)
    expect(late.did.steps).toBe(0)
    // A hundredth more and the walk goes on.
    const early = seat({ busy: true, lastOrder, timeLeft: 5.01 })
    machineStep(early.core, pig, 0.04)
    expect(early.did.resets).toBe(0)
    expect(early.did.steps).toBe(1)
  }
})

test('inside a vehicle or a building the drop comes at 800 hundredths', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The turn, 0x44165C..0x441689 — 800 inside a vehicle or
  // building.
  const late = seat({ busy: true, lastOrder: 'walkPath', timeLeft: 8, inside: true })
  machineStep(late.core, pig, 0.04)
  expect(late.did.resets).toBe(1)
  const early = seat({ busy: true, lastOrder: 'walkPath', timeLeft: 8.01, inside: true })
  machineStep(early.core, pig, 0.04)
  expect(early.did.resets).toBe(0)
  expect(early.did.steps).toBe(1)
  // On foot, 8 s left is not late.
  const foot = seat({ busy: true, lastOrder: 'walkPath', timeLeft: 8 })
  machineStep(foot.core, pig, 0.04)
  expect(foot.did.resets).toBe(0)
})

test('with something in the air the late drop waits', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The turn, 0x44169B — only when nothing is in hand
  // (`[game+0x458]`).
  const { core, did } = seat({ busy: true, lastOrder: 'walkPath', timeLeft: 3, inTheAir: 1 })
  machineStep(core, pig, 0.04)
  expect(did.resets).toBe(0)
  expect(did.steps).toBe(1)
})
