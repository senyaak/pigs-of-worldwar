// PHASE 002 (domain) — WHAT A MINE LAID LEAVES THE PIG (#933): the next mine in the
// hand after the turn's first, a second laid by itself after a late first one, and
// what a run-out clock makes of the four seconds: a jump in them ends the turn, in
// the water with no jump as well (#1726), a door gives the pig back (lib/game/battle/mineLay.ts, lib/game/battle/runOut.ts). A
// whole headless engine plays each turn on its own clock.
//
// `[exe]`, the disasm repo: `turns/mine-four-seconds.md`; `turns/run-away-modes.md`
// for the jump's mode 11 and the door button.

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import type { BattleCore } from '../src/lib/game/battle/core'
import { layMine } from '../src/lib/game/battle/mineLay'
import { createState } from '../src/lib/game/battle/state'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { amountOf } from '../src/lib/game/inventory'
import { terrain, terrainBlocks } from './fixture'

const MINE = 35
const AP_MINE = 36

/** What a forced wait gives, seconds: 400 hundredths (exe: 0x494348). */
const FOUR = 4

/** A building whose middle is 600 in front of the pig. */
const SHELTER = {
  id: 1,
  name: 'SHELTER',
  x: 0,
  y: 176,
  z: 600,
  yaw: 0,
  shape: SHAPE_BOX,
  flags: 0,
  box: { x: 640, y: 352, z: 640 },
  contents: null,
  fields: []
} as unknown as MapObject

/** Type 4 under the water bit. */
const WATER = 0x24
/** Where the water begins in front of the pig, and how far from it the pig stands: less
 * than the step a running jump is asked on. */
const SHORE = 512
const SHORT = 30

interface Scene {
  game: Game
  engine: Engine
  pig: Pig
  step: () => void
  until: (what: string, done: () => boolean, seconds?: number) => void
  /** How often this has been announced. */
  told: (kind: BattleEvent['kind']) => number
  /** Mines put down: the clip's key-frame is the shot. */
  laid: () => number
  menuShut: () => boolean
}

interface Ground {
  objects?: MapObject[]
  shore?: boolean
}

/** A minute's turn of a pig with this many of `skill`, one in its hand and out, on dry
 * ground or a step short of the water. */
const scene = (skill: number, amount: number, { objects = [], shore = false }: Ground = {}): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      // Class 4 is spared by the water in a one-player game (0x47008D), so no turn ends by it.
      shore ? { x: 0, z: SHORE - SHORT, heading: 0, pigClass: 4 } : { x: 0, z: 0, heading: 0 },
      { x: 9000, z: 9000, heading: 0 }
    ],
    turnSeconds: 60
  })
  const pig = game.currentPig
  const bus = createBus()
  const events: BattleEvent[] = []
  bus.on((event) => events.push(event))
  const flat = (): number => 0
  const wet = (_: number, z: number): { type?: number } => (shore && z >= SHORE && z < 8192 ? { type: WATER } : {})
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, wet),
      terrainArt: [],
      objects,
      clips: Array.from({ length: 90 }, () => ({ frameCount: 28 })) as never,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat, wet),
    computer: () => false
  })
  const step = (): void => {
    engine.update(STEP_SECONDS)
  }
  step()
  game.cutTurnStart()
  pig.carrying.push({ skill, amount })
  pig.holding = skill
  const one: Scene = {
    game,
    engine,
    pig,
    step,
    until(what, done, limit = 20) {
      for (let spent = 0; spent < limit; spent += STEP_SECONDS) {
        if (done()) return
        step()
      }
      throw new Error(`${what}: not in ${limit} s`)
    },
    told: (kind) => events.filter((event) => event.kind === kind).length,
    laid: () => events.filter((event) => event.kind === 'shot' && event.skill === skill).length,
    menuShut: () => engine.battle.situation().menuShut
  }
  step()
  one.until('the mine drawn', () => engine.battle.view().mayAct)
  return one
}

