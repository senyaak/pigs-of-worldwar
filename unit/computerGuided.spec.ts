// PHASE 002 (domain) — #684: A COMPUTER PIG WITH 16 GUIDED MISSILE.
//
// The computer lists and prices 16 as a straight gun, solves its pitch along
// the line to the target, and works the fire's keys against an aim
// `Pig::ChangeAimAngle` never lets under 0x200 (45°) with 16 drawn. Below a
// target about 44.6° up it never presses FIRE and the turn ends on its clock
// (`ai/guided-missile-aim.md`, in the disasm repo; docs/facts/exe-fixes.md).
// Headless, no Electron: the price alone, then whole battles on built ground
// with the engine's own brain (lib/game/grunt.ts) in the computer's seat.

import { expect, test } from '@playwright/test'

import type { FieldPig } from '../src/lib/game/ai'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { ONE_PLAYER, recordFor } from '../src/lib/game/classRecords'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { guidedPitch } from '../src/lib/game/guidedPatch'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { maxHealthFor } from '../src/lib/game/health'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import type { Patches } from '../src/lib/game/patches'
import { isLobbedShot, priceShot } from '../src/lib/game/shotPrice'
import { SKILL } from '../src/lib/game/skills'
import type { Bone } from '../src/lib/formats/hir'
import { terrain, terrainBlocks } from './fixture'

// ---- R1: the price ----

/** A GRUNT on foot on flat ground, one player's game. */
const fieldPig = (id: number, side: number, z: number, health?: number): FieldPig => {
  const max = maxHealthFor(recordFor(0, ONE_PLAYER))
  return {
    id,
    side,
    nation: side,
    x: 0,
    y: 0,
    z,
    rank: 0,
    health: health === undefined ? max : health,
    maxHealth: max,
    inside: null,
    hidden: false,
    poisoned: false,
    frozen: false,
    mad: false,
    feetDown: true,
    swimming: false,
    kills: 0,
    dealt: 0
  }
}

const priceAt = (skill: number, d: number, health?: number): number => {
  const me = fieldPig(1, 1, 0)
  const target = fieldPig(2, 0, d, health)
  return priceShot({
    skill,
    me,
    inside: null,
    target,
    field: [me, target],
    round: 0,
    handovers: 0,
    players: 1,
    picked: null,
    centre: false,
    word: null,
    aside: null
  }).price
}

test('#684 R1: 16 is priced as a straight gun, 2400 + 6000 within 1536, above every other gun of 6..32 there', { tag: '@nodata' }, () => {
  // exe: ai/guided-missile-aim.md § Who hands 16 a shot — not in the lobbed set
  // (0x4428E4..0x44292C), so the straight piece.
  expect(isLobbedShot(SKILL.GUIDED_MISSILE)).toBe(false)
  // The row's damage over 4: 9600 / 4 = 2400 (`dwords 4C258C 1`). 17 shares
  // every other term with 16 (6..18, not 15, not 8, 9, 10, 13 or 14) and its
  // row's damage is 0, so at a target of 100 points, which neither kills,
  // the difference is the damage term alone.
  for (const d of [1000, 2000, 5000]) {
    expect(priceAt(SKILL.GUIDED_MISSILE, d, 100) - priceAt(17, d, 100), `at ${d}`).toBe(2400)
  }
  // +5000 within 1536 and +1000 within 4096, which 1536 also is
  // (0x442CA9..0x442D06): 15 ROCKET, the one gun of 6..18 left out of those
  // terms, shares the rest, its damage 6400 / 4 = 1600 against 16's 2400.
  const ROCKET = 15
  expect(priceAt(SKILL.GUIDED_MISSILE, 1000, 100) - priceAt(ROCKET, 1000, 100)).toBe(800 + 6000)
  expect(priceAt(SKILL.GUIDED_MISSILE, 2000, 100) - priceAt(ROCKET, 2000, 100)).toBe(800 + 1000)
  expect(priceAt(SKILL.GUIDED_MISSILE, 5000, 100) - priceAt(ROCKET, 5000, 100)).toBe(800)
  // Within 1536 above every other gun of 6..32 (11 SNIPER RIFLE 1280 + 6000,
  // 8 RIFLE BURST 480 + 7000, the most of the rest), a lob never kept there
  // (0x442952) — at a target a 16 kills, and one it does not.
  for (const health of [undefined, 100]) {
    const best = priceAt(SKILL.GUIDED_MISSILE, 1000, health)
    for (let skill = 6; skill <= 32; skill++) {
      if (skill === SKILL.GUIDED_MISSILE) continue
      expect(priceAt(skill, 1000, health), `skill ${skill}, health ${health}`).toBeLessThan(best)
    }
  }
})

