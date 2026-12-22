// PHASE 002 (domain) — THE BARREL THE BARREL CAM HIDES (lib/game/hiddenBarrel.ts):
// whose barrel is off the picture, frame by frame, with a pig really seated in a
// pillbox, a big gun or a tank in a whole headless engine and its aim key, FIRE,
// clock and pause driven the way the input layer drives them. That the picture
// goes by it is `e2e/002/hidden-barrel.spec.ts`.
//
// `[exe]`: `objects/barrel-hidden.md` — the one hide 0x492E5D..0x492E5F and the
// four shows 0x49290C, 0x493B8C, 0x492018 and 0x48F597.

import { expect, test } from '@playwright/test'

import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createLocomotion } from '../src/lib/game/locomotion'
import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { Bone } from '../src/lib/formats/hir'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain, terrainBlocks } from './fixture'

const RIFLE = 7
const GRENADE = 19
const LONG_RANGE_SHELL = 39
const HEAVY_M_GUN = 45
const FLAME_THROWER = 46
const TANK_BAZOOKA = 48

const BONES = 15
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: 10,
  rotations: new Float32Array(10 * BONES * 3)
}))
const SKELETON: Bone[] = Array.from({ length: BONES }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))

const PILLBOX = 1
const BIG_GUN = 2
const TANK = 3

const record = (id: number, name: string, x: number): MapObject =>
  ({
    id,
    name,
    type: 0,
    x,
    y: 176,
    z: 0,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null,
    fields: new Int16Array(31)
  }) as unknown as MapObject

interface Scene {
  engine: Engine
  pig: Pig
  /** Whose barrel is not drawn, as the renderer reads it. */
  hidden: () => number | null
  step: (count?: number) => void
  /** Step until `done`, within a minute. */
  until: (what: string, done: () => boolean) => void
  /** The aim key as the poll hands it over, and a frame. */
  aim: (held: boolean) => void
}

/** One side's pig, its turn begun, seated in the record `mount` names — on its
 * feet with null — with `skill` in hand; the other side's far off. */
const scene = (mount: number | null, skill: number | null, turnSeconds = 60): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: -3000, heading: 0 },
      { x: 9000, z: 9000, heading: 0 }
    ],
    turnSeconds
  })
  game.cutTurnStart()
  const [pig] = game.players[0].pigs
  const objects = [record(PILLBOX, 'PILLBOX', 0), record(BIG_GUN, 'BIG_GUN', 4000), record(TANK, 'TANK', -4000)]
  const query = terrain(() => 0)
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(() => 0),
      terrainArt: [],
      objects,
      clips: CLIPS,
      skeleton: SKELETON,
      map: 'SPEC',
      parachutes: false
    },
    bus: createBus(),
    onChanged: () => {},
    query
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  const until = (what: string, done: () => boolean): void => {
    for (let k = 0; !done(); k++) {
      if (k * STEP_SECONDS > 60) throw new Error(`not in a minute: ${what}`)
      step()
    }
  }
  step()
  if (mount !== null) {
    const carrier = engine.indoors.all().find((one) => one.id === mount)
    if (carrier === undefined) throw new Error(`no carrier ${mount} on the map`)
    engine.indoors.seat(pig, carrier, createLocomotion(query, pig.position.x, pig.position.z, pig.heading))
  }
  pig.holding = skill
  step()
  until('the weapon is out', () => engine.battle.view().readying <= 0)
  return {
    engine,
    pig,
    hidden: () => engine.snapshot().hiddenBarrel,
    step,
    until,
    aim(held) {
      engine.battle.setSighting(held)
      step()
    }
  }
}

test.describe('R1 the barrel cam hides the barrel', () => {
  for (const skill of [HEAVY_M_GUN, FLAME_THROWER]) {
    test(`WHEN the aim view comes up with ${skill} THEN the pillbox's barrel is off and the pillbox is not`, { tag: '@nodata' }, () => {
      const one = scene(PILLBOX, skill)
      // exe: objects/barrel-hidden.md, 0x43E5CC — a barrel is born drawn.
      expect(one.hidden(), 'hidden with the key up').toBeNull()
      one.aim(true)
      // exe: 0x492E5D..0x492E5F, with 45 or 46 (0x492E46..0x492E54) — the
      // pillbox's `[bld+0xD0]` (0x4989B2), the barrel and nothing else.
      expect(one.hidden()).toBe(PILLBOX)
      expect(one.engine.snapshot().mounts.map((mount) => mount.id)).toContain(PILLBOX)
      one.step(20)
      expect(one.hidden(), 'drawn again with the key still held').toBe(PILLBOX)
    })
  }
})

