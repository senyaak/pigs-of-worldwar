// PHASE 002 (domain) — #720 R1: WHAT THE CAMERA DOES AS THE SHOT IT IS ON ENDS.
//
// `weapons/blast-marker-by-kind.md` in the disasm repo: mode 2 comes up where a
// projectile ends with the camera on it (0x435814..0x435886), unless it hands the
// camera to a piece, is a round that ended on land, or a mine that was planted.
// Whole headless battles, a step at a time; what is asserted is what the snapshot
// tells the screen. lib/game/shotCamera.ts.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { ShotLook } from '../src/lib/game/shotCamera'
import { LENS, camera, letGo, offTheMark, press, shotBattle, views } from './shotBattle'
import type { ShotBattle } from './shotBattle'

const MINE_SHELL = 40
/** A shore behind everybody: water all over. */
const EVERYWHERE = -Infinity

/** Up at 45 degrees, 4096ths. */
const UP = 0x200
/** …and at the ground in front. */
const DOWN = 0x1000 - 0x100

/** How many pieces the camera was handed, one after another: their names are the
 * remake's own. */
const pieces = (seen: string[]): number => new Set(seen.filter((one) => /^(ride|turn)/.test(one))).size - 1

test.describe('R1.1 mode 2 at the burst', () => {
  for (const skill of [15, 16, 19, 21, 22, 24, 26, 27, 29, 30, 33, 34, 39, 41, 43, 44, 48]) {
    test(`${skill}`, { tag: '@nodata' }, () => {
      const one = shotBattle({ others: [{ x: -14000, z: -14000 }] })
      letGo(one, skill, UP)
      one.step()
      // Out of the way of the SUPER GRENADE's ten rounds, which are pistol's.
      one.shooter.position = { x: -14000, y: 0, z: -12000 }
      const seen = views(one)
      // exe: weapons/blast-marker-by-kind.md § A — the camera on this projectile as
      // it goes off, a marker and `SetMode(2, 0)` (0x435814..0x435886)
      expect(seen).toHaveLength(2)
      expect(seen[0]).toBe(skill === 15 ? 'turn 15' : skill === 16 || skill === 34 ? 'the missile' : `ride ${skill}`)
      expect(seen[1]).toBe('mode 2')
      // exe: weapons/fire/follow-camera.md, 0x4A1452..0x4A145F — the marker is
      // dropped on the first pass, and with nobody thrown the view stands where the
      // screen's camera stood
      expect(one.now().blast).toEqual(LENS)
    })
  }
})

test.describe('R1.2 the camera goes on with one piece, ridden, and mode 2 comes where the last of them ends', () => {
  for (const [skill, handed] of [
    // exe: weapons/blast-marker-by-kind.md § C — 0x432BA8, 0x433C45, 0x433709,
    // 0x433907 (then an airburst's own). 47 and 49 are there too (0x4352B6): the
    // remake lets no pieces out of them yet.
    [20, 1],
    [28, 1],
    [31, 1],
    [32, 2]
  ] as const) {
    test(`${skill}`, { tag: '@nodata' }, () => {
      const one = shotBattle()
      letGo(one, skill, UP, 0x800)
      one.step()
      const seen = views(one)
      expect(seen[0]).toBe(`ride ${skill}`)
      expect(seen[seen.length - 1]).toBe('mode 2')
      expect(seen.slice(0, -1).every((view) => view.startsWith('ride'))).toBe(true)
      expect(pieces(seen)).toBe(handed)
    })
  }
})

test('R1.3 42 FIRE RAIN: the upright droplet from where the camera stands, and mode 2 where it ends', { tag: '@nodata' }, () => {
  const one = shotBattle()
  letGo(one, 42, UP)
  one.step()
  const seen = views(one)
  // exe: 0x4347FD..0x43480C — `SetMode(1, 0)` on the eighth droplet
  expect(seen).toHaveLength(3)
  expect(seen[0]).toBe('ride 42')
  expect(seen[1]).toMatch(/^turn /)
  expect(seen[2]).toBe('mode 2')
})

