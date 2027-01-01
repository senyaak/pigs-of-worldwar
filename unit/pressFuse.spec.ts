// PHASE 002 (domain) — 51 SUICIDE, 54 PICK POCKET and 55 HIDE wait out
// `Pig::Fire`'s ten-frame fuse, and a blade waits for the pig's shout after its own.
// Each pressed in a whole headless engine, its clip as long as the exe's.

import { expect, test } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'
import { hurtPig } from '../src/lib/game/health'
import { amountOf } from '../src/lib/game/inventory'
import { createHide } from '../src/lib/game/hide'
import { createPockets } from '../src/lib/game/pickpocket'
import { NO_POSE } from '../src/lib/game/pose'
import { SKILL } from '../src/lib/game/skills'
import { FUSE_STEPS, HELD, framesOf, skillScene } from './skillScene'

/** The engine step a moment so many of the exe's frames after the press falls in,
 * the press's own step the first. */
const stepOf = (frames: number): number => Math.ceil((frames * FRAME_SECONDS) / STEP_SECONDS - 1e-6)

// exe: weapons/fire/press-camera.md § How long it lasts — the clips' frames.
const SKILLS = [
  { name: '51 SUICIDE', skill: SKILL.SUICIDE, frames: 53, deed: 'pigRemoved' },
  { name: '54 PICK POCKET', skill: SKILL.PICK_POCKET, frames: 51, deed: 'stealFailed' },
  { name: '55 HIDE', skill: SKILL.HIDE, frames: 53, deed: 'hid' }
] as const

for (const { name, skill, frames, deed } of SKILLS) {
  test(`#1268 R1: ${name} puts the press view up at once and its clip on ten frames later`, { tag: '@nodata' }, () => {
    const one = skillScene(skill)
    one.use()
    // exe: weapons/fire/press-camera.md, 0x46950B, 0x469522 — mode 0x10 in the press.
    expect(one.engine.battle.view().pressing).toBe(true)
    one.step(stepOf(10) - 2)
    expect(one.clips()).toBe(0)
    // exe: 0x469751 — spent by `Pig::Attack`, not by the press.
    expect(amountOf(one.pig.carrying, skill)).toBe(HELD)
    one.step()
    // exe: 0x46937B, 0x46DBC3..0x46DBE2 — the tenth frame.
    expect(one.clips()).toBe(1)
    expect(amountOf(one.pig.carrying, skill)).toBe(HELD - 1)
  })

  test(`#1268 R1 R2: ${name} acts ${frames} frames after the fuse, as its press view ends`, { tag: '@nodata' }, () => {
    const one = skillScene(skill)
    one.use()
    one.step(stepOf(10 + frames) - 2)
    expect(one.deeds()).toEqual([])
    expect(one.engine.battle.view().pressing).toBe(true)
    one.step()
    // exe: weapons/fire/press-camera.md, 0x473600, 0x473638 — the end of the clip.
    expect(one.deeds()).toContain(deed)
    // …and the view comes down in the step after (0x4951D2), its own clock counted
    // ahead of the hands; 55 hands the camera to nobody, so its view stays
    // (0x494632..0x494641).
    one.step(2)
    expect(one.engine.battle.view().pressing).toBe(skill === SKILL.HIDE)
  })
}

test('#1268 R2: the whistle of 54 and the strain of 55 move with the clip', { tag: '@nodata' }, () => {
  const { pig } = skillScene(SKILL.PICK_POCKET)
  const heard: BattleEvent[] = []
  const say = (event: BattleEvent): void => void heard.push(event)
  const clips = Array.from({ length: 100 }, (_, index) => ({ frameCount: framesOf(index) }))
  const world = { pigs: () => [pig], clips, random: () => 0 }
  const pockets = createPockets(world, say)
  const hides = createHide({ ...world, objects: [], pickups: () => [], claimId: () => 1, pose: NO_POSE, training: false }, say)
  // exe: anim/audio-events.md — the key-frames' phases, 640 and 2310.
  for (const { gesture, kind, frames } of [
    { gesture: pockets, kind: 'whistled', frames: 10 + (51 * 640) / 4096 },
    { gesture: hides, kind: 'strained', frames: 10 + (53 * 2310) / 4096 }
  ]) {
    gesture.begin(pig)
    for (let step = 1; step < stepOf(frames); step++) gesture.update(STEP_SECONDS)
    expect(heard.some((event) => event.kind === kind), kind).toBe(false)
    gesture.update(STEP_SECONDS)
    expect(heard.some((event) => event.kind === kind), kind).toBe(true)
  }
})

/** 4 SWORD, a blade the kit does not hold without limit. */
const SWORD = 4

test('#1268 R6: a swing waits for the end of the pig\'s shout, however long', { tag: '@nodata' }, () => {
  const one = skillScene(SWORD)
  one.use()
  one.engine.battle.setSpeaking(true)
  one.step(FUSE_STEPS * 4)
  // exe: speech/line-handle.md, 0x46DBD6 — the fuse out, the line up: no `Pig::Attack`.
  expect(one.clips()).toBe(0)
  expect(amountOf(one.pig.carrying, SWORD)).toBe(HELD)
  expect(one.engine.battle.view().mayAct).toBe(false)
  one.engine.battle.setSpeaking(false)
  one.step()
  expect(one.clips()).toBe(1)
  // The wait is none of the clip: its first blow is where it always was.
  expect(one.deeds()).toEqual([])
  one.until(() => one.deeds().includes('whoosh'), 'the first blow')
})

test('#1268 R6: a line over before the fuse holds nothing up', { tag: '@nodata' }, () => {
  const one = skillScene(SWORD)
  one.use()
  one.engine.battle.setSpeaking(true)
  one.step(FUSE_STEPS / 2)
  one.engine.battle.setSpeaking(false)
  one.step(FUSE_STEPS / 2 - 2)
  expect(one.clips()).toBe(0)
  one.step()
  expect(one.clips()).toBe(1)
})

test('#1268 R6: a hit while the shout holds the swing calls it off', { tag: '@nodata' }, () => {
  const one = skillScene(SWORD)
  one.use()
  one.engine.battle.setSpeaking(true)
  one.step(FUSE_STEPS * 2)
  hurtPig(one.pig, 1, false, one.engine.battle.announce)
  one.engine.battle.setSpeaking(false)
  one.step(FUSE_STEPS * 4)
  // exe: 0x467BE8 — the shot is pending for as long as the line lasts.
  expect(one.clips()).toBe(0)
  expect(amountOf(one.pig.carrying, SWORD)).toBe(HELD)
})
