// PHASE 002 (domain) — the player's FIRE cuts every canopy in the air, on
// every side, whichever side's turn it is; the computer never cuts one (#603).
// Pure: a headless engine on fixture ground, and the control table.
//
// `[exe]`:
// - `parachute/notes.md` § The player can cut the canopy: the two cut sites,
//   mode 1 START OF GAME and mode 4 START OF TURN, gated on `[game+0x535]`
//   (0x490BD9, 0x491119), read a fresh FIRE (bit 0x20) and walk the whole
//   pig list with no test of team or kind (0x490C14..0x490C2D,
//   0x491154..0x49116D), cutting each canopy that is up (0x4678F0).
// - `parachute/cut-inputs.md` § 1 and § 2: while the computer acts the
//   player's word is gathered into `[game+0x450]` (0x4902FC..0x490325),
//   which the cut tests too (0x490BFA..0x490C12, 0x49113A..0x491152), and the
//   charge that alone stops that gathering (0x4902F0) is never building in
//   modes 1 and 4; the computer's own word there is 0 or 0x2000, never FIRE
//   (0x4415D0..0x4415E5).

import { test, expect } from '@playwright/test'

import { machineTurnVerb, verbOf } from '../src/lib/game/controls'
import type { ControlMode } from '../src/lib/game/controls'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { PigSpawn } from '../src/lib/game/game'
import { DropLift } from '../src/lib/game/parachute'
import { ACTIONS } from '../src/renderer/src/input/actions'
import { terrain, terrainBlocks } from './fixture'

/** Every control set (lib/game/controls.ts `ControlMode`). */
const MODES: ControlMode[] = [
  'ending',
  'dropping',
  'missing',
  'watching',
  'starting',
  'selecting',
  'battle',
  'sights',
  'throwView',
  'charging',
  'steering',
  'armed',
  'looking',
  'inventory',
  'locked'
]

/**
 * A headless engine over `spawns` for sides A (one pig) and B (the rest),
 * flat ground at nought, the level's opening drop on, and the machine
 * playing the sides `computer` names. Not stepped yet.
 */
function rig(spawns: PigSpawn[], computer: (side: number) => boolean): { game: Game; engine: Engine } {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['a'] },
      { name: 'B', pigNames: spawns.slice(1).map((_, at) => `b${at}`) }
    ],
    spawns
  })
  const flat = (): number => 0
  const none = (): Record<string, never> => ({})
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, none),
      terrainArt: [],
      objects: [],
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: true
    },
    bus: createBus(),
    onChanged: () => {},
    query: terrain(flat, none),
    computer
  })
  return { game, engine }
}

/** Who is coming down, and whether each still has its canopy. */
const canopies = (engine: Engine): Record<string, boolean> =>
  Object.fromEntries(engine.dropIn.state().pigs.map((pig) => [pig.name, pig.canopy]))

test('R1: one FIRE in the opening drop cuts every canopy, the player\'s and the computer\'s, on the same frame', { tag: '@nodata' }, () => {
  // Our pig from the loader's pass, theirs from the constructor's arm
  // (lib/game/parachute.ts `DropLift`); the player's side acts first.
  const { engine } = rig(
    [
      { x: 0, z: 0, drop: DropLift.Pass },
      { x: 2048, z: 0, drop: DropLift.Built },
      { x: 4096, z: 0, drop: DropLift.Built }
    ],
    (side) => side === 1
  )
  engine.update(STEP_SECONDS)
  expect(canopies(engine)).toEqual({ a: true, b0: true, b1: true })
  // exe: 0x490C14..0x490C2D — one fresh FIRE walks the whole pig list, no
  // test of side: every canopy up goes at once.
  engine.battle.cutCanopies()
  engine.update(STEP_SECONDS)
  expect(canopies(engine)).toEqual({ a: false, b0: false, b1: false })
})

test('R1: on MEDIX\'s shape, the player standing and two computer pigs coming down, the player\'s FIRE cuts theirs', { tag: '@nodata' }, () => {
  // measured: parachute/ai-drop.py — MEDIX drops records 26 and 27, the
  // computer's, and none of the player's.
  const { engine } = rig(
    [
      { x: 0, z: 0 },
      { x: 2048, z: 0, drop: DropLift.Built },
      { x: 4096, z: 0, drop: DropLift.Built }
    ],
    (side) => side === 1
  )
  engine.update(STEP_SECONDS)
  expect(engine.battle.situation().computerTurn).toBe(false)
  expect(canopies(engine)).toEqual({ b0: true, b1: true })
  // exe: parachute/notes.md § When the flag is up — `StartGame` finds one of
  // the two (0x496965..0x4969A0) and the mode-1 cut takes both.
  engine.battle.cutCanopies()
  engine.update(STEP_SECONDS)
  expect(canopies(engine)).toEqual({ b0: false, b1: false })
})

