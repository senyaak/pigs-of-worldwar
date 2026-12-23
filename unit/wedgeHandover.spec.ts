// PHASE 002 (domain) — a pig's wedge count is kept across a turn's handover
// (#1095), in a whole headless engine on fixture ground.
//
// exe: movement/walls.md (the disasm repo) § Wedged in a wall and § What 250
// needs — the count `[pig+0x388]` is the pig's own field, every writer of it is
// listed there, and none is the turn's: so frames counted while the pig stood by
// go on in its own turn, and the other way round. It is thrown out past 25
// (`cmp eax,19h ; jle`, 0x46D8A9; the throw 0x46D8B9..0x46D901,
// movement/body-position-writers.md).

import { expect, test } from '@playwright/test'

import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { TILE_WALL } from '../src/lib/formats/pmg'
import type { TerrainTile } from '../src/lib/formats/pmg'
import type { Bone } from '../src/lib/formats/hir'
import { terrain, terrainBlocks } from './fixture'

const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: 20,
  rotations: new Float32Array(20 * 15 * 3)
}))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))

/** The middle of a wall, flat as everything else here, and half its width: one the
 * throw out of it clears. On a wide flat one a pig down at 57 a frame is kept bouncing
 * by the kick and a frame's whole pull (0x471247, 0x4166A0). */
const WALL = 6000
const WALL_HALF = 512
/** The engine steps a sixtieth and an exe frame is 2.4 of those steps
 * (docs/facts/time.md): the 26th frame, the first past 25, is the 63rd step. */
const THROWN_ON = 63
/** Twelve whole frames: well under 25. */
const TWELVE_FRAMES = 30

interface Scene {
  game: Game
  engine: Engine
  first: Pig
  second: Pig
  step: (count?: number) => void
  /** Whether `pig` has been thrown out of the wall: off the ground by now. */
  thrown: (pig: Pig) => boolean
  /** One step, the turn's clock running out on it: the beat that ends a turn is
   * on, and holds until `cutTurnBeat`. */
  runOut: () => void
}

/** Two pigs on open ground, the first one's turn begun. */
const scene = (): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['first'] },
      { name: 'B', pigNames: ['second'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, body: NO_BODY },
      { x: -6000, z: -6000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const flat = (): number => 0
  const ground = (x: number, z: number): Partial<TerrainTile> =>
    Math.abs(x - WALL) < WALL_HALF && Math.abs(z) < WALL_HALF ? { type: TILE_WALL } : {}
  const bus = createBus()
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, ground),
      terrainArt: [],
      objects: [],
      clips: CLIPS,
      skeleton: SKELETON,
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat, ground),
    computer: () => false
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  const [first] = game.players[0].pigs
  const [second] = game.players[1].pigs
  return {
    game,
    engine,
    first,
    second,
    step,
    thrown: (pig) => engine.battle.aloft(pig),
    runOut: () => {
      game.hurryTurn(STEP_SECONDS / 2)
      step()
    }
  }
}

/** What a blast or a throw comes to: the pig stood in the wall. */
const intoTheWall = (pig: Pig): void => {
  pig.position = { x: WALL, y: 0, z: 0 }
}

test('R1 #1095 WHEN a pig wedged as a bystander becomes the acting pig THEN it is thrown out 25 frames from where it was first wedged', { tag: '@nodata' }, () => {
  const one = scene()
  one.runOut()
  intoTheWall(one.second)
  one.step(TWELVE_FRAMES)
  expect(one.game.currentPig, 'still the first side’s turn').toBe(one.first)
  one.engine.battle.cutTurnBeat()
  expect(one.game.currentPig, 'the turn never came').toBe(one.second)
  // exe: movement/walls.md — no writer of `[pig+0x388]` is the turn's.
  expect(one.engine.battle.view().loco.wedgedFrames).toBe(12)
  // …and the pig update counts on through START OF TURN, whose card is up: the
  // world step 0x4A8930 runs every update in every mode (0x4A8982).
  expect(one.game.starting).toBe(true)
  one.step(THROWN_ON - TWELVE_FRAMES - 1)
  // exe: 0x46D8A9 — 25 is not past 25.
  expect(one.thrown(one.second), 'thrown out on its 25th frame').toBe(false)
  one.step()
  expect(one.thrown(one.second), 'not thrown out on its 26th frame').toBe(true)
  // exe: 0x46FC92 — the throw puts the count back to 1.
  expect(one.engine.battle.view().loco.wedgedFrames).toBe(1)
  // …and it flies on and lands through the card.
  for (let k = 0; one.thrown(one.second); k++) {
    if (k > 600) throw new Error('it hangs in the air')
    one.step()
  }
  expect(one.second.position.x, 'never left the spot').not.toBe(WALL)
})

test('R1 #1095 WHEN the card is cut short THEN the count goes on in the driven turn', { tag: '@nodata' }, () => {
  const one = scene()
  one.runOut()
  intoTheWall(one.second)
  one.step(TWELVE_FRAMES)
  one.engine.battle.cutTurnBeat()
  one.game.cutTurnStart()
  one.step(THROWN_ON - TWELVE_FRAMES - 1)
  expect(one.thrown(one.second), 'thrown out on its 25th frame').toBe(false)
  one.step()
  // exe: movement/walls.md, 0x46D8A9..0x46D901 — the 26th frame in the wall.
  expect(one.thrown(one.second), 'not thrown out on its 26th frame').toBe(true)
})

test('#1095 the pig whose turn is over goes on from the count it had', { tag: '@nodata' }, () => {
  const one = scene()
  one.engine.battle.warp(WALL, 0, 0)
  one.step(TWELVE_FRAMES)
  expect(one.engine.battle.view().loco.wedgedFrames).toBe(12)
  // The clock's last step is its own turn's end, and walks it nowhere.
  one.runOut()
  one.engine.battle.cutTurnBeat()
  expect(one.game.currentPig).toBe(one.second)
  one.step(THROWN_ON - TWELVE_FRAMES - 1)
  expect(one.thrown(one.first), 'thrown out on its 25th frame').toBe(false)
  one.step()
  // exe: movement/walls.md, 0x46D8A9..0x46D901 — the same field, whoever acts.
  expect(one.thrown(one.first), 'not thrown out on its 26th frame').toBe(true)
})

test('UNCHANGED #1095: a pig first wedged in its own turn is thrown out on the 26th frame of it', { tag: '@nodata' }, () => {
  const one = scene()
  one.engine.battle.warp(WALL, 0, 0)
  one.step(THROWN_ON - 1)
  // exe: movement/walls.md, 0x46D8A9.
  expect(one.thrown(one.first), 'thrown out on its 25th frame').toBe(false)
  one.step()
  expect(one.thrown(one.first), 'not thrown out on its 26th frame').toBe(true)
})
