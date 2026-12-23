// The computer's seat (lib/game/battle/machine.ts): the wait at its turn's
// head and the late drop of an order still going. Pure, no Electron.
//
// The seat is stepped on a core cut down to what `machineStep` touches: the
// game's card and clock, the hands, and whether the pig is inside. Each part
// counts what was done to it, so the spec asserts what the seat did, not what
// it computed.

import { test, expect } from '@playwright/test'

import { jetGoing, machineStep, mullBefore, takeAnswer } from '../src/lib/game/battle/machine'
import { AI_FUSE_SECONDS, AI_MULL_SECONDS } from '../src/lib/game/ai'
import type { BattleCore } from '../src/lib/game/battle/core'
import type { Pig } from '../src/lib/game/game'
import type { Order } from '../src/lib/game/orders'
import type { Decision } from '../src/lib/game/brainPort'
import { SKILL } from '../src/lib/game/skills'
import type { WatchedTarget } from '../src/lib/game/replan'

interface Seat {
  core: BattleCore
  /** What the seat did, counted. */
  did: { begun: number; resets: number; steps: number; asks: number }
  game: { starting: boolean; timeLeft: number }
  /** The acting pig: what it holds. */
  pig: Pig
}

/** The id of the one other pig of the core below. */
const TARGET = 7

const seat = (over: {
  starting?: boolean
  timeLeft?: number
  lastOrder?: Order['kind'] | null
  busy?: boolean
  inside?: boolean
  /** The skill in hand: none unless a test gives one. */
  holding?: number | null
  swimming?: boolean
  /** The brain's half of the late drop's gate as its last decision left it:
   * open unless a test shuts it. */
  lateDroppable?: boolean
  /** The decision the brain hands back when asked, or none. */
  answer?: Decision | null
  /** The jetpack has the acting pig, on the pack or its canopy. */
  riding?: boolean
  /** A shot's press is in its fuse. */
  fuse?: boolean
  /** The target the brain watches, and where the pig with that id stands. */
  replan?: WatchedTarget | null
  stands?: { x: number; y: number; z: number }
  /** The target is off the map: dead and gone. */
  dead?: boolean
  /** The running order has come to FIRE. */
  fired?: boolean
  /** The acting pig is on its way home, state 2. */
  goingHome?: boolean
}): Seat => {
  const did = { begun: 0, resets: 0, steps: 0, asks: 0 }
  const target = {
    id: TARGET,
    gone: over.dead ?? false,
    position: over.stands ?? { x: 0, y: 0, z: 0 }
  }
  const game = {
    players: [{ pigs: [target] }],
    waiting: (): boolean => false,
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
    grenades: { parkedShot: (): null => null },
    // No jetpack of the acting pig's going unless a test says so.
    jetpack: { holds: (): boolean => over.riding ?? false },
    attack: { firing: (): object | null => (over.fuse === true ? {} : null) },
    emit: (): void => {},
    tumbles: { has: (): boolean => false },
    walkHome: { walking: (): boolean => over.goingHome ?? false },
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
      take: (): void => {},
      outcome: (): null => null,
      refusal: (): null => null,
      fired: (): boolean => over.fired ?? false
    },
    brain: {
      drop: (): void => {},
      thinking: (): boolean => false,
      answer: (): Decision | null => over.answer ?? null,
      ask: (): void => {
        did.asks++
      }
    },
    state: {
      loco: { airborne: null, getUp: 0, swimming: over.swimming ?? false },
      cardSeconds: 0,
      mullSeconds: 0,
      lastOrder: over.lastOrder ?? null,
      lateDroppable: over.lateDroppable ?? true,
      replan: over.replan ?? null,
      armOwed: false,
      askedOn: null,
      clock: 0,
      spent: false,
      climbing: null,
      leaving: null
    }
  } as unknown as BattleCore
  const pig = { health: 100, holding: over.holding ?? null } as unknown as Pig
  return { core, did, game, pig }
}