/** 40 let go, its shell burst and every mine down on the ground. */
const minesDown = (one: ShotBattle): number => {
  letGo(one, MINE_SHELL, UP)
  one.until('the burst', () => camera(one).startsWith('turn'))
  const { shot } = one.now()
  if (shot === null || shot.look !== ShotLook.Turn) throw new Error('the camera is on no mine')
  // exe: weapons/cluster.md § 40, point 1 — `SetMode(1, 0)` on the fifth mine,
  // the upright one (0x434BEF, 0x434BFE)
  const watched = one.engine.grenades.all().find(({ id }) => id === shot.id)
  expect(watched === undefined ? null : [Math.round(watched.vx), Math.round(watched.vz)]).toEqual([0, 0])
  one.until('the mines down', () => one.engine.grenades.live() === 0)
  // …which mode 1 stands and looks at where it lies
  expect(camera(one)).toBe('turn lying')
  return shot.id
}

test('R1.4 40 MINE SHELL: its watched mine planted, the camera lets go and stands', { tag: '@nodata' }, () => {
  const one = shotBattle()
  minesDown(one)
  one.engine.mines.bedAll()
  one.step(3)
  // exe: weapons/cluster.md § 40, point 3 — the base destructor drops the subject
  // (0x4A7ED0..0x4A7EF3) and mode 1 with none turns nothing (0x4A125E)
  expect(camera(one)).toBe('still')
  one.step(60)
  expect(one.now().blast).toBeNull()
})

test('R1.4 40 MINE SHELL: the ground refuses the watched mine, the camera takes it from mode 0x0A, and mode 2 comes where it goes off', { tag: '@nodata' }, () => {
  const one = shotBattle()
  const watched = minesDown(one)
  const lying = one.engine.mines.laid().find(({ id }) => id === watched)
  if (lying === undefined) throw new Error('the watched mine is not on the ground')
  // exe: weapons/mines/plant-pass.md — a pig inside 512 refuses it (0x436fd0)
  one.others[0].position = { x: lying.x + 300, y: 0, z: lying.z }
  one.engine.mines.bedAll()
  one.step()
  // exe: 0x4375B8, 0x4375C7
  expect(one.now().shot).toMatchObject({ look: ShotLook.Jet, mine: watched })
  let steps = 1
  one.until('mode 2', () => {
    steps++
    return camera(one) === 'mode 2'
  })
  // exe: weapons/cluster.md § 40 — it goes off on its 27th to 34th update after
  expect(steps * STEP_SECONDS).toBeGreaterThanOrEqual(26 * FRAME_SECONDS)
  expect(steps * STEP_SECONDS).toBeLessThanOrEqual(36 * FRAME_SECONDS)
})

test('R1.4 40 MINE SHELL: the watched mine planted and another refused, the camera goes to the refused one', { tag: '@nodata' }, () => {
  const one = shotBattle()
  const watched = minesDown(one)
  const [first] = one.engine.mines.laid().filter(({ id }) => id !== watched)
  const upright = one.engine.mines.laid().find(({ id }) => id === watched)
  if (upright === undefined) throw new Error('the watched mine is not on the ground')
  one.others[0].position = { x: first.x + (first.x - upright.x) / 4, y: 0, z: first.z + (first.z - upright.z) / 4 }
  one.engine.mines.bedAll()
  one.step()
  expect(one.now().shot).toMatchObject({ look: ShotLook.Jet, mine: first.id })
})

test.describe('R1.5 25 MADNESS', () => {
  test('nobody caught: mode 2 on nobody as it pops', { tag: '@nodata' }, () => {
    const one = shotBattle()
    letGo(one, 25, UP)
    one.step()
    expect(views(one)).toEqual(['ride 25', 'mode 2'])
    // exe: 0x432D0E..0x432D22 — with none, on nobody
    expect(one.now().blast).toEqual(LENS)
  })

  test('pigs caught: mode 2 on the last of them in the list, which it turns to', { tag: '@nodata' }, () => {
    const one = shotBattle({ others: [{ x: 2000, z: 9000 }, { x: 4000, z: -2000 }, { x: 9000, z: 9000 }] })
    letGo(one, 25, UP)
    one.step()
    one.engine.madness.afflict(one.others[0])
    one.engine.madness.afflict(one.others[1])
    one.until('mode 2', () => camera(one) === 'mode 2')
    // exe: 0x437600 → 0x49EC20 — the last with a running timer
    expect(offTheMark(one, one.others[1])).toBeGreaterThan(150)
    one.step(120)
    expect(offTheMark(one, one.others[1])).toBeLessThan(100)
  })
})

