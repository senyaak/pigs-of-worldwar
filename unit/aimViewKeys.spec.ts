// PHASE 002 (domain) — THE WALK KEYS AND THE ANGLE KEYS DOWN THE SIGHTS, a rifle's
// and a pillbox's (#1835), and a pair held together on the targeting cursor (#1443). The controller is pressed,
// the app's own poll reads it (renderer input/battleInput.ts), and a whole
// headless battle on flat ground answers.
//
// `[exe]`, the disasm repo: `weapons/fire/aim-view-input.md` — the rifle and
// barrel cams' arm 0x495B29..0x496209 — and `weapons/targeting.md` § Moving the
// cursor — the targeting arm 0x49620A.

import { expect, test } from '@playwright/test'

import { NO_BODY } from '../src/lib/game/body'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { give } from '../src/lib/game/inventory'
import { SKILL } from '../src/lib/game/skills'
import { createLocomotion } from '../src/lib/game/locomotion'
import type { Bone } from '../src/lib/formats/hir'
import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import type { Action } from '../src/renderer/src/input/actions'
import type { SkillMenu } from '../src/renderer/src/ui/skillMenu'
import { terrain, terrainBlocks } from './fixture'

const HOMING = 34
const HEAVY_M_GUN = 45

const PILLBOX = {
  id: 1,
  name: 'PILLBOX',
  type: 0,
  x: 0,
  y: 176,
  z: 0,
  yaw: 0,
  shape: SHAPE_BOX,
  flags: 0,
  box: { x: 640, y: 352, z: 640 },
  contents: null,
  fields: new Int16Array(31)
} as unknown as MapObject

const CLIP_FRAMES = 20
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: CLIP_FRAMES,
  rotations: new Float32Array(CLIP_FRAMES * 15 * 3)
}))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))

interface Scene {
  engine: Engine
  /** Steps of the battle, the controls read before each as the app does. */
  step(count: number): void
  press(...actions: Action[]): void
  release(...actions: Action[]): void
}

/** A pig alone on flat ground, its turn begun and `skill` out of its draw; one of
 * a pillbox's own is taken up inside it. */
async function scene(skill: number): Promise<Scene> {
  // The controller hangs itself on `window.pow` as it is imported.
  if (globalThis.window === undefined) Object.assign(globalThis, { window: globalThis })
  const { createBattleInput } = await import('../src/renderer/src/input/battleInput')
  const { controller } = await import('../src/renderer/src/input/controller')
  controller.releaseAll()

  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, body: NO_BODY },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const [pig] = game.players[0].pigs
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: skill === HEAVY_M_GUN ? [PILLBOX] : [],
      clips: CLIPS,
      skeleton: SKELETON,
      map: 'SPEC',
      parachutes: false
    },
    bus: createBus(),
    onChanged: () => {},
    query: terrain(flat),
    // Nobody's sights sway in a network game (0x47FC21): what moves is the keys'.
    networkGame: true,
    computer: () => false
  })
  const skills = { open: () => false } as unknown as SkillMenu
  const input = createBattleInput({
    battle: () => engine.battle,
    game: () => game,
    emit: () => {},
    skills,
    hold: () => {},
    up: () => true,
    drives: () => true,
    chatKey: () => {},
    paused: () => false,
    togglePause: () => {},
    pauseVerb: () => {}
  })
  const step = (count: number): void => {
    for (let k = 0; k < count; k++) {
      input.poll()
      engine.update(STEP_SECONDS)
    }
  }
  if (skill === HEAVY_M_GUN) {
    engine.indoors.seat(pig, engine.indoors.all()[0], createLocomotion(engine.query, 0, 0, 0))
  } else give(pig.carrying, skill, 9)
  pig.holding = skill
  step(1)
  for (let k = 0; engine.battle.view().readying > 0; k++) {
    if (k > 600) throw new Error('the weapon never came out')
    step(1)
  }
  return {
    engine,
    step,
    press: (...actions) => actions.forEach((action) => controller.press(action)),
    release: (...actions) => actions.forEach((action) => controller.release(action))
  }
}

/** The scene with the aim view held, a step on: a change of set drops the
 * driving keys, so they are pressed after it. */
async function sighted(skill: number): Promise<Scene> {
  const one = await scene(skill)
  one.press('aimMode')
  one.step(2)
  return one
}

const aimOf = ({ engine }: Scene): number => engine.battle.view().aimAngle
const headingOf = ({ engine }: Scene): number => engine.battle.view().loco.heading

/** Twelve steps of the battle are five of the exe's 40 ms passes. */
const FIVE_PASSES = 12

