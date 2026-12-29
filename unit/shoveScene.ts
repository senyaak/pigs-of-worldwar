// A small battle for the specs of the hold at a turn's end (lib/game/battle/dropAndShove.ts):
// a whole headless engine on flat fixture ground, two pigs on one side and one on the other, each
// put where the spec wants it.

import { expect } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { TILE_MINE } from '../src/lib/formats/pmg'
import { NO_BODY } from '../src/lib/game/body'
import { INOUT_CLIP } from '../src/lib/game/buildings'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { ANIM } from '../src/lib/game/locomotion'
import { terrain, terrainBlocks } from './fixture'

const BONE_FLOATS = 15 * 3
const clipOf = (frameCount: number): ClipFrames => ({ frameCount, rotations: new Float32Array(frameCount * BONE_FLOATS) })
/** The doorway's clip 7 is 54 frames, the get-up's 11 (`anim/moment-sounds.md`). */
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, (_, index) =>
  clipOf(index === INOUT_CLIP ? 54 : index === ANIM.LAND ? 11 : 20)
)

export const BUILDING = 1
export const CRATE = 2
/** A thing with its middle at (x, 0, z), standing on the flat ground. */
export const thing = (id: number, name: string, x: number, size: { x: number; y: number; z: number }): MapObject =>
  ({
    id,
    name,
    x,
    y: size.y / 2,
    z: 0,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: size,
    contents: null,
    fields: new Int16Array(31)
  }) as unknown as MapObject
export const mount = (name: string): MapObject => thing(BUILDING, name, 0, { x: 640, y: 352, z: 640 })
/** A crate with nothing in it: a wall like any other prop. */
export const crate = thing(CRATE, 'CRATE4', 4000, { x: 256, y: 256, z: 256 })

export interface Scene {
  game: Game
  engine: Engine
  acting: Pig
  friend: Pig
  enemy: Pig
  heard: BattleEvent[]
  emit: (event: BattleEvent) => void
  step: (count?: number) => void
  until: (what: string, done: () => boolean, limit?: number) => void
  /** The clock run out, up to the frame the turn's end has begun. */
  endTurn: () => void
}

/** `tileType` is the ground's everywhere; `computer`, whether a side is the machine's. */
export const scene = ({
  objects = [crate],
  mined = false,
  tileType = 0,
  computer = () => false
}: {
  objects?: MapObject[]
  mined?: boolean
  tileType?: number
  computer?: (side: number) => boolean
} = {}): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting', 'friend'] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [
      { x: 600, z: 0, heading: -Math.PI / 2, body: NO_BODY },
      { x: 0, z: 3000, heading: 0, body: NO_BODY },
      { x: 0, z: -3000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const [acting, friend] = game.players[0].pigs
  const [enemy] = game.players[1].pigs
  const flat = (): number => 0
  const tiles = (x: number, z: number): { type?: number } => ({
    type: mined && x === 0 && z === 0 ? TILE_MINE : tileType
  })
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, tiles),
      terrainArt: [],
      objects,
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat, tiles),
    computer
  })
  const step = (count = 1): void => {
    for (let at = 0; at < count; at++) engine.update(STEP_SECONDS)
  }
  const until = (what: string, done: () => boolean, limit = 3000): void => {
    for (let at = 0; at < limit && !done(); at++) step()
    expect(done(), what).toBe(true)
  }
  step(2)
  return {
    game,
    engine,
    acting,
    friend,
    enemy,
    heard,
    emit: bus.emit,
    step,
    until,
    endTurn: () => {
      game.hurryTurn(STEP_SECONDS)
      step(3)
    }
  }
}

export const put = (pig: Pig, x: number, y: number, z: number): void => {
  pig.position = { x, y, z }
}
export const flings = (heard: readonly BattleEvent[], pig: Pig): Extract<BattleEvent, { kind: 'flung' }>[] =>
  heard.flatMap((event) => (event.kind === 'flung' && event.pig === pig.id ? [event] : []))
export const squeals = (heard: readonly BattleEvent[]): Extract<BattleEvent, { kind: 'pressedOut' }>[] =>
  heard.flatMap((event) => (event.kind === 'pressedOut' ? [event] : []))
