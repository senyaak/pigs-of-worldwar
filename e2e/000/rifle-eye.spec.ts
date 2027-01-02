// PHASE 000 — WHERE THE RIFLE'S SIGHTS STAND ON A POSED PIG (#1874): beside the
// hand that holds the gun, by the aim, and how far a breath moves them.
//
// `[exe]`, the disasm repo: `weapons/fire/rifle-cam.md` (the camera at bone 5 plus
// (44, 32, 0), 0x4A2E72..0x4A2EC0) and `library/finer-ground.md` § Where the two
// cams stand, whose script runs the library's own pose over the shipped clips.
// Headless on the proving ground, the real art and the real clips: no window.

import { expect, test } from '@playwright/test'

import { OFF_THE_LINE_Z, benchInstalled, inHand, openBench, pressFire, standAt, stepUntil } from '../bench'
import type { Bench } from '../bench'
import { GAME_DIR } from '../launch'
import { STEP_SECONDS } from '../../src/lib/game/engine'
import type { Point } from '../../src/lib/game/pose'
import { SKILL } from '../../src/lib/game/skills'
import { magnification, targetFocal } from '../../src/lib/game/zoom'

/** 45° in the aim's 4096ths of a turn. */
const EIGHTH = 512

test.skip(!benchInstalled(), `no game at ${GAME_DIR}`)

const aimOf = ({ engine }: Bench): number => engine.battle.view().aimAngle

/** The rifle out and the sights up, aimed at `aim` and held there: in a network
 * game, where the sway does not take them off it (0x47FC21). */
async function sightsAt(aim: number): Promise<Bench> {
  const bench = await openBench({ networkGame: true })
  const { engine } = bench
  inHand(bench, SKILL.RIFLE)
  engine.battle.setSighting(true)
  engine.update(STEP_SECONDS)
  const way = Math.sign(aim - aimOf(bench))
  // The key's step grows while it is held: let go for a frame near the end, so
  // that the last ones are small.
  for (let step = 0; (aim - aimOf(bench)) * way > 0; step++) {
    expect(step, `the aim never came to ${aim}`).toBeLessThan(2000)
    const near = Math.abs(aim - aimOf(bench)) < 80
    engine.battle.setAim(near && step % 4 > 1 ? 0 : way)
    engine.update(STEP_SECONDS)
  }
  engine.battle.setAim(0)
  // The height is a third of the way closer every frame: two seconds rest it.
  for (let step = 0; step < 2 / STEP_SECONDS; step++) engine.update(STEP_SECONDS)
  expect(Math.abs(aimOf(bench) - aim), `aimed at ${aimOf(bench)}`).toBeLessThanOrEqual(8)
  return bench
}

interface Eye {
  up: number
  ahead: number
  aside: number
}

/** The eye from the pig: over its feet, in front of its middle and to its side. */
function eyeFrom({ engine, pig }: Bench): Eye {
  const eye: Point | null = engine.battle.view().eye
  if (eye === null) throw new Error('the sights are not up')
  const [x, z] = [eye.x - pig.position.x, eye.z - pig.position.z]
  const [sin, cos] = [Math.sin(pig.heading), Math.cos(pig.heading)]
  // A pig's place is its feet, Y down.
  return { up: pig.position.y - eye.y, ahead: x * sin + z * cos, aside: x * cos - z * sin }
}

/** The eye on every step of one breath and a little: clip 27, 36 frames of 1/25 s.
 * exe: weapons/fire/rifle-cam.md § The breath. */
function breathOf(bench: Bench): Eye[] {
  return Array.from({ length: Math.ceil(1.5 / STEP_SECONDS) }, () => {
    bench.engine.update(STEP_SECONDS)
    return eyeFrom(bench)
  })
}

/** Where the breath starts from, its hip unturned and its body lowest. */
const restedEye = (bench: Bench): Eye =>
  breathOf(bench).reduce((least, eye) => (Math.abs(eye.aside) > Math.abs(least.aside) ? eye : least))

/** DIFFERS: every pig's body stands this much higher over its feet than the exe's,
 * which puts the model's origin 65 and half the clip's own offset over them
 * (`anim/bone-point.md`, 0x44116B..0x4411C7), ours at a height measured off the
 * model. #1553 owns it, and with it this goes. */
const BODY_TOO_HIGH = 13