// ---- R2, R3: whole battles ----

const STILL: ClipFrames[] = Array.from({ length: 100 }, () => ({ frameCount: 20, rotations: new Float32Array(20 * 45) }))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))

/** The turn's length: long enough for the mull, the turn, the draw and the
 * second's wait, short enough for a spec. The late drop at 5 s left is barred
 * with a skill in hand (`ai/late-drop.md` § The gate, 0x44169B). */
const TURN = 12

/** The ledge: flat ground to z = 0, a rise over one tile of 512 to `height`
 * (world units, up-positive), flat again beyond. */
const ledge = (height: number) => (_x: number, z: number): number => (z >= 512 ? height : 0)

interface Run {
  engine: Engine
  game: Game
  shooter: Pig
  target: Pig
  /** The turn clock on the last step before the handover, seconds, or null
   * while the turn has not passed. */
  clockAtHandover: number | null
  /** The highest aim the shooter held with 16 in hand, and the last. */
  aims: { high: number; last: number } | null
  /** The aim on the step a missile first left, or null for none. */
  launched: number | null
}

/**
 * The computer's GRUNT at z = −100 with its kit and one 16, an enemy at
 * z = 600 on a ledge `height` up (just past its edge, so the straight line
 * clears the rise), and side 0 played by the machine; the battle run until
 * the turn passes or `TURN` + 3 seconds go by.
 */
const play = (height: number, patches: Patches = SHIPPED_PATCHES): Run => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['one'] },
      { name: 'B', pigNames: ['two'] }
    ],
    spawns: [
      { x: 0, z: -100, heading: 0, body: NO_BODY },
      { x: 0, z: 600, y: -height, heading: Math.PI, body: NO_BODY }
    ],
    turnSeconds: TURN
  })
  game.cutTurnStart()
  const shooter = game.players[0].pigs[0]
  const target = game.players[1].pigs[0]
  shooter.carrying = [...shooter.carrying, { skill: SKILL.GUIDED_MISSILE, amount: 1 }]
  const shape = ledge(height)
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(shape), terrainArt: [], objects: [], clips: STILL, skeleton: SKELETON, map: 'SPEC', parachutes: false },
    bus: createBus(),
    onChanged: () => {},
    query: terrain(shape),
    computer: (side) => side === 0,
    patches
  })
  const run: Run = { engine, game, shooter, target, clockAtHandover: null, aims: null, launched: null }
  const steps = Math.round((TURN + 3) / STEP_SECONDS)
  let left = game.timeLeft
  for (let k = 0; k < steps && run.clockAtHandover === null; k++) {
    engine.update(STEP_SECONDS)
    if (game.handovers > 0) {
      run.clockAtHandover = left
      break
    }
    left = game.timeLeft
    const aim = engine.snapshot().aimAngle
    if (engine.guided.live() && run.launched === null) run.launched = aim
    if (shooter.holding === SKILL.GUIDED_MISSILE) {
      run.aims = { high: run.aims === null ? aim : Math.max(run.aims.high, aim), last: aim }
    }
  }
  return run
}

/** How many 16s the pig still carries. */
const missiles = (pig: Pig): number => {
  const slot = pig.carrying.find((one) => one.skill === SKILL.GUIDED_MISSILE)
  return slot === undefined ? 0 : slot.amount
}

/** The pitch of the line to a target `height` up and `flat` away, in 4096ths,
 * as the solver's straight branch takes it (0x4157BA..0x4157F3). */
const lineAt = (height: number, flat: number): number => Math.round((Math.atan2(height, flat) / (2 * Math.PI)) * 4096)

/** The target's flat distance in `play`. */
const FLAT = 700