const fire = (one: Scene): void => {
  one.engine.battle.setFiring(true, true)
  one.step()
  one.engine.battle.setFiring(false, false)
}

/** FIRE, and to the step that hands the pig back. */
const lay = (one: Scene): void => {
  fire(one)
  expect(one.engine.battle.situation().locked, 'laying').toBe(true)
  one.until('handed back', () => !one.engine.battle.situation().locked, 5)
}

const freshFour = (one: Scene, what: string): void => {
  expect(one.game.timeLeft, what).toBeGreaterThan(FOUR - 2 * STEP_SECONDS)
  expect(one.game.timeLeft, what).toBeLessThanOrEqual(FOUR)
}

for (const [name, skill] of [
  ['35 MINE', MINE],
  ['36 ANTI-P MINE', AP_MINE]
] as const) {
  test(`R1 WHEN ${name} is laid first with time to spare THEN the next one stays in the hand, and the second empties it with four seconds`, { tag: '@nodata' }, () => {
    const one = scene(skill, 3)
    lay(one)
    // exe: turns/mine-four-seconds.md § The mines' arm and its test, 0x47B374 →
    // 0x47B3A0 — one laid: the hand model, the skill and the weapon out stay.
    expect(one.laid()).toBe(1)
    expect(one.pig.holding).toBe(skill)
    expect(one.engine.battle.view().mayAct, 'it is out').toBe(true)
    // exe: § What follows a lay, 1 (0x494729) — no wait: the turn goes on.
    expect(one.game.timeLeft).toBeGreaterThan(50)
    expect(one.menuShut()).toBe(false)
    for (let at = 0; at < 60; at++) one.step()
    expect(one.laid(), 'none by itself').toBe(1)

    const before = one.game.timeLeft
    fire(one)
    // exe: 0x47B378..0x47B39B — the second to go down empties the hand at once,
    // at the clip's ninth frame, the clip still running.
    one.until('the second down', () => one.laid() === 2, 5)
    expect(one.pig.holding).toBeNull()
    expect(one.engine.battle.situation().locked).toBe(true)
    expect(one.game.timeLeft, 'not cut yet').toBeGreaterThan(before - 1)
    // exe: 0x4945C9..0x494627 — the clip's end sets the clock and shuts the menu.
    one.until('handed back', () => !one.engine.battle.situation().locked, 5)
    freshFour(one, 'from the clip\'s end')
    expect(one.menuShut()).toBe(true)
    expect(amountOf(one.pig.carrying, skill)).toBe(1)
    // exe: 0x490137 → 0x49015A — and their end is the turn's.
    one.until('the next turn', () => one.game.currentPig !== one.pig)
    expect(one.laid()).toBe(2)
    expect(one.told('clockRanOut')).toBe(1)
  })
}

test('R1 WHEN the pig\'s last mine is its first of the turn THEN its hands come down at the clip\'s end and the turn goes on', { tag: '@nodata' }, () => {
  const one = scene(MINE, 1)
  fire(one)
  one.until('the mine down', () => one.laid() === 1, 5)
  // exe: 0x46E764 — the holster is the clip's end's, not the ninth frame's.
  expect(one.pig.holding).toBe(MINE)
  one.until('handed back', () => !one.engine.battle.situation().locked, 5)
  expect(one.pig.holding).toBeNull()
  expect(one.told('holstered')).toBe(1)
  expect(one.game.timeLeft).toBeGreaterThan(50)
  expect(one.menuShut()).toBe(false)
})