/** The turn, 4096ths, positive right: the pig's own, or its pillbox's. */
const turnOf = ({ engine }: Scene): number => {
  const [mount] = engine.indoors.all()
  return ((mount === undefined ? engine.battle.view().loco.heading : mount.box.turn) * 4096) / (2 * Math.PI)
}

/** What `read` moves by over so many steps. */
const movedBy = (one: Scene, read: (from: Scene) => number, steps: number): number => {
  const was = read(one)
  one.step(steps)
  return read(one) - was
}

/** How far the aim moves over ten steps with these keys held, from rest. */
const aimed = async (skill: number, ...keys: Action[]): Promise<number> => {
  const one = await sighted(skill)
  const was = aimOf(one)
  one.press(...keys)
  one.step(10)
  return aimOf(one) - was
}

test.describe('R1 the walk keys down the rifle cam', () => {
  test('FORWARD lowers the aim and BACK raises it, as far', { tag: '@nodata' }, async () => {
    // exe: weapons/fire/aim-view-input.md, 0x495B83..0x495B95 — FORWARD hands
    // ChangeAimAngle minus the step; 0x495C3E..0x495C4E — BACK plus the step.
    const down = await aimed(SKILL.RIFLE, 'walkForward')
    const up = await aimed(SKILL.RIFLE, 'walkBack')
    expect(down).toBeLessThan(0)
    expect(up).toBeGreaterThan(0)
    expect(down).toBeCloseTo(-up, 6)
  })

  test('LEFT turns the pig left and RIGHT right, and neither walks it', { tag: '@nodata' }, async () => {
    // exe: 0x495D0F..0x495D22, 0x495DE1..0x495DF2 — the same slot and signs as
    // on a walking pig, whose heading here grows to the right.
    for (const [key, way] of [
      ['turnLeft', -1],
      ['turnRight', 1]
    ] as const) {
      const one = await sighted(SKILL.RIFLE)
      const was = headingOf(one)
      one.press(key)
      one.step(10)
      expect(Math.sign(headingOf(one) - was), key).toBe(way)
      expect(aimOf(one), `${key} aimed`).toBe(0)
      expect(one.engine.battle.view().loco).toMatchObject({ x: 0, z: 0 })
    }
  })

  test('a pair held together does nothing and keeps its ramp', { tag: '@nodata' }, async () => {
    // exe: 0x495B30..0x495B3B, 0x495CC0..0x495CC8 — both bits of a pair skip
    // its arm, the ramp untouched; the key left goes on from it, its bit being
    // in last pass's word already (0x495C04..0x495C28).
    const read = { aim: aimOf, turn: headingOf }
    for (const [axis, held, against] of [
      ['aim', 'walkBack', 'walkForward'],
      ['turn', 'turnRight', 'turnLeft']
    ] as const) {
      const one = await sighted(SKILL.RIFLE)
      const moved = (steps: number): number => {
        const was = read[axis](one)
        one.step(steps)
        return read[axis](one) - was
      }
      one.press(held)
      const first = moved(1)
      moved(10)
      const last = moved(1)
      expect(last, `${axis}: the ramp speeds up`).toBeGreaterThan(first * 2)
      one.press(against)
      expect(moved(10), `${axis}: the pair`).toBe(0)
      one.release(against)
      expect(moved(1), `${axis}: the key left`).toBeGreaterThan(last)
      // Both let go, the next press starts slow again (0x495B49..0x495B58).
      one.release(held)
      one.step(2)
      one.press(held)
      expect(moved(1), `${axis}: a fresh press`).toBeCloseTo(first, 6)
    }
  })

  test('a pair of one axis leaves the other axis its key', { tag: '@nodata' }, async () => {
    // exe: 0x495CB5 — the turn's pair is tested after the aim's, whatever that
    // one did; both can act on one pass.
    const one = await sighted(SKILL.RIFLE)
    const was = headingOf(one)
    one.press('walkForward', 'walkBack', 'turnRight')
    one.step(10)
    expect(aimOf(one)).toBe(0)
    expect(headingOf(one)).toBeGreaterThan(was)
  })
})

