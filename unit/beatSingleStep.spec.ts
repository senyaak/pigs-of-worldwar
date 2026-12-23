// PHASE 002 (domain) — the beat after a blow steps the world once a step, like
// every other beat (#281).
//
// The exe's battle driver runs, for every 40 ms step that is due, the mode
// machine and then the world step, once (scale/frame-rate.md, 0x47FB35 and
// 0x47FBD4). The world step walks the object list once and calls each
// object's update once (objects/inside-update.md, 0x4A8930..0x4A8982), and
// nothing else calls an effect's update — `Effect::Update` 0x48A570 is reached
// only through its vtable slot (effects/child-first-update.md). The beat after
// a blow is a mode of the mode machine like any other, so while it runs the
// effects, the shots and the rest are stepped exactly as outside it: once.
//
// The remake's step does the same burn-down after the battle's frame
// (lib/game/engine.ts `step`); the beat itself must not step them a second
// time. This spec stands up a whole headless engine, starts the beat with a
// blast, and counts every `update` of the four per engine step.

import { test, expect } from '@playwright/test'

import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { terrain, terrainBlocks } from './fixture'

/** A grunt; any class does, nobody acts. */
const GRUNT = 0
/** Steps the beat is watched for, all of them while the blast's own picture is still
 * drawn, which holds it (`settling`, lib/game/battle/waits.ts): the quiet frame it
 * asks for in a turn being played (turns/aftermath.md, 0x4952BC) comes after. */
const STEPS = 20

/** The four things the beat used to step on its own, by name; a damage number, the fifth,
 * is an effect like the others (0x35, lib/game/damage.ts). */
const FOUR = ['effects', 'shots', 'grenades', 'airDrops'] as const
type Stepped = (typeof FOUR)[number]

/** Two sides of one pig on flat ground, the turn's card cut, and every
 * `update` of the four counted — the effects' is the walk over their list, which
 * the engine takes behind the projectiles (lib/game/effectField.ts, `walk`). */
function rig(): { engine: Engine; emitBlast: () => void; counts: Record<Stepped, number> } {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['one'] },
      { name: 'B', pigNames: ['two'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, pigClass: GRUNT },
      { x: 4096, z: 4096, heading: 0, pigClass: GRUNT }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const flat = () => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  const counts: Record<Stepped, number> = { effects: 0, shots: 0, grenades: 0, airDrops: 0 }
  const { effects } = engine
  const walk = effects.walk.bind(effects)
  effects.walk = () => {
    counts.effects++
    walk()
  }
  for (const name of FOUR) {
    if (name === 'effects') continue
    const part = engine[name] as { update: (delta: number) => void }
    const update = part.update.bind(part)
    part.update = (delta) => {
      counts[name]++
      update(delta)
    }
  }
  const emitBlast = (): void =>
    bus.emit({ kind: 'blasted', at: { x: 1024, y: 0, z: 1024 }, effect: 0, radius: 0, force: 0, quiet: true })
  return { engine, emitBlast, counts }
}

test('R1: the beat after a blow steps effects, shots, grenades and air drops once a step', { tag: '@nodata' }, () => {
  const { engine, emitBlast, counts } = rig()
  emitBlast()
  expect(engine.battle.view().aftermath).not.toBeNull()
  for (let step = 1; step <= STEPS; step++) {
    expect(engine.update(STEP_SECONDS)).toBe(1)
    // Still in the beat, so every count below is the beat's.
    expect(engine.battle.view().aftermath).not.toBeNull()
    // exe: scale/frame-rate.md, 0x47FBD4 — one world step per logic step;
    // objects/inside-update.md, 0x4A8930 — one update per object per world step.
    for (const name of FOUR) expect(counts[name], `${name} after ${step} steps`).toBe(step)
  }
})

test('R1 (unchanged): outside the beat the four are stepped once a step too', { tag: '@nodata' }, () => {
  const { engine, counts } = rig()
  expect(engine.battle.view().aftermath).toBeNull()
  for (let step = 1; step <= STEPS; step++) {
    expect(engine.update(STEP_SECONDS)).toBe(1)
    // exe: scale/frame-rate.md, 0x47FBD4 — the same world step in every mode.
    for (const name of FOUR) expect(counts[name], `${name} after ${step} steps`).toBe(step)
  }
})