/** R2's whole account of one battle. */
const expectStands = (run: Run): void => {
  // exe: ai/guided-missile-aim.md § The aim 16 actually holds — the draw's
  // end lifts the aim to 0x200 (0x46E7EE → 0x46A86D..0x46A88A), and every aim
  // key down after it is floored back there: it never rises, and stands at
  // 45° to the end of the turn.
  expect(run.aims).toEqual({ high: 0x200, last: 0x200 })
  // § The fire's pitch step against the floor — 0x400 on every step, the
  // press (0x448E94) never reached (0x448DBA): no missile, none spent.
  expect(run.launched).toBeNull()
  expect(missiles(run.shooter)).toBe(1)
  expect(run.target.health).toBe(maxHealthFor(recordFor(0, ONE_PLAYER)))
  // § What ends the turn — no plan change, no late drop with 16 in hand
  // (0x44169B), so the clock's run-out (0x48FFEB → 0x494430).
  expect(run.clockAtHandover).not.toBeNull()
  expect(run.clockAtHandover === null ? TURN : run.clockAtHandover).toBeLessThanOrEqual(STEP_SECONDS)
}

for (const height of [0, 500]) {
  test(`#684 R2: below 44.6° (a target ${height} up over ${FLAT}) the computer draws 16, holds it at 45°, never fires, and the turn ends on its clock`, { tag: '@nodata' }, () => {
    // Level ground, the solved pitch 0, and a ledge 500 up, 0x194: both under
    // 0x1F0, the aim key down on every step.
    expect(lineAt(height, FLAT)).toBeLessThan(0x1f0)
    expectStands(play(height))
  })
}

test('#684 R3: 44.6° or more above, the computer raises 16 to the solved pitch and fires', { tag: '@nodata' }, () => {
  // A ledge 1000 up over 700 flat: the line to the target 55° up, 626
  // (0x272), past 0x206.
  const solved = lineAt(1000, FLAT)
  expect(solved).toBeGreaterThan(0x206)
  const run = play(1000)
  // exe: ai/guided-missile-aim.md § The fire's pitch step against the floor —
  // 0x800, aim up, until within 0x10 (0x448D99), then the aim byte, and the
  // press once within 5 of the solved pitch (0x448DBA): the missile leaves
  // along that aim and one is spent.
  expect(run.launched).not.toBeNull()
  expect(Math.abs((run.launched === null ? Infinity : run.launched) - solved)).toBeLessThanOrEqual(5)
  expect(missiles(run.shooter)).toBe(0)
})

// ---- the patch, off in the shipped game ----

test('#684: the patch raises only 16’s pitch to the floor, and only when it is on', { tag: '@nodata' }, () => {
  const on = { ...SHIPPED_PATCHES, guidedPitch: true }
  // docs/facts/exe-fixes.md — the core hands the pitch on as solved.
  expect(guidedPitch(SHIPPED_PATCHES, SKILL.GUIDED_MISSILE, 0)).toBe(0)
  // exe-fix: ai/guided-missile-aim.md § The defect, for a fix — the floor
  // 0x200 (0x46A87C), the line the exe has for 28 MORTAR (0x4457A1, 0x446F48).
  expect(guidedPitch(on, SKILL.GUIDED_MISSILE, 0)).toBe(0x200)
  expect(guidedPitch(on, SKILL.GUIDED_MISSILE, -0x100)).toBe(0x200)
  expect(guidedPitch(on, SKILL.GUIDED_MISSILE, 0x272)).toBe(0x272)
  expect(guidedPitch(on, SKILL.RIFLE, 0)).toBe(0)
})

test('#684: with the patch on, the computer fires 16 at a level target, at 45°', { tag: '@nodata' }, () => {
  const run = play(0, { ...SHIPPED_PATCHES, guidedPitch: true })
  // exe-fix: the pitch raised to 0x200 meets the floored aim inside the
  // window of 5 (0x448DBA): the press, and the missile leaves at 45°.
  expect(run.launched).not.toBeNull()
  expect(Math.abs((run.launched === null ? Infinity : run.launched) - 0x200)).toBeLessThanOrEqual(5)
  expect(missiles(run.shooter)).toBe(0)
})