test.describe('R2 the ANGLE keys', () => {
  test('down the rifle cam they do nothing, alone or beside a walk key', { tag: '@nodata' }, async () => {
    // exe: weapons/fire/aim-view-input.md § The ANGLE keys are not read down the
    // sights — bits 0x400 and 0x800 are tested nowhere in 0x495B29..0x496209.
    expect(await aimed(SKILL.RIFLE, 'aimUp')).toBe(0)
    expect(await aimed(SKILL.RIFLE, 'aimDown')).toBe(0)
    expect(await aimed(SKILL.RIFLE, 'aimUp', 'walkForward')).toBe(await aimed(SKILL.RIFLE, 'walkForward'))
  })

  test('in the throw camera and outside the aim view they aim as usual', { tag: '@nodata' }, async () => {
    // exe: 0x495883..0x49590A — ANGLE DOWN minus, ANGLE UP plus; every weapon
    // but the guns gets that camera (0x492E7A).
    expect(await aimed(SKILL.GRENADE, 'aimUp')).toBeGreaterThan(0)
    expect(await aimed(SKILL.GRENADE, 'aimDown')).toBeLessThan(0)
    // exe: 0x492CDA..0x492D30 — the ordinary handler's.
    const one = await scene(SKILL.RIFLE)
    one.press('aimUp')
    one.step(10)
    expect(aimOf(one)).toBeGreaterThan(0)
  })
})

test.describe('R3 a pair on the targeting cursor', () => {
  /** Where the targeting camera stands once these keys were held a second over
   * a view that has arrived, less where it rested. */
  const slid = async (...keys: Action[]): Promise<{ x: number; z: number }> => {
    const one = await scene(HOMING)
    const spot = (): { x: number; z: number } => {
      const { target } = one.engine.battle.view()
      if (target === null) throw new Error('the targeting view is not up')
      return { x: target.camera.x, z: target.camera.z }
    }
    one.step(60)
    const rest = spot()
    one.press(...keys)
    one.step(60)
    const now = spot()
    return { x: now.x - rest.x, z: now.z - rest.z }
  }

  test('FORWARD with BACK moves it as FORWARD alone, LEFT with RIGHT as LEFT alone', { tag: '@nodata' }, async () => {
    // exe: weapons/targeting.md § Moving the cursor — bit 1 is tested first and
    // bit 2 only when it is up (0x4962AC, 0x4962AE); bit 4 before bit 8
    // (0x496214, 0x49621B). The winner ramps as if held alone.
    const forward = await slid('walkForward')
    const left = await slid('turnLeft')
    expect(Math.hypot(forward.x, forward.z), 'FORWARD alone').toBeGreaterThan(100)
    expect(Math.hypot(left.x, left.z), 'LEFT alone').toBeGreaterThan(100)
    expect(await slid('walkForward', 'walkBack')).toEqual(forward)
    expect(await slid('turnLeft', 'turnRight')).toEqual(left)
    // The two pairs are independent.
    expect(await slid('walkForward', 'walkBack', 'turnLeft', 'turnRight')).toEqual(
      await slid('walkForward', 'turnLeft')
    )
  })
})

test.describe('#1835 R3 a fresh press down the sights', () => {
  const AXES = [
    ['aim', aimOf, 'walkBack', 'walkForward'],
    ['turn', turnOf, 'turnRight', 'turnLeft']
  ] as const

  test('its first pass is worth 1 and each after it one more', { tag: '@nodata' }, async () => {
    // exe: weapons/fire/aim-view-input.md, 0x495B49..0x495B6D and its siblings
    // 0x495C04, 0x495CD6, 0x495DA7: 1, then up by 1 a pass to 0x10 (0x495B32).
    for (const [axis, read, key] of AXES) {
      const one = await sighted(SKILL.RIFLE)
      one.press(key)
      // Two steps are within the first pass.
      expect(movedBy(one, read, 2), `${axis}: the first pass`).toBeCloseTo((2 * 5) / 12, 6)
      expect(movedBy(one, read, FIVE_PASSES - 2), `${axis}: the first five`).toBeCloseTo(15 - (2 * 5) / 12, 6)
      one.step(3 * FIVE_PASSES)
      expect(movedBy(one, read, FIVE_PASSES), `${axis}: the top`).toBeCloseTo(5 * 16, 6)
    }
  })

  test('the scope of the SNIPER RIFLE holds it to 1 a pass, not 1 a step', { tag: '@nodata' }, async () => {
    // exe: 0x495BC1, 0x495C77, 0x495D4E, 0x495E1B — a pass's step under 1 is 1.
    for (const [axis, read, key] of AXES) {
      const one = await sighted(SKILL.SNIPER_RIFLE)
      one.press(key)
      expect(movedBy(one, read, 2), axis).toBeCloseTo((2 * 5) / 12, 6)
    }
  })

  test('the opposite key pressed as the other is let go starts at 1 too', { tag: '@nodata' }, async () => {
    // exe: 0x495B49, 0x495C04, 0x495CD6, 0x495DA7 — each key asks last pass's word
    // for its own bit.
    for (const [axis, read, key, other] of AXES) {
      const one = await sighted(SKILL.RIFLE)
      one.press(key)
      one.step(4 * FIVE_PASSES)
      one.release(key)
      one.press(other)
      expect(movedBy(one, read, FIVE_PASSES), axis).toBeCloseTo(-15, 6)
    }
  })

  test('both keys down on one pass, one let go: the last hold’s ramp goes on', { tag: '@nodata' }, async () => {
    // exe: 0x495B30..0x495B3B, 0x495CC0..0x495CC8 — the pair leaves the ramp where
    // the last hold left it; the key left was down the pass before, so it adds to
    // it (0x495B5A, 0x495CE6): 5 after five passes, then 6, 7, 8, 9, 10.
    for (const [axis, read, key, other] of AXES) {
      const one = await sighted(SKILL.RIFLE)
      one.press(key)
      one.step(FIVE_PASSES)
      one.release(key)
      expect(movedBy(one, read, FIVE_PASSES), `${axis}: nothing held`).toBe(0)
      one.press(key, other)
      expect(movedBy(one, read, FIVE_PASSES), `${axis}: the pair`).toBe(0)
      one.release(other)
      expect(movedBy(one, read, FIVE_PASSES), `${axis}: the key left`).toBeCloseTo(40, 6)
    }
  })

  test('the aim view let go takes the ramp with it', { tag: '@nodata' }, async () => {
    // exe: 0x492915..0x492936, 0x492ECF..0x492EE1 — the ramps are zeroed as the
    // view goes and as it comes, so a pair's key left starts from nothing.
    const one = await sighted(SKILL.RIFLE)
    one.press('turnRight')
    one.step(FIVE_PASSES)
    one.release('turnRight', 'aimMode')
    one.step(2)
    one.press('aimMode')
    one.step(2)
    one.press('turnRight', 'turnLeft')
    one.step(2)
    one.release('turnLeft')
    expect(movedBy(one, turnOf, FIVE_PASSES)).toBeCloseTo(15, 6)
  })
})

