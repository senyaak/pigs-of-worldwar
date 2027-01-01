// PHASE 002 (domain): 16 GUIDED MISSILE IS LEVEL WHILE IT IS DRAWN and jumps to 45°
// as the draw ends (#1428). A whole headless engine on flat ground, the keys pressed
// the way the input layer presses them; no installation.
//
// `[exe]` `ai/guided-missile-aim.md` § The aim 16 actually holds, the disasm repo.

import { expect, test } from '@playwright/test'

import { STEP_SECONDS } from '../src/lib/game/engine'
import { SKILL } from '../src/lib/game/skills'
import { INLAND, SHORE, scene, swimming } from './waterScene'
import type { Scene } from './waterScene'

/** The launcher's draw clip and its keyframes (exe: 0x46911A;
 * ai/guided-missile-launch.md § The draw). */
const DRAW = { 15: 28 }
/** exe: 0x46A87C. */
const FLOOR = 0x200

const view = ({ engine }: Scene): ReturnType<Scene['engine']['battle']['view']> => engine.battle.view()

/** Step to the draw's end, the aim seen on every step of it. */
const drawOut = (one: Scene): number[] => {
  const seen: number[] = []
  while (view(one).readying > 0) {
    seen.push(view(one).aimAngle)
    one.step()
  }
  return seen
}

test('#1428 R1 WHEN 16 is drawn THEN it is level for the 1.12 s of the draw and at 0x200 on the step it ends', { tag: '@nodata' }, () => {
  const one = scene(INLAND, { keyframes: DRAW })
  one.take(SKILL.GUIDED_MISSILE)
  const seen = drawOut(one)
  // exe: 0x469137 → 0x4691A5, the draw writes 0, and nothing else before its end.
  expect(new Set(seen)).toEqual(new Set([0]))
  // exe: 0x46E7A6..0x46E7B0, 28 steps of 40 ms; `take` stepped the first of it.
  expect(seen.length + 1).toBe(Math.ceil(1.12 / STEP_SECONDS))
  // exe: 0x46E7EE → 0x46A877..0x46A88A, the whole way in that one step.
  expect(view(one).aimAngle).toBe(FLOOR)
  one.step(5)
  expect(view(one).aimAngle, 'and it stays').toBe(FLOOR)
})

test('#1428 R1 WHEN an aim key is held during the draw THEN the launcher stays level, and ends at 0x200', { tag: '@nodata' }, () => {
  for (const direction of [1, -1]) {
    const one = scene(INLAND, { keyframes: DRAW })
    one.take(SKILL.GUIDED_MISSILE)
    one.engine.battle.setAim(direction)
    one.step(15)
    // exe: 0x46A803..0x46A80A, refused while `Pig::MayAct` is, the draw clip on.
    expect(view(one).aimAngle).toBe(0)
    one.engine.battle.setAim(0)
    drawOut(one)
    expect(view(one).aimAngle).toBe(FLOOR)
  }
})

test('#1428 R1 WHEN the draw ends with the pig in the air THEN the launcher is lifted all the same', { tag: '@nodata' }, () => {
  const one = scene(INLAND, { keyframes: DRAW })
  one.take(SKILL.GUIDED_MISSILE)
  one.step(20)
  one.engine.battle.jump()
  drawOut(one)
  expect(view(one).mayAct, 'it may not act').toBe(false)
  // exe: 0x46A7F9..0x46A801, the draw's end does not ask `Pig::MayAct`.
  expect(view(one).aimAngle).toBe(FLOOR)
})

test('#1428 WHEN the splash cuts the draw short THEN the launcher stays level in the water and is up ashore', { tag: '@nodata' }, () => {
  const one = scene(SHORE + 30, { facing: 'water', keyframes: DRAW })
  one.take(SKILL.GUIDED_MISSILE)
  one.engine.battle.setIntent(1, 0, true)
  one.until(() => swimming(one), 'it walks into the water')
  one.step(5)
  // exe: 0x4702B1..0x470313, the splash ends the draw and asks for no aim.
  expect(view(one)).toMatchObject({ readying: 0, aimAngle: 0 })
  one.engine.battle.setIntent(-1, 0, false)
  one.until(() => !swimming(one), 'it backs out')
  one.step()
  // exe: 0x46BE3E → 0x46BFCF, the step ashore asks for a change of nothing.
  expect(view(one).aimAngle).toBe(FLOOR)
})

test('#1428 UNCHANGED: 28 MORTAR is at 0x200 from the draw’s first step, 7 RIFLE level past its end', { tag: '@nodata' }, () => {
  for (const { skill, aim } of [
    // exe: 0x469146, and 0x469137 → 0x4691A5 with no floor for it.
    { skill: SKILL.MORTAR, aim: 0x200 },
    { skill: SKILL.RIFLE, aim: 0 }
  ]) {
    const one = scene(INLAND)
    one.take(skill)
    expect(view(one).readying).toBeGreaterThan(0)
    expect(new Set(drawOut(one))).toEqual(new Set([aim]))
    expect(view(one).aimAngle).toBe(aim)
  }
})
