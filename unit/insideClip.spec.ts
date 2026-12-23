// THE CLIP OF A PIG INSIDE A BUILDING OR A VEHICLE — it stands still outside an
// attack, so nothing on it is heard: no step, no sigh, no groan. In a whole
// headless engine on fixture ground; a pig hanging from an airship is the third
// of them, in unit/airshipBoarding.spec.ts.
//
// `[exe]`, the disasm repo: `objects/inside-update.md` § What the update does for
// a pig in state 3 or 4 — their one arm 0x46E112..0x46E428 leaves at once unless
// the pig is mid-attack (0x46E127..0x46E12E), and only past that test does it move
// the clip's cursor (0x473350 at 0x46E266), whose rows are the steps and the
// noises (0x473467..0x473498). The idle picker 0x472040 is not called in it.

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { PigShot } from '../src/lib/game/snapshot'
import { ANIM, createLocomotion } from '../src/lib/game/locomotion'
import { terrain, terrainBlocks } from './fixture'

const CLIP_FRAMES = 20
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: CLIP_FRAMES,
  rotations: new Float32Array(CLIP_FRAMES * 15 * 3)
}))

/** HEALING HANDS' attack clip, whose one row is a clap (lib/game/clipNoiseRows.ts). */
const HEAL_CLIP = 78

const mount = (name: 'TANK' | 'SHELTER'): MapObject =>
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

interface Scene {
  pig: Pig
  shot: () => PigShot
  wear: (index: number, once: boolean) => void
  step: (count: number) => void
  /** What the pig's clip was heard to do. */
  heard: () => BattleEvent['kind'][]
}

/** One pig inside `name`: the acting one, or one of its side waiting. */
const inside = (name: 'TANK' | 'SHELTER', acting: boolean): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting', 'friend'] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [
      { x: 6000, z: 0, heading: 0, body: NO_BODY },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY },
      { x: -9000, z: -9000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const pig = acting ? game.currentPig : game.players[0].pigs[1]
  const flat = (): number => 0
  const query = terrain(flat)
  const bus = createBus()
  const events: BattleEvent[] = []
  bus.on((event) => events.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [mount(name)],
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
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
  // The first turn's opening puts its own clip on, and then it goes in.
  step(2)
  const { x, z } = pig.position
  engine.indoors.seat(pig, engine.indoors.all()[0], createLocomotion(query, x, z, pig.heading))
  return {
    pig,
    shot: () => {
      const found = engine.snapshot().pigs.find((one) => one.id === pig.id)
      if (found === undefined) throw new Error('the pig is not in the snapshot')
      return found
    },
    wear: (index, once) => bus.emit({ kind: 'clip', pig: pig.id, index, once }),
    step,
    heard: () =>
      events
        .filter((event) => (event.kind === 'clipNoise' || event.kind === 'stepped') && event.pig === pig.id)
        .map((event) => event.kind)
  }
}

for (const name of ['TANK', 'SHELTER'] as const) {
  for (const acting of [true, false]) {
    const who = acting ? 'the acting pig' : 'another pig'
    test(`WHEN ${who} is in a ${name} THEN its clip stands still, whichever it wears, and nothing of it is heard`, { tag: '@nodata' }, () => {
      const one = inside(name, acting)
      // The idle's own row is a sigh, the run's two steps and a sigh, the swim's four
      // steps, one of them at its first frame.
      for (const clip of [ANIM.IDLE, ANIM.RUN, ANIM.SWIM]) {
        one.wear(clip, false)
        const { clipElapsed } = one.shot()
        // Four passes of the clip and more: the picker would be asked by then.
        one.step(200)
        const now = one.shot()
        expect(now.sheltered, 'still inside').toBe(true)
        // exe: 0x46E12E — out before the cursor is moved (0x46E266)…
        expect(now.clipElapsed, `clip ${clip}`).toBe(clipElapsed)
        // …and the picker is not asked in this arm.
        expect(now.clip, `clip ${clip}`).toBe(clip)
      }
      expect(one.heard()).toEqual([])
    })
  }

  test(`WHEN the pig in a ${name} attacks THEN the attack's clip runs, and is heard`, { tag: '@nodata' }, () => {
    const one = inside(name, true)
    one.wear(HEAL_CLIP, true)
    one.step(200)
    // exe: 0x46E127..0x46E266 — mid-attack, the cursor goes on to the clip's end.
    expect(one.shot().clipElapsed).toBeCloseTo(CLIP_FRAMES / 25, 1)
    expect(one.heard()).toEqual(['clipNoise'])
  })
}
