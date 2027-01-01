// PHASE 002 (domain) — THE HEAVE IN A BATTLE (#773): the jumps and the draws that
// play a clip carrying key-frame event 22, and the ones that do not. A whole
// headless engine on flat ground; no installation. The arm itself is
// unit/heave.spec.ts's.
//
// `[exe]`, the disasm repo: the launch, `movement/jump.md` § The launch
// (0x46C220..0x46C254); the draw, `Pig::ReadyWeapon` 0x469090 (`anim/moment-sounds.md`
// § A skill chosen); the rows, `anim/key-events.js`.

import { test, expect } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { CLIP_FPS } from '../src/lib/game/clips'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { give } from '../src/lib/game/inventory'
import { ANIM } from '../src/lib/game/locomotion'
import { SKILL } from '../src/lib/game/skills'
import { terrain, terrainBlocks } from './fixture'

/** Clip 15, the draw of the heavy weapons (`anim/draw-clips.py`). */
const HEAVY_DRAW = 15
/** `anim/key-events.js`: the wind-up's 14 frames and the heavy draw's 28; the rest
 * are filler. */
const FRAMES: Readonly<Record<number, number>> = { [ANIM.JUMP_START]: 14, [HEAVY_DRAW]: 28 }
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, (_, clip) => {
  const frameCount = FRAMES[clip] ?? 20
  return { frameCount, rotations: new Float32Array(frameCount * 15 * 3) }
})

/** A building to stand in, its middle at the origin, as unit/actionKey.spec.ts's. */
const SHELTER = {
  id: 1,
  name: 'SHELTER',
  x: 0,
  y: 176,
  z: 0,
  yaw: 0,
  shape: 1,
  flags: 0,
  box: { x: 640, y: 352, z: 640 },
  contents: null,
  fields: []
} as unknown as MapObject

interface Scene {
  engine: Engine
  pig: Pig
  /** Step until `clip` is no longer the acting pig's, and say on which of the
   * clip's own frames each heave came. The engine steps finer than a frame. */
  heavesIn: (clip: number) => number[]
  heaves: () => number
  step: () => void
}

/** Our pig, its turn begun, 600 from the shelter it faces. */
const scene = (): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 600, z: 0, heading: -Math.PI / 2, body: NO_BODY },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const [pig] = game.players[0].pigs
  const flat = (): number => 0
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => {
    if (event.kind === 'exerted') heard.push(event)
  })
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [SHELTER],
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: () => false
  })
  const step = (): void => void engine.update(STEP_SECONDS)
  step()
  return {
    engine,
    pig,
    step,
    heaves: () => heard.length,
    heavesIn: (clip) => {
      const on: number[] = []
      for (;;) {
        const before = heard.length
        step()
        const frame = Math.floor(engine.anim.wornBy(pig).elapsed * CLIP_FPS + 1e-6)
        for (let k = before; k < heard.length; k++) on.push(frame)
        if (engine.anim.wornBy(pig).index !== clip) return on
      }
    }
  }
}

test('R1 a jump from a stand heaves once, at frame 11 of its wind-up, and costs 50', { tag: '@nodata' }, () => {
  const { engine, pig, heavesIn, heaves } = scene()
  engine.battle.jump()
  // exe: 0x46C239..0x46C254 — no step, or one back: clip 8, once; anim/key-events.js —
  // its event 22 at frame 11 of 14
  expect(heavesIn(ANIM.JUMP_START)).toEqual([11])
  expect(engine.anim.wornBy(pig).index).toBe(ANIM.JUMP_MIDDLE)
  // exe: 0x473C0F adds the 50; nobody walked it since, so it drains one a frame
  // (0x46D563): three frames of the wind-up and the launch's.
  expect(pig.exertion).toBeGreaterThanOrEqual(45)
  expect(pig.exertion).toBeLessThanOrEqual(50)
  expect(heaves()).toBe(1)
})