test('R1: with the machine acting first, the opening\'s canopies stay up until the player presses, then all go', { tag: '@nodata' }, () => {
  const { engine } = rig(
    [
      { x: 0, z: 0, drop: DropLift.Built },
      { x: 2048, z: 0, drop: DropLift.Built },
      { x: 4096, z: 0, drop: DropLift.Built }
    ],
    (side) => side === 0
  )
  engine.update(STEP_SECONDS)
  expect(engine.battle.situation()).toMatchObject({ computerTurn: true, dropping: true })
  // exe: 0x4415D0..0x4415E5 — the computer answers 0 or 0x2000 in mode 1,
  // never FIRE: nothing it does cuts a canopy.
  for (let step = 0; step < 25; step++) engine.update(STEP_SECONDS)
  expect(canopies(engine)).toEqual({ a: true, b0: true, b1: true })
  // exe: 0x4902FC..0x490325, 0x490BFA..0x490C12 — the player's word, read
  // while the computer acts, cuts them all.
  engine.battle.cutCanopies()
  engine.update(STEP_SECONDS)
  expect(canopies(engine)).toEqual({ a: false, b0: false, b1: false })
})

test('R2: pigs arriving at the top of the computer\'s turn come down under their canopies unless the player presses', { tag: '@nodata' }, () => {
  // Two of B's pigs off the field, coming in on the first handover — so at
  // the top of B's turn, which the machine plays.
  const spawns: PigSpawn[] = [
    { x: 0, z: 0 },
    { x: 2048, z: 0 },
    { x: 4096, z: 4096, offField: { arrives: 1 } },
    { x: -4096, z: 4096, offField: { arrives: 1 } }
  ]
  const { game, engine } = rig(spawns, (side) => side === 1)
  engine.update(STEP_SECONDS)
  game.cutTurnStart()
  game.hurryTurn(STEP_SECONDS / 2)
  engine.update(STEP_SECONDS)
  engine.battle.cutTurnBeat()
  engine.update(STEP_SECONDS)
  expect(game.currentPlayer).toBe(game.players[1])
  expect(engine.battle.situation()).toMatchObject({ computerTurn: true, dropping: true })
  expect(canopies(engine)).toEqual({ b1: true, b2: true })
  // exe: 0x4415D0..0x4415E5 — no FIRE from the computer in mode 4 either:
  // left alone, both stay under their canopies all the way down.
  let steps = 0
  while (engine.dropIn.running() && steps < 2000) {
    for (const canopy of Object.values(canopies(engine))) expect(canopy).toBe(true)
    engine.update(STEP_SECONDS)
    steps++
  }
  expect(engine.dropIn.running(), 'both are down').toBe(false)
})

test('R2: the player\'s FIRE at the top of the computer\'s turn cuts every arriving canopy', { tag: '@nodata' }, () => {
  const spawns: PigSpawn[] = [
    { x: 0, z: 0 },
    { x: 2048, z: 0 },
    { x: 4096, z: 4096, offField: { arrives: 1 } },
    { x: -4096, z: 4096, offField: { arrives: 1 } }
  ]
  const { game, engine } = rig(spawns, (side) => side === 1)
  engine.update(STEP_SECONDS)
  game.cutTurnStart()
  game.hurryTurn(STEP_SECONDS / 2)
  engine.update(STEP_SECONDS)
  engine.battle.cutTurnBeat()
  engine.update(STEP_SECONDS)
  expect(engine.battle.situation()).toMatchObject({ computerTurn: true, dropping: true })
  expect(canopies(engine)).toEqual({ b1: true, b2: true })
  // exe: 0x49113A..0x491152 tests the player's word `[game+0x450]` for a
  // fresh FIRE, and 0x491154..0x49116D walks the whole pig list.
  engine.battle.cutCanopies()
  engine.update(STEP_SECONDS)
  expect(canopies(engine)).toEqual({ b1: false, b2: false })
})

test('R1, R2: on the machine\'s turn the player\'s one key that still answers is FIRE, the canopy cut, while something comes down', { tag: '@nodata' }, () => {
  // exe: parachute/cut-inputs.md § 1 and § 2 — the player's word reaches
  // the cut of mode 1 and mode 4 while the computer acts (0x4902F0,
  // 0x4902FC..0x490325; 0x490BFA..0x490C12, 0x49113A..0x491152). The cut key
  // is FIRE // SELECT, bit 0x20, the one the drop's own set answers
  // (lib/game/controls.ts `verbOf`).
  expect(machineTurnVerb('dropping', 'fire')).toBe('cutChute')
  expect(machineTurnVerb('dropping', 'fire')).toBe(verbOf('dropping', 'fire'))
  for (const action of ACTIONS) {
    if (action === 'fire') continue
    expect(machineTurnVerb('dropping', action), action).toBe(null)
  }
  // Everything else on the machine's turn stays the machine's: no set but the
  // drop's lets a press of the player's through.
  for (const mode of MODES) {
    if (mode === 'dropping') continue
    for (const action of ACTIONS) expect(machineTurnVerb(mode, action), `${mode} ${action}`).toBe(null)
  }
})
