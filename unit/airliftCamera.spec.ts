// PHASE 002 (domain) — #1624: the camera on the pig 57 SPECIAL OPS's airship lets go,
// mode 0x0A asked for with a cut. A whole headless battle watched through the scene's
// own choice of view and its own rig (unit/battleLens.ts).

import { expect, test } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { JET_AHEAD, JET_RANGE } from '../src/lib/game/jetCamera'
import type { Point } from '../src/lib/game/pose'
import { SKILL } from '../src/lib/game/skills'
import { StrikeLook } from '../src/lib/game/strikeCamera'
import { battleLens } from './battleLens'
import { draw, pressFire, shotBattle } from './shotBattle'

/** The rig's own gaze over a pig's node, height up (three/chase.ts, `GAZE`). */
const GAZE = 150

test('the camera is bolted to the pig the airship let go, its look point a third of the way on a step', { tag: '@nodata' }, () => {
  const one = shotBattle()
  const lens = battleLens(one)
  lens.picture(null)
  draw(one, SKILL.SPECIAL_OPS)
  one.until('the targeting view settled', () => one.engine.battle.view().mayAct && one.now().target !== null, 5)
  one.step(40)
  pressFire(one)
  one.until('the pig let go', () => {
    if (one.now().strike?.look === StrikeLook.Pig) return true
    lens.picture(STEP_SECONDS)
    return false
  })

  // exe: weapons/missiles/camera-0a.md, 0x49FD12..0x49FD86 — it begins at the pig.
  const start = { ...one.now().loco }
  let look: Point = { x: start.x, y: start.y, z: start.z }
  let fell = 0
  for (let step = 0; step < 20; step++) {
    // One of the exe's steps goes by between two pictures.
    lens.picture(FRAME_SECONDS)
    expect(lens.view()).toBe('jetCut')
    const { loco } = one.now()
    // exe: 0x4A4486..0x4A4514, 0x4A0ABD..0x4A0B44 — 1024 ahead of the pig, 0.333 of the
    // gap a step.
    const wanted = {
      x: loco.x + Math.sin(loco.heading) * JET_AHEAD,
      y: loco.y,
      z: loco.z + Math.cos(loco.heading) * JET_AHEAD
    }
    look = {
      x: look.x + (wanted.x - look.x) * 0.333,
      y: look.y + (wanted.y - look.y) * 0.333,
      z: look.z + (wanted.z - look.z) * 0.333
    }
    // exe: 0x4A4565, 0x4A0C1F..0x4A0C4F — 5000 from it, on the first picture as on every
    // later one: the place is taken whole.
    expect(lens.off({ ...look, y: look.y - GAZE }), `step ${step}`).toBeCloseTo(JET_RANGE, 3)
    fell = loco.y - start.y
    one.step()
  }
  expect(fell, 'the pig falls meanwhile').toBeGreaterThan(50)
})