test.describe('R2 the first of four puts it back', () => {
  test('the aim key let go', { tag: '@nodata' }, () => {
    const one = scene(PILLBOX, HEAVY_M_GUN)
    one.aim(true)
    expect(one.hidden()).toBe(PILLBOX)
    one.aim(false)
    // exe: objects/barrel-hidden.md, 0x49290C..0x492910 — on the pass both aim
    // bits are up.
    expect(one.hidden()).toBeNull()
  })

  for (const skill of [HEAVY_M_GUN, FLAME_THROWER]) {
    test(`the press of FIRE with ${skill}, the key still held`, { tag: '@nodata' }, () => {
      const one = scene(PILLBOX, skill)
      one.aim(true)
      expect(one.hidden()).toBe(PILLBOX)
      one.engine.battle.setFiring(true, true)
      one.step()
      // exe: 0x493B7A..0x493B8C — the shot's own pass, and with no gauge
      // (0x4D8124, 0x4D8174) the press is the shot.
      expect(one.engine.battle.view().firing, 'the press was no shot').not.toBeNull()
      expect(one.hidden(), 'hidden after the press').toBeNull()
      // …and the shot's own frames hide nothing: `MayAct` refuses (0x492E44).
      for (let k = 0; k < 10; k++) {
        one.step()
        expect(one.hidden(), `hidden ${k + 1} steps into the shot`).toBeNull()
      }
    })
  }

  test('the pause opening, the key still held', { tag: '@nodata' }, () => {
    const one = scene(PILLBOX, HEAVY_M_GUN)
    one.aim(true)
    expect(one.hidden()).toBe(PILLBOX)
    one.engine.battle.pauseOpened()
    // exe: 0x49200D..0x492018 — before anything else runs: the world is stopped,
    // and no step comes to say it.
    expect(one.engine.battle.view().hiddenBarrel).toBeNull()
  })

  test('the turn handed on, and nothing before it once the clock has run out', { tag: '@nodata' }, () => {
    const one = scene(PILLBOX, HEAVY_M_GUN, 3)
    one.aim(true)
    expect(one.hidden()).toBe(PILLBOX)
    const over = (): boolean => one.engine.battle.view().walkAway !== null
    one.until('the clock ran out', over)
    // The input layer reads no aim key in the wait and says it is up
    // (lib/game/controls.ts, `readControls`, a locked set).
    one.engine.battle.setSighting(false)
    one.step()
    expect(over(), 'the wait is over already').toBe(true)
    // exe: objects/barrel-hidden.md § How long the barrel stays hidden — the
    // key's arm runs in game mode 6 alone, so in the wait's mode 13 the first
    // show is `Game::NextTurn`'s (0x48F597).
    expect(one.hidden(), 'the key let go in the wait showed it').toBe(PILLBOX)
    const side = one.engine.snapshot().player
    one.until('the turn is handed on', () => {
      if (one.engine.snapshot().player !== side) return true
      expect(one.hidden(), 'drawn before the handover').toBe(PILLBOX)
      return false
    })
    expect(one.hidden()).toBeNull()
  })
})

test.describe('R3 the key still held hides it again', () => {
  test('WHEN 45 comes to hand under a held key THEN the view and the hide come with it', { tag: '@nodata' }, () => {
    // Nothing in hand is the TR cam, which hides nothing (exe: 0x492E44 →
    // 0x492E7A: `MayAct` refuses an empty hand, 0x467A49).
    const one = scene(PILLBOX, null)
    one.aim(true)
    expect(one.hidden()).toBeNull()
    one.pig.holding = HEAVY_M_GUN
    one.step()
    // exe: 0x492E34..0x492E5F — any later pass that finds the pig free to act
    // and the camera not yet in 0x11.
    expect(one.hidden()).toBe(PILLBOX)
  })

  test('WHEN the pause closes with the key held THEN the next frame hides it', { tag: '@nodata' }, () => {
    const one = scene(PILLBOX, FLAME_THROWER)
    one.aim(true)
    one.engine.battle.pauseOpened()
    expect(one.hidden()).toBeNull()
    one.step()
    // exe: objects/barrel-hidden.md § 0x492018 — the pause closes onto mode 4
    // (0x492029..0x49204C), and the held arm goes back into 0x11.
    expect(one.hidden()).toBe(PILLBOX)
  })
})

test.describe('R4 no other view hides a barrel', () => {
  const others: [string, number | null, number][] = [
    ['a big gun with 39', BIG_GUN, LONG_RANGE_SHELL],
    ['a tank with 48', TANK, TANK_BAZOOKA],
    // Not a hand the pillbox's menu deals: it is the skill the hide asks for,
    // not the seat, and the rifle cam is a view down the sights as well.
    ['a pillbox with 7', PILLBOX, RIFLE],
    ['a rifle on foot', null, RIFLE],
    ['a grenade on foot', null, GRENADE]
  ]
  for (const [what, mount, skill] of others) {
    test(`WHEN the aim view is held in ${what} THEN every barrel is drawn`, { tag: '@nodata' }, () => {
      const one = scene(mount, skill)
      one.aim(true)
      expect(one.engine.battle.view().sighting, 'no aim view is up').toBe(true)
      // exe: objects/barrel-hidden.md § The five callers — only 0x492E5F writes
      // 0, and only with 0x2D or 0x2E in hand (0x492E46..0x492E54).
      for (let k = 0; k < 10; k++) {
        expect(one.hidden()).toBeNull()
        one.step()
      }
      one.aim(false)
      expect(one.hidden()).toBeNull()
    })
  }
})
