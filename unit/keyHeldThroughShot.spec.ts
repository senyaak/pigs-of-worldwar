// PHASE 002 (input and domain) — #1597: THE VIEW AFTER A SHOT, the aim key held
// through it or let go and pressed again, and the camera on a burst.
//
// `weapons/fire/sights-after-shot.md` in the disasm repo. Whole headless battles
// with the app's own poll over them (renderer input/battleInput.ts) and the keys
// pressed through its controller; what is asserted is what the snapshot tells the
// screen, and where the rig stands. That the picture goes by it is
// `e2e/002/pillbox-burst-camera.spec.ts`.

import { expect, test } from '@playwright/test'
import * as THREE from 'three'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { HAND_LOOK, NO_LOOK } from '../src/lib/game/handLook'
import { HAND_ROWS, HandRow } from '../src/lib/game/handRow'
import { createLocomotion } from '../src/lib/game/locomotion'
import { SKILL } from '../src/lib/game/skills'
import type { Game } from '../src/lib/game/game'
import type { SkillMenu } from '../src/renderer/src/ui/skillMenu'
import { createChase } from '../src/renderer/src/three/chase'
import type { View } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain } from './fixture'
import { camera, draw, point, pressFire, shotBattle, views } from './shotBattle'
import type { ShotBattle, ShotBattleSetup } from './shotBattle'

const FAR = [{ x: -14000, z: -14000 }]
const AHEAD = { x: 0, z: 2000 }
/** Up at 45 degrees, and at the ground at its feet, 4096ths. */
const UP = 0x1f0
const DOWN = -0x1f0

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

const GUNS_ON_THE_BLADE_ROW: ReadonlySet<number> = new Set([6, 7, 8, 9, 10, 11, 12, 13, 15, 16, 17, 18])

const ofPillbox = (skill: number): boolean => skill === 45 || skill === 46

/** A battle with `skill` in the shooter's hands, in a pillbox when it is one's. */
const armed = (skill: number, setup: ShotBattleSetup): ShotBattle => {
  const one = shotBattle({ ...setup, objects: ofPillbox(skill) ? [PILLBOX] : [] })
  const { engine, shooter } = one
  if (ofPillbox(skill)) engine.indoors.seat(shooter, engine.indoors.all()[0], createLocomotion(engine.query, 0, 0, 0))
  draw(one, skill, !ofPillbox(skill))
  return one
}

/** The burst of `skill` fired at `aim`, its first frame come. */
const burst = (skill: number, aim: number, others = FAR): ShotBattle => {
  const one = armed(skill, { others })
  if (aim !== 0) point(one, aim)
  pressFire(one)
  one.until('the burst', () => one.engine.shots.inBurst(one.shooter.id), 5)
  return one
}

/** The player's keys over a battle: the app's own poll, once a step. */
const keys = async (
  one: ShotBattle
): Promise<{ press: (action: 'aimMode' | 'fire') => void; release: (action: 'aimMode' | 'fire') => void; step: () => void }> => {
  // The controller hangs itself on `window.pow` as it is imported.
  if (globalThis.window === undefined) Object.assign(globalThis, { window: globalThis })
  const { createBattleInput } = await import('../src/renderer/src/input/battleInput')
  const { controller } = await import('../src/renderer/src/input/controller')
  controller.releaseAll()
  const input = createBattleInput({
    battle: () => one.engine.battle,
    game: (): Game => one.game,
    emit: () => {},
    skills: { open: () => false } as unknown as SkillMenu,
    hold: () => {},
    up: () => true,
    drives: () => true,
    chatKey: () => {},
    paused: () => false,
    togglePause: () => {},
    pauseVerb: () => {}
  })
  return {
    press: (action) => controller.press(action),
    release: (action) => controller.release(action),
    step() {
      input.poll()
      one.step()
    }
  }
}

enum AimKey {
  Up = 'up',
  Held = 'held',
  Again = 'let go and pressed again'
}

/** The whole view, in a word. */
const look = (one: ShotBattle): string => {
  const { scoped, sighting, magnify, handRow, hiddenBarrel } = one.now()
  return [camera(one), scoped && 'sights', sighting && 'throw view', magnify !== 1 && 'zoomed', `${handRow} row`, hiddenBarrel !== null && 'no barrel']
    .filter(Boolean)
    .join(', ')
}

/** Whether the shot is still in its gauge. */
const filling = (one: ShotBattle): boolean => one.engine.battle.situation().charging

/** Every view from the shot to the end of the turn, a step at a time. */
const watched = async (skill: number, key: AimKey, setup: ShotBattleSetup): Promise<string[]> => {
  const one = armed(skill, setup)
  const { press, release, step } = await keys(one)
  if (key !== AimKey.Up) press('aimMode')
  for (let at = 0; at < 30; at++) step()
  const { sighting } = one.now()
  expect(sighting, 'the aim view before the shot').toBe(key !== AimKey.Up)
  press('fire')
  step()
  for (let at = 0; at < 10 && filling(one); at++) step()
  release('fire')
  if (filling(one)) step()
  const seen: string[] = []
  // 16's missile flies on till it meets something: its first ten seconds.
  const most = skill === SKILL.GUIDED_MISSILE ? 10 / STEP_SECONDS : Infinity
  for (let at = 0; one.game.currentPig === one.shooter && at < most; at++) {
    seen.push(look(one))
    if (key === AimKey.Again && at % 6 === 2) release('aimMode')
    if (key === AimKey.Again && at % 6 === 5) press('aimMode')
    step()
  }
  release('aimMode')
  return seen
}