test('R1: beside the hand: 58 in front held level, and 206, 214 and 178 over the feet by the aim', async () => {
  // measured: library/finer-ground.md § Where the two cams stand and its script's
  // part 1, skill 7's row: over the feet, and in front of the middle.
  for (const [aim, up, ahead] of [[0, 206, 58], [EIGHTH, 214, 17], [-EIGHTH, 178, 77]]) {
    const eye = restedEye(await sightsAt(aim))
    expect(Math.abs(eye.up - BODY_TOO_HIGH - up), `aim ${aim}: ${eye.up} over the feet`).toBeLessThanOrEqual(2)
    expect(Math.abs(eye.ahead - ahead), `aim ${aim}: ${eye.ahead} ahead`).toBeLessThanOrEqual(2)
  }
})

test('R2: the sniper’s zoom stops at the distance from that same eye', async () => {
  const bench = await openBench()
  const { engine, pig, dummies } = bench
  for (const dummy of dummies) standAt(bench, dummy, dummy.position.x, OFF_THE_LINE_Z)
  // exe: weapons/fire/scope-zoom-limit.md — 0x4A0550 starts at the camera's own
  // place (0x4A0723..0x4A0751): 58 in front of the pig, and 80 short of the
  // dummy's middle is its box (movement/collision-box.md).
  const limit = 1500
  standAt(bench, dummies[0], pig.position.x + 58 + limit + 80, pig.position.z)
  inHand(bench, SKILL.SNIPER_RIFLE)
  engine.battle.setSighting(true)
  // The zoom creeps in by 32 a frame, 47 of them (0x495E75).
  for (let step = 0; step < 4 / STEP_SECONDS; step++) engine.update(STEP_SECONDS)
  const at = (z: number): number => magnification({ value: z, live: targetFocal(z), owed: 0 })
  expect(engine.battle.view().magnify).toBe(at(limit))
  // From the barrel's end, 115 further on, it would stop at less.
  expect(at(limit - 115)).toBeLessThan(at(limit))
})

for (const skill of [SKILL.RIFLE, SKILL.SNIPER_RIFLE]) {
  test(`#1862 R5: the round of ${skill} flies to what the cross was on, however the sights have swayed`, async () => {
    const bench = await openBench()
    const { engine, pig, dummies } = bench
    for (const dummy of dummies) standAt(bench, dummy, dummy.position.x, OFF_THE_LINE_Z)
    inHand(bench, skill)
    const from = pig.heading
    engine.battle.setSighting(true)
    for (let step = 0; step < 4 / STEP_SECONDS; step++) engine.update(STEP_SECONDS)
    const { eye, aimAngle } = engine.battle.view()
    if (eye === null) throw new Error('the sights are not up')
    const [pitch, yaw] = [(aimAngle * 2 * Math.PI) / 4096, pig.heading]
    expect(aimAngle, 'the aim swayed').not.toBe(0)
    expect(yaw, 'the heading swayed').not.toBe(from)
    pressFire(bench)
    stepUntil(bench, () => engine.shots.live().length > 0, 'the round leaves')
    const [round] = engine.shots.live()
    // Carried on to 3000 in front of the eye, and how far it is there from the middle
    // of the view. exe: weapons/fire/sights-sway.md § The shot goes where the picture
    // showed, 0x47A2B6 — along the view's own line, from the gun and not from the eye.
    const way = { x: Math.sin(yaw) * Math.cos(pitch), y: -Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) }
    const out = (at: Point): number => (at.x - eye.x) * way.x + (at.y - eye.y) * way.y + (at.z - eye.z) * way.z
    const speed = Math.hypot(round.vx, round.vy, round.vz)
    const on = 3000 - out(round)
    const at = { x: round.x + (round.vx / speed) * on, y: round.y + (round.vy / speed) * on, z: round.z + (round.vz / speed) * on }
    const off = Math.hypot(at.x - eye.x - way.x * 3000, at.y - eye.y - way.y * 3000, at.z - eye.z - way.z * 3000)
    // Within the breath and the firing clip's own hand: under half of a pig's half width.
    expect(off, 'off the cross at 3000').toBeLessThan(40)
  })
  
}

test('R3: a breath lifts the view by no more than 1.5', async () => {
  const seen = breathOf(await sightsAt(0))
  const swing = (of: (eye: Eye) => number): number => Math.max(...seen.map(of)) - Math.min(...seen.map(of))
  // exe: _d3d.dll 0x10011A80 — of the standing clip only where the root is, up and down alone.
  expect(swing((eye) => eye.up)).toBeLessThanOrEqual(1.5)
  expect(swing((eye) => eye.up), 'it does breathe').toBeGreaterThan(0)
  // KNOWN SHORT: the exe's goes 0 forward and 0 to the side. Ours turns the arms by
  // the standing clip's hip as well (lib/game/clipPose.ts), which #1918 owns;
  // the exe takes the aim clip's alone (0x10011ABA).
  expect(Math.round(swing((eye) => eye.ahead))).toBe(3)
  expect(Math.round(swing((eye) => eye.aside))).toBe(5)
})