test.describe('R1.6 a ridden round that hit no pig and ended on land', () => {
  for (const skill of [6, 7, 11, 12, 13, 17, 18]) {
    test(`${skill}: the camera stands where it was, on nobody, and no mode 2`, { tag: '@nodata' }, () => {
      const one = shotBattle()
      letGo(one, skill, DOWN)
      const seen = views(one)
      // exe: 0x434E0F, 0x434E14 — the arm lets go of the subject and clears the
      // marker's gate; mode 1 with none returns before it turns (0x4A125E)
      expect(seen).toEqual([`turn ${skill}`, 'still'])
      one.step(50)
      expect(one.now().blast).toBeNull()
    })
  }

  for (const skill of [8, 9, 10, 14, 45, 46]) {
    test(`${skill} is never ridden: its end moves the camera nowhere`, { tag: '@nodata' }, () => {
      const one = shotBattle({ others: [{ x: -14000, z: -14000 }] })
      letGo(one, skill, DOWN)
      const seen = views(one)
      // exe: weapons/fire/shot-camera-modes.md — these arms call no camera routine
      expect(seen[seen.length - 1]).toBe('the turn')
      expect(seen).not.toContain('mode 2')
      expect(seen).not.toContain('still')
    })
  }
})

test.describe('R1.7 a ridden projectile the water takes', () => {
  for (const [skill, aim] of [
    [6, DOWN],
    [7, DOWN],
    [11, DOWN],
    [12, DOWN],
    [13, DOWN],
    // A dart skims unless it plunges (0x437C9D..0x437CC8).
    [17, 0x1000 - 0x3c0],
    [18, 0x1000 - 0x3c0],
    [15, DOWN],
    [16, DOWN],
    [19, UP],
    [20, UP],
    [28, UP],
    [29, UP],
    [40, UP],
    [42, UP],
    [48, UP]
  ] as const) {
    test(`${skill}`, { tag: '@nodata' }, () => {
      const one = shotBattle({ shore: EVERYWHERE })
      letGo(one, skill, aim)
      one.step()
      const doused = (): boolean => one.heard.some(({ kind }) => kind === 'doused')
      one.until('the splash', doused)
      let steps = 0
      one.until('mode 2', () => {
        const up = camera(one) === 'mode 2'
        if (!up) {
          // exe: 0x4328C9 — no arm runs: the camera stays on it as it sinks
          expect(camera(one)).toMatch(skill === 16 ? /^the missile$/ : new RegExp(`^(ride|turn) ${skill}$`))
          steps++
        }
        return up
      })
      // exe: 0x435814..0x435886 — and 25 steps after the splash the marker
      expect(steps * STEP_SECONDS).toBeGreaterThanOrEqual(24 * FRAME_SECONDS)
      expect(steps * STEP_SECONDS).toBeLessThanOrEqual(26 * FRAME_SECONDS)
      expect(one.heard.some((event) => event.kind === 'blasted' && event.quiet !== true)).toBe(false)
    })
  }

  test('8 is not ridden: nothing comes up after its rounds have sunk', { tag: '@nodata' }, () => {
    const one = shotBattle({ shore: EVERYWHERE })
    letGo(one, 8, DOWN)
    expect(views(one)).not.toContain('mode 2')
  })
})

test('R1 mode 2 dropped its marker: it follows the pig the blast throws', { tag: '@nodata' }, () => {
  const one = shotBattle({ others: [{ x: 0, z: 2500 }] })
  letGo(one, 29, 0, 0x1000)
  one.until('mode 2', () => camera(one) === 'mode 2')
  // exe: weapons/fire/follow-camera.md — the picker 0x4A0250 takes the flyer
  one.step(20)
  expect(one.now().blast).not.toEqual(LENS)
})

test('R1 the next turn takes the camera back', { tag: '@nodata' }, () => {
  const one = shotBattle()
  press(one, 6)
  one.until('the round over', () => camera(one) === 'still')
  one.until('the next turn', () => one.game.currentPig !== one.shooter)
  expect(camera(one)).toBe('the turn')
})