test('R3 WHEN the first mine is laid late and another is in hand THEN a second goes down by itself, and the four seconds count from its end', { tag: '@nodata' }, () => {
  const one = scene(MINE, 3)
  one.game.hurryTurn(3)
  lay(one)
  freshFour(one, 'handed back')
  expect(one.pig.holding).toBe(MINE)
  one.step()
  // exe: § Case 3 with another mine (0x493B57 → 0x493B93) — on the step after the
  // pig is handed back, FIRE up, the gesture begins again…
  expect(one.engine.battle.situation().locked, 'laying again').toBe(true)
  // exe: 0x469501..0x46950B — …with the close view of the laying…
  expect(one.engine.battle.view().pressing).toBe(true)
  // exe: 0x493B4E — …and the clock runs through it: its charge is nought.
  const began = one.game.timeLeft
  for (let at = 0; at < 12; at++) one.step()
  expect(one.laid()).toBe(1)
  expect(began - one.game.timeLeft).toBeCloseTo(12 * STEP_SECONDS, 5)
  one.until('handed back', () => !one.engine.battle.situation().locked, 5)
  expect(one.laid()).toBe(2)
  expect(one.pig.holding).toBeNull()
  freshFour(one, 'afresh')
  expect(one.menuShut()).toBe(true)
  expect(one.game.currentPig.position).toMatchObject({ x: 0, z: 0 })
  let spent = 0
  one.until('the next turn\'s beat', () => {
    if (one.game.timeLeft <= 0) return true
    spent += STEP_SECONDS
    return false
  })
  expect(spent).toBeCloseTo(FOUR, 1)
  one.until('the next turn', () => one.game.currentPig !== one.pig)
  // exe: 0x47B374 — the count is two at the second, so there is no third.
  expect(one.laid()).toBe(2)
  expect(amountOf(one.pig.carrying, MINE)).toBe(1)
})

test('R3 WHEN the late first mine is the last THEN the hands come down and the four seconds begin', { tag: '@nodata' }, () => {
  const one = scene(MINE, 1)
  one.game.hurryTurn(3)
  lay(one)
  // exe: § Case 3 without another mine (0x46E40D, 0x46E764).
  freshFour(one, 'handed back')
  expect(one.pig.holding).toBeNull()
  expect(one.told('holstered')).toBe(1)
  one.until('the next turn', () => one.game.currentPig !== one.pig)
  expect(one.laid()).toBe(1)
})

test('R3 WHEN the mine is put away on the step it would go down by itself THEN it does not', { tag: '@nodata' }, () => {
  const one = scene(MINE, 3)
  one.game.hurryTurn(3)
  lay(one)
  // exe: 0x4936D1..0x49372B — the one way out: the put-away is read first.
  one.engine.battle.action(ActionPress.PutAway)
  one.step()
  expect(one.pig.holding).toBeNull()
  one.until('the next turn', () => one.game.currentPig !== one.pig)
  expect(one.laid()).toBe(1)
})

test('R3 WHEN four seconds are left to the hundredth THEN the wait is forced, and a hundredth more leaves the turn its clock', { tag: '@nodata' }, () => {
  for (const [left, owed] of [
    // exe: 0x494311..0x494313 — the time gone at or past the length less 400.
    [4, true],
    [4.01, false]
  ] as const) {
    const game = new Game({ players: [{ name: 'A', pigNames: ['one'] }], spawns: [{ x: 0, z: 0, heading: 0 }] })
    game.hurryTurn(left)
    const state = createState(game, terrain(() => 0), () => false)
    layMine({ game, state } as unknown as BattleCore)
    expect(state.mineLay, `${left}`).toEqual({ owed })
  }
})

/** The clock gone inside the first mine's clip, the second laid by itself, and the
 * pig handed back on its four seconds. */
const lateFour = (ground: Ground = {}): Scene => {
  const one = scene(MINE, 3, ground)
  one.game.hurryTurn(0.3)
  lay(one)
  expect(one.told('clockRanOut'), 'the clock went in the clip').toBe(1)
  one.step()
  one.until('the second laid', () => !one.engine.battle.situation().locked, 5)
  // exe: § The run-out inside the gesture — the same as a late first mine.
  expect(one.laid()).toBe(2)
  freshFour(one, 'afresh')
  return one
}

