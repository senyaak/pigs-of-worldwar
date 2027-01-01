// THE SERGEANT'S BATTLE: three pigs a side on flat ground, headless, for the specs
// that play whole turns and hear what he says at their ends (unit/sargeCounts.spec.ts,
// unit/waterHurt.spec.ts). No installation.

import { expect } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { GIB_BELOW, hurtPig } from '../src/lib/game/health'
import { sargeFile } from '../src/lib/game/sergeant'
import { TerrainQuery } from '../src/lib/game/terrain'
import { buildWaterMask } from '../src/lib/game/watermask'
import { terrainBlocks } from './fixture'

const CLIPS = Array.from({ length: 128 }, () => ({ frameCount: 25, rotations: new Float32Array(25 * 15 * 3) }))

/** The seeds each case is played over: twelve, so a one in four cannot pass for a
 * certainty nor a certainty for a one in four. */
export const SEEDS = Array.from({ length: 12 }, (_, n) => n + 1)

/** The poison's bite (exe: 0x470413, `TakeDamage(0x500, 3)`). */
export const BITE = 10

/** What a battle here may have beside its two sides. */
interface Options {
  selectPig?: boolean
  /** The pond's tiles, open water; none without it. */
  pond?: boolean
  /** The other side is the computer's. */
  computer?: boolean
  /** What stands on the ground; nothing without it. */
  objects?: MapObject[]
  /** The points each of the other side's pigs has; 50 without it. */
  theirHealth?: number
}

/** The middle of the pond, clear of every pig's spot. */
export const POND = { x: 3072, y: 0, z: 6144 }

/** How far its water reaches on every side of that: two tiles. */
export const POND_REACH = 1024

/** One way of the two, asked of a tile's low corner. */
const reached = (at: number, middle: number): boolean =>
  at >= middle - POND_REACH && at < middle + POND_REACH

const inPond = (x: number, z: number): boolean => reached(x, POND.x) && reached(z, POND.z)

/** Open water: type 4 under the water bit, its texture all water. */
const OPEN_WATER = { type: 0x24, texture: 1 }

/** Two textures' art, by index: the ground's, no water in it, and all water
 * (lib/game/watermask.ts). */
const art = (water: boolean) => ({
  width: 2,
  height: 2,
  rgba: new Uint8Array(2 * 2 * 4),
  palette: Uint16Array.from([water ? 0x8000 | 0x1234 : 0x1234]),
  indices: Uint8Array.from([0, 0, 0, 0])
})

export interface Field {
  game: Game
  engine: Engine
  bus: BattleBus
  heard: BattleEvent[]
  ours: Pig[]
  theirs: Pig[]
  until: (what: string, done: () => boolean) => void
}

/** Three pigs a side, each side alone in its corner and every pig out of the
 * others' reach: ours British and first to play, theirs French, their first turn on
 * their second pig (docs/facts/turns.md, 0x499370). Every pig on 50 points, theirs on
 * `theirHealth`. */
export const field = (
  players: number,
  seed: number,
  { selectPig = false, pond = false, computer = false, objects = [], theirHealth = 50 }: Options = {}
): Field => {
  const game = new Game(
    {
      players: [
        { name: 'OURS', pigNames: ['ABLE', 'BAKER', 'EASY'], nation: 0 },
        { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG', 'FOX'], nation: 1 }
      ],
      spawns: [-6144, 6144].flatMap((z) => [-6144, 0, 6144].map((x) => ({ x, y: 0, z, heading: 0, body: NO_BODY }))),
      selectPig
    },
    players
  )
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const blocks = terrainBlocks(
    () => 0,
    (x, z) => (pond && inPond(x, z) ? OPEN_WATER : {})
  )
  const engine = createEngine({
    world: { game, blocks, terrainArt: [], objects, clips: CLIPS, skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    seed,
    computer: (side) => computer && side === 1,
    onChanged: () => {},
    query: new TerrainQuery(blocks, buildWaterMask(blocks, [art(false), art(true)]))
  })
  const [ours, theirs] = game.players.map((player) => player.pigs)
  for (const pig of ours) pig.health = 50
  for (const pig of theirs) pig.health = theirHealth
  engine.update(STEP_SECONDS)
  game.cutTurnStart()
  // The first turn is on: its block has run.
  engine.update(STEP_SECONDS)
  return {
    game,
    engine,
    bus,
    heard,
    ours,
    theirs,
    until: (what, done) => {
      for (let at = 0; at < 40 / STEP_SECONDS; at++) {
        if (done()) return
        engine.update(STEP_SECONDS)
      }
      throw new Error(`never came: ${what}`)
    }
  }
}

/** A blow that leaves the pig with nothing: the turn-end pass finds it on land. */
export const fell = (on: Field, pig: Pig): void => {
  const amount = pig.health
  hurtPig(pig, amount, false, on.bus.emit)
  on.bus.emit({ kind: 'damaged', at: { ...pig.position }, amount, pig: pig.id, blow: true })
}

/** A blow that takes it apart: a death site's (0x467CFE, 0x467D06). */
export const blowApart = (on: Pick<Field, 'bus'>, pig: Pig): void => {
  const amount = pig.health + 1 - GIB_BELOW
  expect(hurtPig(pig, amount, false, on.bus.emit)).toBe('gibbed')
  on.bus.emit({ kind: 'damaged', at: { ...pig.position }, amount, pig: pig.id, blow: true })
  on.bus.emit({ kind: 'killed', pig: pig.id, gibbed: true })
}

/** The turn's clock at its end, and the battle stepped until the other side has
 * the turn. */
export const handOverTo = (on: Field, side: number): void => {
  on.game.hurryTurn(STEP_SECONDS / 2)
  on.until(`side ${side}'s turn`, () => on.game.players.indexOf(on.game.currentPlayer) === side)
}

/** The turn's card cut, and a step of the turn itself. */
export const play = (on: Field): void => {
  on.until('its card', () => on.game.starting)
  on.until('the card cut', () => {
    on.game.cutTurnStart()
    return !on.game.starting
  })
  on.engine.update(STEP_SECONDS)
}

export const files = (on: Field): string[] =>
  on.heard.flatMap((event) => (event.kind === 'sergeant' ? [sargeFile(event.section, event.line)] : []))