test('WHEN its turn opens THEN the computer waits 1.5 s before it answers the card', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The turn, step by step, 0x441571..0x44159F — the input
  // routine stamps the clock at the turn's head and answers nothing for 150
  // hundredths; only then the card's 0x2000 (0x4415E5).
  const { core, did, pig } = seat({ starting: true })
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

test('R1: WHEN 500 hundredths or less are left THEN an order still going is dropped, whatever it is', { tag: '@nodata' }, () => {
  // exe: ai/late-drop.md § The gate, 0x44165C..0x441689 — `[game+0x490] −
  // [game+0x4CC]` at 500 hundredths or less, on any step a plan is carried
  // out: the plan is dropped, a walk still going included.
  for (const lastOrder of ['walkPath', 'walkTo', 'face'] as const) {
    const late = seat({ busy: true, lastOrder, timeLeft: 5 })
    machineStep(late.core, late.pig, 0.04)
    expect(late.did.resets).toBe(1)
    expect(late.did.steps).toBe(0)
    // A hundredth more and the order goes on.
    const early = seat({ busy: true, lastOrder, timeLeft: 5.01 })
    machineStep(early.core, early.pig, 0.04)
    expect(early.did.resets).toBe(0)
    expect(early.did.steps).toBe(1)
  }
})

test('R1: inside a vehicle or a building the drop comes at 800 hundredths', { tag: '@nodata' }, () => {
  // exe: ai/late-drop.md § The gate, 0x44165C..0x441689 — + 0x12C when
  // `[pig+0x170]` is set.
  const late = seat({ busy: true, lastOrder: 'walkPath', timeLeft: 8, inside: true })
  machineStep(late.core, late.pig, 0.04)
  expect(late.did.resets).toBe(1)
  const early = seat({ busy: true, lastOrder: 'walkPath', timeLeft: 8.01, inside: true })
  machineStep(early.core, early.pig, 0.04)
  expect(early.did.resets).toBe(0)
  expect(early.did.steps).toBe(1)
  // On foot, 8 s left is not late.
  const foot = seat({ busy: true, lastOrder: 'walkPath', timeLeft: 8 })
  machineStep(foot.core, foot.pig, 0.04)
  expect(foot.did.resets).toBe(0)
})

test('R1: the gate stays shut with something in hand, in the water, or the brain’s half shut', { tag: '@nodata' }, () => {
  // exe: ai/late-drop.md § The gate — `[game+0x458]` not 0 (0x44169B); the
  // clip a swim (0x4416A3..0x4416B2); and the brain's: the latch
  // `[ai+0x494]` (0x44168B) or FIRE pressed `[ai+0x45C]` (0x441693).
  for (const shut of [{ holding: 19 }, { swimming: true }, { lateDroppable: false }]) {
    const { core, did, pig } = seat({ busy: true, lastOrder: 'walkPath', timeLeft: 3, ...shut })
    machineStep(core, pig, 0.04)
    expect(did.resets).toBe(0)
    expect(did.steps).toBe(1)
  }
})

test('the brain’s half of the gate comes with each decision', { tag: '@nodata' }, () => {
  const answer: Decision = { order: { kind: 'watch' }, thought: null, lateDroppable: false, replan: null }
  const { core, pig } = seat({ lateDroppable: true, answer })
  takeAnswer(core, pig, 0.04)
  expect(core.state.lateDroppable).toBe(false)
})

test('#505 R2: a frame of the step back is followed by the next with no mull', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, the step back — 0x44A9E0 answers
  // its word on every step the heal's arm runs (0x446C32), so the seat asks
  // again at once after one, as after a walk that ended well.
  expect(mullBefore('stepBack', 'done', false, false)).toBe(0)
  expect(mullBefore('walkPath', 'done', false, false)).toBe(0)
  expect(mullBefore('watch', 'done', false, false)).toBe(AI_MULL_SECONDS)
  expect(mullBefore('fire', 'done', false, false)).toBe(AI_MULL_SECONDS)
  expect(mullBefore('stepBack', 'done', true, false)).toBe(AI_FUSE_SECONDS)
})

