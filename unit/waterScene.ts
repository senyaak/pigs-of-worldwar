// A whole headless engine on flat ground with a sheet of water on it, for the
// specs of a pig at the water: the keys pressed the way the input layer presses
// them, no installation.

import { expect } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { give } from '../src/lib/game/inventory'
import { createLocomotion, inWater } from '../src/lib/game/locomotion'
import { terrain, terrainBlocks } from './fixture'

/** Type 4 under the water bit. */
const WATER = 0x24
/** The shore runs along x = 1024: water on the near side, dry land past it. */
export const SHORE = 1024
export const wetTile = (x: number, z: number): { type?: number } =>
  x < SHORE && x > -8192 && Math.abs(z) < 8192 ? { type: WATER } : {}
const clipOf = (frameCount: number): ClipFrames => ({ frameCount, rotations: new Float32Array(frameCount * 15 * 3) })

/** A mount standing on the water, its floor on the sheet. */
export const mount = (name: string): MapObject =>
  ({
    id: 1,
    name,
    x: 0,
    y: 176,
    z: 0,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null,
    fields: []
  }) as unknown as MapObject

export interface Scene {
  engine: Engine
  bus: BattleBus
  game: Game
  pig: Pig
  step: (count?: number) => void
  /** Step until `done`, within half a minute. */
  until: (done: () => boolean, what: string) => void
  /** What the picture has of the pig: the clip on the legs, the one over the arms. */
  worn: () => { clip: number | null; arms: number; holding: number | null }
  /** `skill` in the hand. */
  take: (skill: NonNullable<Pig['holding']>) => void
  press: () => void
}

/** A pig at `x`, a while into its turn. It faces the shore, or the water. Every
 * clip has twenty keyframes but those `keyframes` names. `ground` is the tiles, by
 * their low corners. */
export const scene = (
  x: number,
  {
    facing = 'shore',
    objects = [],
    mates = 0,
    keyframes = {},
    ground = wetTile
  }: {
    facing?: 'shore' | 'water'
    objects?: MapObject[]
    mates?: number
    keyframes?: Readonly<Record<number, number>>
    ground?: typeof wetTile
  } = {}
): Scene => {
  // More pigs of the acting one's side, on dry ground.
  const others = Array.from({ length: mates }, (_, k) => k)
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting', ...others.map((k) => `mate ${k}`)] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [
      // Class 4 is spared by the water in a one-player game (0x47008D).
      { x, z: 0, heading: facing === 'shore' ? Math.PI / 2 : -Math.PI / 2, body: NO_BODY, pigClass: 4 },
      ...others.map((k) => ({ x: 9000, z: k * 1000, heading: 0, body: NO_BODY })),
      { x: 9000, z: 9000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const flat = (): number => 0
  const bus = createBus()
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, ground),
      terrainArt: [],
      objects,
      clips: Array.from({ length: 128 }, (_, clip) => clipOf(keyframes[clip] ?? 20)),
      skeleton: Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 })),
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
  step(2)
  const pig = game.currentPig
  return {
    engine,
    bus,
    game,
    pig,
    step,
    until: (done, what) => {
      for (let k = 0; !done(); k++) {
        if (k > 30 / STEP_SECONDS) throw new Error(`not in half a minute: ${what}`)
        step()
      }
    },
    worn: () => {
      const shot = engine.snapshot().pigs.find((one) => one.id === pig.id)
      if (shot === undefined) throw new Error('the pig is not in the picture')
      return { clip: shot.clip, arms: shot.overlay, holding: shot.holding }
    },
    take: (skill) => {
      give(pig.carrying, skill, 9)
      pig.holding = skill
      step()
    },
    press: () => {
      engine.battle.setFiring(true, true)
      step()
      engine.battle.setFiring(true, false)
    }
  }
}

/** The acting pig put inside the map's first mount, from where it stands. */
export const seat = (one: Scene): void => {
  const { engine, pig } = one
  const { x, z } = pig.position
  engine.indoors.seat(pig, engine.indoors.all()[0], createLocomotion(engine.query, x, z, pig.heading))
  one.step(2)
}

export const swimming = ({ engine }: Scene): boolean => engine.battle.view().loco.swimming
export const drawn = (one: Scene): void => one.until(() => one.engine.battle.view().readying <= 0, 'the weapon is out')

/** On dry ground, well away from the water. */
export const INLAND = SHORE + 3000

export const enemyOf = ({ game }: Scene): Pig => game.players[1].pigs[0]

export const wet = ({ engine }: Scene, pig: Pig): boolean =>
  inWater(engine.query, pig.position.x, pig.position.z, pig.position.y)

/** `pig` stood on the shore and thrown off it, as a blast throws, and stepped until
 * it is down in the water. It faces the shore, so its first steps are the swim's. */
export const throwIn = (one: Scene, pig: Pig, z = 1200): void => {
  pig.position = { x: SHORE + 60, y: 0, z }
  pig.heading = Math.PI / 2
  one.engine.battle.fling(pig, { vx: -900, vy: -900, vz: 0 })
  one.step(2)
  one.until(() => !one.engine.battle.aloft(pig), 'it is down')
  expect(wet(one, pig), 'in the water').toBe(true)
}

export const runOut = ({ game }: Scene): void => {
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
}
