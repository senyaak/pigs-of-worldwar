// A whole headless battle of two sides, one sapper each, far apart on flat ground:
// the turn a planted charge ends and the one after it, played by the engine itself.

import type { TerrainTile } from '../src/lib/formats/pmg'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { SKILL } from '../src/lib/game/skills'
import { terrain, terrainBlocks } from './fixture'

/** The SAPPER, whose kit holds 37 TNT (lib/game/kits.ts). */
const SAPPER = 5
/** Every clip as long as the laying clip, 77. exe: weapons/fire/press-camera.md
 * § How long it lasts — 28 frames. */
const CLIP_FRAMES = 28
/** A minute of steps: a turn that lasts it never ends. */
export const CAP = 60 / STEP_SECONDS

export interface TwoSappers {
  game: Game
  engine: Engine
  heard: BattleEvent[]
  /** The pig of the first side, whose turn is running. */
  able: Pig
}

/** Both sides played by hand, the first one's turn running, on ground whose
 * tiles are `tile`. */
export const twoSappers = (tile: (x: number, z: number) => Partial<TerrainTile> = () => ({})): TwoSappers => {
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE'] },
      { name: 'THEIRS', pigNames: ['CHARLIE'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, pigClass: SAPPER },
      { x: -8192, z: -8192, heading: 0, pigClass: SAPPER }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, tile),
      terrainArt: [],
      objects: [],
      clips: Array.from({ length: 128 }, () => ({ frameCount: CLIP_FRAMES, rotations: new Float32Array(CLIP_FRAMES * 15 * 3) })),
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat, tile)
  })
  engine.update(STEP_SECONDS)
  return { game, engine, heard, able: game.players[0].pigs[0] }
}

/** `skill` taken in hand and FIRE pressed: for a laid one, the step the laying
 * clip starts on. */
export const pressFire = ({ engine, able }: TwoSappers, skill: number): void => {
  able.holding = skill
  for (let at = 0; !engine.battle.view().mayAct; at++) {
    if (at > CAP) throw new Error(`the pig never may act with ${skill} in hand`)
    engine.update(STEP_SECONDS)
  }
  engine.battle.setFiring(true, true)
  engine.update(STEP_SECONDS)
  engine.battle.setFiring(false, false)
}

/** TNT taken in hand and FIRE pressed. */
export const plantTnt = (one: TwoSappers): void => pressFire(one, SKILL.TNT)