test('#574: a fire that hands its arm a step of its own is followed by it with no mull', { tag: '@nodata' }, () => {
  // exe: ai/fire.md — 0x448A60 answers its word on every exe frame; the
  // get-out (0x448C72), the step back's re-think (0x448E09 → 0x44AACC) and
  // the aim again past 300 (0x448E39) are the arm's on the next.
  for (const end of ['getOut', 'rethink', 'reaim'] as const) expect(mullBefore('shoot', end, false, false), end).toBe(0)
  expect(mullBefore('shoot', 'done', false, false)).toBe(AI_MULL_SECONDS)
})

test('#440: a frame of an arm’s keys is followed by the next with no mull', { tag: '@nodata' }, () => {
  // exe: ai/jetpack-arm.md — the jetpack's arm 0x446860 answers its word on
  // every exe frame of the flight and the canopy (0x446A88, 0x446AA6,
  // 0x446B43), so the seat asks again at once after one.
  expect(mullBefore('keys', 'done', false, false)).toBe(0)
  expect(mullBefore('keys', 'blocked', false, false)).toBe(AI_MULL_SECONDS)
})

test('#440: while the machine’s own jetpack is going the seat does not mull', { tag: '@nodata' }, () => {
  // exe: ai/jetpack-arm.md — from the take-off's FIRE the arm runs every
  // frame: the stamp, the let-go's tests (0x4469F5..0x446AA6), the steering
  // (0x446B43). A `watch` after the press is asked again on the next step.
  expect(mullBefore('watch', 'done', false, true)).toBe(AI_FUSE_SECONDS)
  expect(mullBefore('fire', 'done', false, true)).toBe(AI_FUSE_SECONDS)
  // The seat reads it off the jetpack, or off 50's press in its fuse.
  const riding = seat({ riding: true })
  expect(jetGoing(riding.core, riding.pig)).toBe(true)
  const fused = seat({ fuse: true, holding: SKILL.JETPACK })
  expect(jetGoing(fused.core, fused.pig)).toBe(true)
  // Another skill's fuse is mulled as before.
  const rifle = seat({ fuse: true, holding: SKILL.RIFLE })
  expect(jetGoing(rifle.core, rifle.pig)).toBe(false)
  const idle = seat({})
  expect(jetGoing(idle.core, idle.pig)).toBe(false)
})

/** The target at the origin when its place was stored: the body 160 over the
 * soles. */
const WATCHED: WatchedTarget = { id: TARGET, at: { x: 0, y: 160, z: 0 } }

test('#1012 R2, R3: the order goes on with FIRE pressed, no target watched, the pig on its way home, the target still, or dead', { tag: '@nodata' }, () => {
  // exe: 0x444110..0x4441B0; 0x44153D..0x441554, state 2; a pig in state 8 keeps its body where it is
  // (ai/dying-target.md, 0x468232).
  const moved = { x: 1, y: 0, z: 0 }
  for (const over of [
    { replan: WATCHED, stands: moved, fired: true },
    { replan: null, stands: moved },
    { replan: WATCHED, stands: moved, goingHome: true },
    { replan: WATCHED, stands: { x: 0.9, y: -0.9, z: -0.9 } },
    { replan: WATCHED, stands: moved, dead: true }
  ]) {
    const { core, did, pig } = seat({ busy: true, lastOrder: 'walkPath', ...over })
    machineStep(core, pig, 1 / 60)
    expect(did, JSON.stringify(over)).toEqual({ begun: 0, resets: 0, steps: 1, asks: 0 })
  }
})

test('#1012: the late drop comes before the re-plan', { tag: '@nodata' }, () => {
  // exe: 0x44165C..0x4416CB, before the executor's call at 0x4416D6.
  const { core, did, pig } = seat({ busy: true, lastOrder: 'walkPath', timeLeft: 5, replan: WATCHED, stands: { x: 1, y: 0, z: 0 } })
  machineStep(core, pig, 1 / 60)
  expect(did).toEqual({ begun: 0, resets: 1, steps: 0, asks: 0 })
})