test.describe('#1835 a pillbox down its barrel cam', () => {
  test('R1 a held key turns it nothing for three passes, then up to 4 a pass', { tag: '@nodata' }, async () => {
    // exe: 0x4402D9..0x4402E8 — the ramp over 4 toward zero, and 0 turns nothing.
    for (const [key, way] of [
      ['turnRight', 1],
      ['turnLeft', -1]
    ] as const) {
      const one = await sighted(HEAVY_M_GUN)
      expect(one.engine.battle.view().scoped, 'down the barrel cam').toBe(true)
      one.press(key)
      // Seven steps are 2.9 passes.
      expect(movedBy(one, turnOf, 7), `${key}: the first three passes`).toBe(0)
      // 1, 2 and 3 for four passes each, then 4 from the sixteenth: 4 + 8 + 12 + 20.
      const twenty = movedBy(one, turnOf, 4 * FIVE_PASSES - 7)
      expect(Math.abs(twenty), `${key}: twenty passes`).toBeCloseTo(44, 6)
      const top = movedBy(one, turnOf, FIVE_PASSES)
      expect(Math.abs(top), `${key}: the top`).toBeCloseTo(5 * 4, 6)
      expect(Math.sign(top), `${key}: its way`).toBe(way)
    }
  })

  test('R2 the stick turns it by a quarter of what it asks', { tag: '@nodata' }, async () => {
    // exe: 0x495E7A, 0x496019..0x4961F9 — nothing on a push's first pass, then the
    // ramp by 1 a pass to 16; 0x4402D9..0x4402E8 — a quarter of it, toward zero.
    const one = await sighted(HEAVY_M_GUN)
    const { battle } = one.engine
    /** The stick held for so many passes, past the poll, which reads a real pad. */
    const pushed = (x: number, passes: number): number => {
      const was = turnOf(one)
      battle.setStick([x, 0, 0, 0])
      one.engine.advance((passes * FIVE_PASSES) / 5)
      return turnOf(one) - was
    }
    expect(pushed(127, 40), 'a full push right').toBeGreaterThan(80)
    expect(pushed(127, 5), 'at its top').toBeCloseTo(5 * 4, 6)
    // A small push asks 1 or 2 a pass (0x496118..0x496124), a quarter of which is 0.
    pushed(0, 5)
    expect(pushed(62, 20), 'a small push').toBe(0)
    pushed(-127, 40)
    expect(pushed(-127, 5), 'left').toBeCloseTo(-5 * 4, 6)
  })

  test('with the aim view down the key turns it 8 a pass at once', { tag: '@nodata' }, async () => {
    // exe: 0x4402DD on the ordinary handler's request, 0x20 (0x492C15..0x492C31).
    const one = await scene(HEAVY_M_GUN)
    one.press('turnRight')
    expect(movedBy(one, turnOf, FIVE_PASSES)).toBeCloseTo(5 * 8, 6)
  })
})