test.describe('R1, R2 the aim key does nothing to the view after the shot', () => {
  // A network game's: its sights do not sway (0x47FC21), so the key alone is what
  // the two shots differ by. Swaying, they would land in different places.
  for (const [where, setup] of [
    ['a pig hit', { others: [AHEAD, ...FAR], networkGame: true }],
    ['nobody hit', { others: FAR, networkGame: true }]
  ] as const) {
    for (const skill of [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 45, 46, 19, 21, 25, 28, 29, 31]) {
      test(`${skill}, ${where}`, { tag: '@nodata' }, async () => {
        const without = await watched(skill, AimKey.Up, { ...setup, others: [...setup.others] })
        // exe: 0x469477, 0x4694CF, 0x494584 — the shot's pass asks for the
        // weapon-in-hand view and leaves the ordinary mode, the only one in which
        // the key brings the sights up (0x4916F6)
        expect(await watched(skill, AimKey.Held, { ...setup, others: [...setup.others] })).toEqual(without)
        // exe: 0x49527C, 0x49647C — nor does it once let go and pressed again
        expect(await watched(skill, AimKey.Again, { ...setup, others: [...setup.others] })).toEqual(without)
        // exe: 0x494291, 0x493B8C — no sights, no zoom, and the barrel drawn again
        // exe: 0x46DBB1..0x46DBE2, 0x4A213F..0x4A2276 — behind the pig for the ten
        // frames of the fuse, on the thrown row with a thrown weapon and 14, 45 and
        // 46, on the turn's own with any other gun
        const row = GUNS_ON_THE_BLADE_ROW.has(skill) ? HandRow.Blade : HandRow.Thrown
        const fuse = without.slice(0, Math.floor((10 * FRAME_SECONDS) / STEP_SECONDS))
        expect([...new Set(fuse)]).toEqual([`the turn, ${row} row`])
        expect(without.filter((one) => /sights|throw view|zoomed|no barrel/.test(one))).toEqual([])
      })
    }
  }
})

test.describe('the aim view of a pig handed back with the key still down', () => {
  test('35, laid by hand: the throw view comes back in the same turn', { tag: '@nodata' }, async () => {
    const one = armed(35, { others: FAR })
    const { press, release, step } = await keys(one)
    press('aimMode')
    step()
    press('fire')
    step()
    release('fire')
    expect(one.now().sighting, 'the throw view goes with the press').toBe(false)
    one.until('the pig handed back', () => {
      step()
      return !one.engine.battle.situation().locked
    })
    step()
    // exe: 0x494340, 0x494655 — the ordinary mode again, and 0x492E7A
    expect(one.now().sighting).toBe(true)
    expect(one.game.currentPig).toBe(one.shooter)
    release('aimMode')
  })

  test('50 JETPACK landed: likewise', { tag: '@nodata' }, async () => {
    const one = armed(SKILL.JETPACK, { others: FAR })
    const { press, release, step } = await keys(one)
    press('aimMode')
    step()
    press('fire')
    step()
    release('fire')
    // High enough for the canopy, whose landing hurts nobody.
    one.until('the pack up', () => {
      step()
      return -one.shooter.position.y > 2000
    })
    expect(one.now().sighting).toBe(false)
    press('fire')
    step()
    release('fire')
    one.until('the pig handed back', () => {
      step()
      const { armed: up, locked, steering, looking } = one.engine.battle.situation()
      return !(up || locked || steering || looking)
    })
    step()
    // exe: 0x494340 — a turn kept, 50 with 35..38
    expect(one.game.currentPig).toBe(one.shooter)
    expect(one.now().sighting).toBe(true)
    release('aimMode')
  })
})