/** The wait at the turn's end begins with time still on the clock, and the turn
 * passes: with no second sound. */
const endsNow = (one: Scene): void => {
  one.until('the wait at the turn\'s end', () => one.engine.battle.view().walkAway !== null, 1.5)
  expect(one.game.currentPig).toBe(one.pig)
  expect(one.game.timeLeft).toBeGreaterThan(0)
  one.until('the next turn', () => one.game.currentPig !== one.pig)
  expect(one.told('clockRanOut')).toBe(1)
}

/** Jump, and to the step the pig is on the ground again. */
const jump = (one: Scene): void => {
  one.engine.battle.jump()
  one.until('off the ground', () => one.engine.battle.view().loco.airborne !== null, 2)
  one.until('landed', () => one.engine.battle.view().loco.airborne === null, 3)
}

test('R4 WHEN the clock ran out in the gesture THEN a second mine goes down all the same, and a jump in the four seconds ends the turn as it lands', { tag: '@nodata' }, () => {
  const one = lateFour()
  jump(one)
  // exe: 0x4901E3, 0x494641 — the flags the run-out left send the jump's end to
  // the wait at the turn's end, with time still on the clock.
  expect(one.game.timeLeft).toBeGreaterThan(1.5)
  expect(one.engine.battle.situation().locked).toBe(true)
  endsNow(one)
})

test('R4 WHEN the jump is asked for on a run THEN it ends the turn as it lands, once', { tag: '@nodata' }, () => {
  const one = lateFour()
  one.engine.battle.setIntent(1, 0, true)
  one.step()
  jump(one)
  // exe: movement/jump.md § The launch — the step first, so it came down further on.
  expect(one.pig.position.z).toBeGreaterThan(300)
  expect(one.engine.battle.situation().locked).toBe(true)
  one.engine.battle.setIntent(0, 0, false)
  endsNow(one)
  const next = one.game.currentPig
  for (let at = 0; at < 60; at++) one.step()
  expect(one.game.currentPig, 'one end, one turn').toBe(next)
})

/** A jump asked for on a step that ends in the water, and to that step's end. */
const jumpIntoTheWater = (one: Scene): void => {
  one.engine.battle.setIntent(1, 0, true)
  one.engine.battle.jump()
  one.until('over the shore', () => one.pig.position.z > SHORE, 0.2)
  one.step()
  one.engine.battle.setIntent(0, 0, false)
}

test('R4 WHEN the step of the jump ends in the water THEN there is no jump, and the turn ends all the same, once', { tag: '@nodata' }, () => {
  const one = lateFour({ shore: true })
  jumpIntoTheWater(one)
  // exe: 0x492BA2, 0x46BCCF, 0x4951DB → 0x494641 — the press alone put mode 11, nothing in
  // the step or the splash holds it, and the flags the run-out left send its end to mode 13.
  expect(one.engine.battle.view().loco.airborne).toBeNull()
  expect(one.engine.battle.view().loco.swimming).toBe(true)
  expect(one.engine.battle.situation().locked).toBe(true)
  expect(one.game.timeLeft).toBeGreaterThan(3)
  endsNow(one)
  const next = one.game.currentPig
  for (let at = 0; at < 60; at++) one.step()
  expect(one.game.currentPig, 'one end, one turn').toBe(next)
})

test('R4 WHEN the step of the jump ends in the water and the clock did not run out in the gesture THEN the pig swims on', { tag: '@nodata' }, () => {
  const one = scene(MINE, 1, { shore: true })
  one.game.hurryTurn(3)
  lay(one)
  expect(one.told('clockRanOut')).toBe(0)
  jumpIntoTheWater(one)
  // exe: with both flags down the same end is 0x494729.
  expect(one.engine.battle.view().loco.swimming).toBe(true)
  for (let at = 0; at < 25; at++) one.step()
  stillItsOwn(one)
  endsWithTheFour(one)
})

