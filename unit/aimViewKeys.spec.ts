// PHASE 002 (domain) — THE WALK KEYS AND THE ANGLE KEYS DOWN THE SIGHTS, and a
// pair held together on the targeting cursor (#1443). The controller is pressed,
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
import type { Bone } from '../src/lib/formats/hir'
import type { Action } from '../src/renderer/src/input/actions'
import type { SkillMenu } from '../src/renderer/src/ui/skillMenu'
import { terrain, terrainBlocks } from './fixture'

const HOMING = 34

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

/** A pig alone on flat ground, its turn begun and `skill` out of its draw. */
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
      objects: [],
      clips: CLIPS,
      skeleton: SKELETON,
      map: 'SPEC',
      parachutes: false
    },
    bus: createBus(),
    onChanged: () => {},
    query: terrain(flat),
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
  give(pig.carrying, skill, 9)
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
