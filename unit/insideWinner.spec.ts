// A WINNER INSIDE A BUILDING OR A VEHICLE: it draws its celebration with the
// others and the clip stands still, so nothing on it is heard or seen. In a whole
// headless engine on fixture ground, a battle won and stepped through END OF GAME.
//
// `[exe]`, the disasm repo: `turns/winners-celebration.md` § In what order, and what
// each does (the walker 0x4976B9..0x4976C1 passes over nobody inside) and
// `objects/inside-update.md` § What the update does for a pig in state 3 or 4 (out
// at 0x46E12E, before the cursor is moved at 0x46E266).

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { hurtPig } from '../src/lib/game/health'
import { createLocomotion } from '../src/lib/game/locomotion'
import { terrain, terrainBlocks } from './fixture'

const CLIP_FRAMES = 20
const CLIPS: ClipFrames[] = Array.from({ length: 128 }, () => ({
  frameCount: CLIP_FRAMES,
  rotations: new Float32Array(CLIP_FRAMES * 15 * 3)
}))

/** exe: 0x472466..0x47247D — `rand() % 13 + 0x29`, and the repeat count 0x472471. */
const CELEBRATIONS = Array.from({ length: 13 }, (_, at) => 0x29 + at)
const FOR_EVER = 0xffff

/** A sunrise map, whose pigs breathe a puff at the snout too (0x4755C9). */
const COLD_MAP = 'TWIN'

const MOUNTS = ['TANK', 'M_TENT1', 'PILLBOX'] as const

const mount = (name: (typeof MOUNTS)[number]): MapObject =>
  ({
    id: 1,
    name,
    x: 0,
    y: 192,
    z: 0,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 384, z: 384 },
    contents: null,
    fields: []
  }) as unknown as MapObject

interface Won {
  engine: Engine
  /** The winner inside, and one of its side out in the field. */
  within: Pig
  outside: Pig
  step: (count: number) => void
  /** Everything a pig's clip did since the battle was won: noises, grunts, steps
   * and puffs, as the kinds of their events. */
  did: (pig: Pig) => Set<BattleEvent['kind']>
}

const CLIP_DOES: ReadonlySet<BattleEvent['kind']> = new Set([
  'clipNoise',
  'exerted',
  'panted',
  'breathed',
  'dusted',
  'puffed',
  'thudDust',
  'stepped'
])

/** A battle just won, its first step of END OF GAME taken. */
const won = (name: (typeof MOUNTS)[number], acting: boolean): Won => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['first', 'second', 'outside'] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [
      { x: 6000, z: 0, heading: 0, body: NO_BODY },
      { x: 6000, z: 6000, heading: 0, body: NO_BODY },
      { x: 9000, z: -9000, heading: 0, body: NO_BODY },
      { x: -9000, z: -9000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const flat = (): number => 0
  const query = terrain(flat)
  const bus = createBus()
  const events: BattleEvent[] = []
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [mount(name)],
      clips: CLIPS,
      skeleton: [],
      map: COLD_MAP,
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query,
    computer: () => false
  })
  const step = (count: number): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  step(2)
  const [first, second, outside] = game.players[0].pigs
  const within = acting ? first : second
  expect(game.currentPig).toBe(first)
  engine.indoors.seat(within, engine.indoors.all()[0], createLocomotion(query, within.position.x, within.position.z, within.heading))

  const [enemy] = game.players[1].pigs
  hurtPig(enemy, enemy.health, false, bus.emit)
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
  for (let at = 0; engine.battle.view().ending === null; at++) {
    if (at > 40 / STEP_SECONDS) throw new Error('the battle never ended')
    step(1)
  }
  bus.on((event) => events.push(event))
  return {
    engine,
    within,
    outside,
    step,
    did: (pig) =>
      new Set(
        events.filter((event) => CLIP_DOES.has(event.kind) && 'pig' in event && event.pig === pig.id).map(({ kind }) => kind)
      )
  }
}

for (const name of MOUNTS) {
  for (const acting of [true, false]) {
    const who = acting ? 'the acting pig' : 'another winner'
    test(`#1577 R1a WHEN the battle is won and ${who} is in a ${name} THEN its celebration stands still, and no lap of it is heard or seen`, { tag: '@nodata' }, () => {
      const { engine, within, outside, step, did } = won(name, acting)
      const { anim, indoors } = engine
      expect(indoors.inside(within), 'still inside').not.toBeNull()
      // exe: 0x4976B9..0x4976C1 — it is asked for a clip as everybody is.
      const drawn = anim.wornBy(within)
      expect(CELEBRATIONS).toContain(drawn.index)
      expect(drawn.passes).toBe(FOR_EVER)
      // Whichever of the thirteen it drew, two laps of each.
      for (const clip of CELEBRATIONS) {
        for (const pig of [within, outside]) anim.replay(pig, clip, FOR_EVER)
        step(100)
        // exe: 0x46E12E — out before the cursor is moved (0x46E266).
        expect(anim.wornBy(within), `clip ${clip}`).toMatchObject({ index: clip, elapsed: 0 })
        expect(anim.wornBy(outside).elapsed, `clip ${clip} outside`).toBeGreaterThan((2 * CLIP_FRAMES) / 25)
      }
      expect([...did(within)]).toEqual([])
      // The same clips out in the field: whoops, grunts, and the puffs at the ear
      // and the snout (`anim/clip-event-sounds.md` § Which clips carry them).
      expect([...did(outside)]).toEqual(expect.arrayContaining(['clipNoise', 'exerted', 'breathed']))
    })
  }
}