test('R1 a jump asked for while the pig still gets up from the last one crouches and heaves as the first did', { tag: '@nodata' }, () => {
  const { engine, pig, step, heaves, heavesIn } = scene()
  engine.battle.jump()
  heavesIn(ANIM.JUMP_START)
  // The first frame it is down and may jump again: clip 10 is still on it
  // (exe: movement/jump.md § Asking, whose refusals name no get-up).
  const legs = () => engine.battle.view().loco
  for (let k = 0; legs().airborne !== null || legs().jumpReadyIn > 0; k++) {
    if (k > 500) throw new Error('it never came down')
    step()
  }
  expect(engine.anim.wornBy(pig).index).toBe(ANIM.LAND)
  expect(engine.anim.animating(pig), 'still getting up').toBe(true)
  engine.battle.jump()
  step()
  // exe: 0x46C239..0x46C254 — the launch puts clip 8 on whatever is worn
  expect(engine.anim.wornBy(pig).index).toBe(ANIM.JUMP_START)
  expect(heavesIn(ANIM.JUMP_START)).toEqual([11])
  expect(heaves()).toBe(2)
})

test('R1 a jump off the run has no wind-up: no grunt, and nothing to pay', { tag: '@nodata' }, () => {
  const { engine, pig, step, heaves } = scene()
  engine.battle.setIntent(1, 0, true)
  for (let k = 0; k < 10; k++) step()
  engine.battle.jump()
  // exe: 0x46B6B9, 0x46C199 — the frame's own step first, 40 ms of it (0x48F02B)
  for (let left = FRAME_SECONDS; left > 0; left -= STEP_SECONDS) step()
  const ran = pig.exertion
  // exe: 0x46C220..0x46C22F — a step forward goes straight to `StartFalling`
  expect(engine.anim.wornBy(pig).index).toBe(ANIM.JUMP_MIDDLE)
  engine.battle.setIntent(0, 0, false)
  for (let k = 0; k < 100; k++) step()
  expect(heaves()).toBe(0)
  expect(pig.exertion).toBeLessThanOrEqual(ran + 1)
})

test('R1 a bazooka drawn heaves once, at frame 15 of its draw; a rifle does not', { tag: '@nodata' }, () => {
  const heavy = scene()
  give(heavy.pig.carrying, SKILL.BAZOOKA, 1)
  heavy.pig.holding = SKILL.BAZOOKA
  heavy.step()
  expect(heavy.engine.anim.wornBy(heavy.pig).index).toBe(HEAVY_DRAW)
  // anim/draw-clips.py — 29 draws on clip 15; anim/key-events.js — event 22 at
  // frame 15 of 28
  expect(heavy.heavesIn(HEAVY_DRAW)).toEqual([15])
  const light = scene()
  give(light.pig.carrying, SKILL.RIFLE, 1)
  light.pig.holding = SKILL.RIFLE
  for (let k = 0; k < 100; k++) light.step()
  // anim/key-events.js 13 — the rifle's draw carries no event 22
  expect(light.heaves()).toBe(0)
})

test('R1 a pig inside a building draws no clip: its weapon is out at once, and nobody grunts', { tag: '@nodata' }, () => {
  const { engine, pig, step, heaves } = scene()
  engine.battle.action(ActionPress.DoorOrPutAway)
  for (let k = 0; engine.battle.situation().locked || engine.indoors.inside(pig) === null; k++) {
    if (k > 500) throw new Error('it never got in')
    step()
  }
  // exe: 0x473C0A on clip 7, the doorway's own (unit/doorRows.spec.ts)
  expect(heaves()).toBe(1)
  give(pig.carrying, SKILL.BAZOOKA, 1)
  pig.holding = SKILL.BAZOOKA
  step()
  // exe: 0x4690D5..0x4690DB → 0x4691B1..0x4691D2 — inside, `ReadyWeapon` puts no
  // clip on and leaves the busy byte `[pig+0x2FC]` clear
  expect(engine.battle.view().readying).toBe(0)
  expect(engine.anim.wornBy(pig).index).not.toBe(HEAVY_DRAW)
  for (let k = 0; k < 100; k++) step()
  expect(heaves()).toBe(1)
})