/** The door button, and to the step the pig is inside the shelter. */
const goIn = (one: Scene): void => {
  one.engine.battle.action(ActionPress.DoorOrPutAway)
  one.until('inside', () => one.engine.indoors.inside(one.pig) !== null, 3)
}

/** The turn is the pig's, and nothing waits for its end. */
const stillItsOwn = (one: Scene): void => {
  expect(one.game.currentPig).toBe(one.pig)
  expect(one.engine.battle.view().walkAway).toBeNull()
  expect(one.engine.battle.situation().locked).toBe(false)
  expect(one.game.timeLeft).toBeGreaterThan(0)
}

/** …and ends when the four seconds do, the run-out heard once in all. */
const endsWithTheFour = (one: Scene): void => {
  one.until('the wait at the turn\'s end', () => one.engine.battle.view().walkAway !== null, FOUR)
  expect(one.game.timeLeft).toBeLessThanOrEqual(0)
  one.until('the next turn', () => one.game.currentPig !== one.pig)
  // exe: 0x48FFFF — the sound's own flag, which the door leaves up.
  expect(one.told('clockRanOut')).toBe(1)
}

test('R4 WHEN a door is taken in them instead THEN the pig is inside with the time left, and the turn ends when the four seconds do', { tag: '@nodata' }, () => {
  const one = lateFour({ objects: [SHELTER] })
  goIn(one)
  // exe: turns/run-away-modes.md § The door button, 0x4935E5, 0x49432E..0x494340 —
  // the door's own record lowers both flags, and its clip's end is 0x494729.
  expect(one.game.timeLeft).toBeGreaterThan(1.5)
  for (let at = 0; at < 25; at++) one.step()
  stillItsOwn(one)
  endsWithTheFour(one)
})

test('R4 WHEN the pig comes out again and jumps THEN both give it back, and the turn ends when the four seconds do', { tag: '@nodata' }, () => {
  const one = lateFour({ objects: [SHELTER] })
  goIn(one)
  one.step()
  one.engine.battle.action(ActionPress.DoorOrPutAway)
  one.step()
  expect(one.engine.indoors.inside(one.pig), 'on the way out').toBeNull()
  one.until('handed back outside', () => !one.engine.battle.situation().locked, 3)
  stillItsOwn(one)
  // exe: 0x492BA2, 0x494729 — the flags are down by now, a jump's end too is the pig's.
  jump(one)
  one.step()
  stillItsOwn(one)
  endsWithTheFour(one)
})

test('R4 WHEN the four seconds run out in the climb THEN the turn ends with it', { tag: '@nodata' }, () => {
  const one = lateFour({ objects: [SHELTER] })
  one.game.hurryTurn(0.2)
  goIn(one)
  // exe: turns/run-away-modes.md § The door button, 0x490105, 0x4901E3 — put off to
  // the climb's end, and mode 13 from there (0x494641).
  expect(one.game.currentPig).toBe(one.pig)
  expect(one.game.timeLeft).toBeLessThanOrEqual(0)
  one.until('the wait at the turn\'s end', () => one.engine.battle.view().walkAway !== null, 1.5)
  one.until('the next turn', () => one.game.currentPig !== one.pig)
  expect(one.told('clockRanOut')).toBe(1)
})

test('R4 WHEN the clock did not run out in the gesture THEN a jump gives the pig back', { tag: '@nodata' }, () => {
  const one = scene(MINE, 1)
  one.game.hurryTurn(3)
  lay(one)
  expect(one.told('clockRanOut')).toBe(0)
  jump(one)
  // exe: § The run-out inside the gesture — with both flags down, 0x494729.
  one.step()
  expect(one.engine.battle.situation().locked).toBe(false)
  one.until('their end', () => one.told('clockRanOut') === 1)
  one.until('the next turn', () => one.game.currentPig !== one.pig)
})