test.describe('R1 a burst leaves the camera on the pig to its end', () => {
  // exe: weapons/fire/sights-after-shot.md § The burst's end and the camera — the
  // count's end hands the last round to the camera in mode 1 (0x479E82, 0x479E91),
  // for all but 14 and 46 (0x479E4F..0x479E57)
  for (const [skill, last, turns] of [
    [8, 20, true],
    [9, 60, true],
    [10, 60, true],
    [45, 60, true],
    [14, 100, false],
    [46, 100, false]
  ] as const) {
    test(`${skill}`, { tag: '@nodata' }, () => {
      const one = burst(skill, UP)
      let steps = 0
      while (one.engine.shots.inBurst(one.shooter.id)) {
        expect(camera(one), `${steps} steps into the burst`).toBe('the turn')
        one.step()
        steps++
      }
      expect(steps * STEP_SECONDS).toBeCloseTo((last + 1) * FRAME_SECONDS, 1)
      expect(camera(one)).toBe(turns ? `turn ${skill}` : 'the turn')
      const { shot } = one.now()
      if (turns) expect(shot).toMatchObject({ id: Math.max(...one.engine.shots.live().map(({ id }) => id)) })
      // …and from there it ends as any round the camera watches (0x434E0F)
      expect(views(one)).toEqual(turns ? [`turn ${skill}`, 'still'] : ['the turn'])
    })
  }

  for (const skill of [8, 9, 10, 14, 45, 46]) {
    test(`${skill} at its feet: the last round is over by then, and nothing has the camera`, { tag: '@nodata' }, () => {
      // exe: 0x479E59..0x479E61 — the pig holds no round
      expect(views(burst(skill, DOWN))).toEqual(['the turn'])
    })
  }

  test('a pig hit has the camera already', { tag: '@nodata' }, () => {
    const one = burst(8, 0, [AHEAD, ...FAR])
    // exe: 0x479E63..0x479E7F — the camera is not on the pig any more
    expect(views(one)).toEqual(['the turn', `mode 3 on ${one.others[0].id}`])
  })

  for (const skill of [9, 10]) {
    test(`${skill}, an early round in a pig and the last in the air: the view stays on the pig hit`, { tag: '@nodata' }, () => {
      // Where the first rounds go: the gun swings as it fires, and all that are loosed
      // after the hit pass the pig.
      const one = burst(skill, 0, [{ x: -150, z: 1000 }, ...FAR])
      one.until('the hit', () => camera(one) === 'mode 2')
      expect(one.engine.shots.inBurst(one.shooter.id), 'the count still runs').toBe(true)
      const loosed = (): number => Math.max(...one.engine.shots.live().map(({ id }) => id))
      const early = loosed()
      let last = early
      while (one.engine.shots.inBurst(one.shooter.id)) {
        last = Math.max(last, loosed())
        one.step()
      }
      expect(last, 'rounds loosed after the hit').toBeGreaterThan(early)
      const { bullets, shot } = one.now()
      expect(bullets.map(({ id }) => id), 'the last round loosed is up').toContain(last)
      // exe: 0x479E63..0x479E7F — the camera is not on the pig any more
      expect(shot).toBeNull()
      expect(views(one)).toEqual(['mode 2'])
    })
  }

  test('cut short by a wound it turns to nothing', { tag: '@nodata' }, () => {
    const one = burst(8, UP)
    one.step(5)
    one.engine.shots.cut(one.shooter.id)
    // exe: 0x467BD6 — the update's burst arm is not reached again
    expect(views(one)).toEqual(['the turn'])
  })

  test("8's look above the pig is left over while the burst runs, and not after it", { tag: '@nodata' }, () => {
    const leftOver = (z: number): number => {
      const one = burst(8, 0, [{ x: 0, z }, ...FAR])
      const { id } = one.others[0]
      one.until('the hit', () => camera(one) === `mode 3 on ${id}`)
      const { visited } = one.now()
      if (visited === null) throw new Error('mode 3 is not up')
      return visited.look
    }
    // exe: 0x49FCED — mode 4's look; 0x479E91 — mode 1 has none
    expect(leftOver(2000)).toBe(HAND_LOOK)
    expect(leftOver(9500)).toBe(NO_LOOK)
  })
})

test.describe('R1 mode 4 stands twice as far off a pig inside', () => {
  /** High over the ground, which holds the lens up otherwise. */
  const ORIGIN_Y = -1500
  const rig = (): { camera: THREE.PerspectiveCamera; chase: ReturnType<typeof createChase> } => {
    const lens = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
    return { camera: lens, chase: createChase(lens, terrain(() => 0)) }
  }
  /** How far the lens stands from the pig: at the cut to it, and at rest. */
  const off = (view: View, carried: boolean): { cut: number; rest: number } => {
    const { camera: lens, chase } = rig()
    const at = { x: 0, y: 0, z: 0, heading: 0, swimming: false, carried }
    const far = (): number => Math.round(lens.position.distanceTo(new THREE.Vector3(0, -ORIGIN_Y, 0)))
    chase.follow(at, ORIGIN_Y, 0, null, view)
    const cut = far()
    for (let frame = 0; frame < 200; frame++) chase.follow(at, ORIGIN_Y, 0, FRAME_SECONDS, view)
    return { cut, rest: far() }
  }

  for (const [view, row] of [
    ['lob', HandRow.Thrown],
    ['blade', HandRow.Blade]
  ] as const) {
    test(`the ${row} row`, { tag: '@nodata' }, () => {
      const { distance } = HAND_ROWS[row]
      expect(off(view, false)).toEqual({ cut: distance, rest: distance })
      // exe: 0x4A09B3..0x4A09C9 — the carrier the pig is in doubles it; the cut's
      // own arm takes the row as it is (0x4A213F..0x4A2276)
      expect(off(view, true)).toEqual({ cut: distance, rest: 2 * distance })
    })
  }
})
