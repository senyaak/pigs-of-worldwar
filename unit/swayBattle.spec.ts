// PHASE 002 (domain) — THE SWAY ON A PIG (#1862): whole headless battles with the
// aim view held. The steps themselves are unit/sway.spec.ts.
//
// `[exe]`, the disasm repo: `weapons/fire/sights-sway.md`, 0x495470.

import { expect, test } from '@playwright/test'

import { AIM_LIMIT, AIM_UNITS } from '../src/lib/game/aim'
import type { BrainPort } from '../src/lib/game/brainPort'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { ANIM, createLocomotion } from '../src/lib/game/locomotion'
import { SKILL } from '../src/lib/game/skills'
import { draw, mountAhead, pressFire, shotBattle } from './shotBattle'
import type { ShotBattle, ShotBattleSetup } from './shotBattle'

const HEAVY_M_GUN = 45
/** Twelve steps of the battle are five of the exe's 40 ms passes. */
const FIVE_PASSES = 12
const SECOND = Math.round(1 / STEP_SECONDS)

/** The aim and the heading, 4096ths of a turn. */
interface Sight {
  aim: number
  turn: number
}

const sightOf = (one: ShotBattle): Sight => ({
  aim: one.engine.battle.view().aimAngle,
  turn: (one.shooter.heading * AIM_UNITS) / (2 * Math.PI)
})

/** A pig with `skill` out. */
const armed = (skill: number, setup: ShotBattleSetup = {}): ShotBattle => {
  const one = shotBattle(setup)
  draw(one, skill)
  return one
}

/** …and the aim key held. */
const sighted = (skill: number, setup: ShotBattleSetup = {}): ShotBattle => {
  const one = armed(skill, setup)
  one.engine.battle.setSighting(true)
  return one
}

/** What each of so many steps moved the sights by. */
const moves = (one: ShotBattle, steps: number): Sight[] =>
  Array.from({ length: steps }, () => {
    const was = sightOf(one)
    one.step()
    const now = sightOf(one)
    return { aim: now.aim - was.aim, turn: now.turn - was.turn }
  })

const largest = (seen: Sight[]): number => Math.max(...seen.map(({ aim, turn }) => Math.round(Math.max(Math.abs(aim), Math.abs(turn)))))

/** Nothing moves them in two seconds. */
const expectStill = (one: ShotBattle): void => {
  const was = sightOf(one)
  one.step(2 * SECOND)
  expect(sightOf(one)).toEqual(was)
}

test('R1 both axes step by themselves, a whole 1 or 2 of 4096 at a time, 25 times a second at most', { tag: '@nodata' }, () => {
  const seen = moves(sighted(SKILL.RIFLE), 2 * SECOND)
  for (const axis of ['aim', 'turn'] as const) {
    const steps = seen.map((one) => one[axis]).filter((one) => Math.abs(one) > 1e-6)
    // exe: 0x495526, 0x495675; § The step — three pictures in four move an axis.
    expect(steps.length, axis).toBeGreaterThan(25)
    expect(steps.length, axis).toBeLessThanOrEqual(50)
    for (const step of steps) {
      expect(Math.abs(step - Math.round(step)), axis).toBeLessThan(1e-6)
      expect(Math.abs(Math.round(step)), axis).toBeLessThanOrEqual(2)
    }
    expect(new Set(steps.map((one) => Math.sign(one))).size, `${axis} goes both ways`).toBe(2)
  }
})

test('R1 a held key adds to it', { tag: '@nodata' }, () => {
  const [alone, keyed] = [sighted(SKILL.RIFLE), sighted(SKILL.RIFLE)]
  keyed.engine.battle.setAim(1)
  keyed.engine.battle.setIntent(0, 1, true)
  for (const one of [alone, keyed]) one.step(FIVE_PASSES)
  // exe: 0x495B5A..0x495B6D — five passes of a key are 1 to 5, over the same sway.
  expect(sightOf(keyed).aim - sightOf(alone).aim).toBeCloseTo(15, 6)
  expect(sightOf(keyed).turn - sightOf(alone).turn).toBeCloseTo(15, 6)
})

test('R2 the steps add up, nothing pulls them back, and the aim’s own limit holds', { tag: '@nodata' }, () => {
  const one = armed(SKILL.RIFLE)
  const { battle } = one.engine
  battle.setAim(1)
  one.until('the aim at its stop', () => battle.view().aimAngle === AIM_LIMIT, 10)
  battle.setAim(0)
  battle.setSighting(true)
  const aims = moves(one, 30 * SECOND).reduce<number[]>((at, { aim }) => [...at, at[at.length - 1] + aim], [AIM_LIMIT])
  // exe: 0x46A821..0x46A846
  expect(Math.max(...aims)).toBe(AIM_LIMIT)
  expect(Math.min(...aims)).toBeLessThan(AIM_LIMIT - 20)
  // Let go, it stays where it had wandered to.
  battle.setSighting(false)
  expectStill(one)
})

for (const [how, again] of [
  ['the key let go and pressed', (one: ShotBattle) => {
    one.engine.battle.setSighting(false)
    one.step()
    one.engine.battle.setSighting(true)
  }],
  // exe: 0x49205F — the pause closes onto the ordinary view, and the key brings the
  // sights up afresh.
  ['a pause', (one: ShotBattle) => {
    one.engine.battle.pauseOpened()
    one.engine.battle.pauseClosed()
  }]
] as const) {
  test(`R3 it grows while the key is held, and after ${how} starts small, from where the aim was`, { tag: '@nodata' }, () => {
    const one = sighted(SKILL.RIFLE)
    one.step(20 * SECOND)
    // exe: § The step — up to 7 from the 500th picture on.
    expect(largest(moves(one, 2 * SECOND))).toBeGreaterThan(5)
    const { aim } = sightOf(one)
    again(one)
    // exe: 0x492ECF
    expect(largest(moves(one, 2 * SECOND))).toBeLessThanOrEqual(2)
    expect(Math.abs(sightOf(one).aim - aim), 'not put back to level').toBeLessThan(Math.abs(aim))
  })
}

for (const skill of [SKILL.RIFLE, SKILL.SNIPER_RIFLE, SKILL.MEDIC_DART]) {
  test(`R5 a shot of ${skill} leaves along the last aim seen, and the press ends the sway`, { tag: '@nodata' }, () => {
    const one = sighted(skill)
    one.step(5 * SECOND)
    const seen = sightOf(one)
    expect(seen.aim).not.toBe(0)
    pressFire(one)
    // exe: 0x469477, 0x4694CF — the press takes the rifle cam down.
    expect(sightOf(one)).toEqual(seen)
    one.until('the round away', () => one.engine.shots.live().length > 0, 5)
    expect(sightOf(one)).toEqual(seen)
    const [{ vx, vy, vz }] = one.engine.shots.live()
    // exe: 0x47A2B6 — the aim, and the pig's heading.
    expect((Math.atan2(-vy, Math.hypot(vx, vz)) * AIM_UNITS) / (2 * Math.PI)).toBeCloseTo(seen.aim, 0)
    expect((Math.atan2(vx, vz) * AIM_UNITS) / (2 * Math.PI)).toBeCloseTo(seen.turn, 0)
  })
}

test('R6 the pig’s feet do not turn with it', { tag: '@nodata' }, () => {
  const one = sighted(SKILL.RIFLE)
  const was = one.shooter.heading
  for (let at = 0; at < 2 * SECOND; at++) {
    one.step()
    // exe: 0x46C378..0x46C395
    expect(one.engine.anim.wornBy(one.shooter).index).not.toBe(ANIM.TURN)
  }
  expect(one.shooter.heading).not.toBe(was)
})

test.describe('R7 nobody else sways', () => {
  test('a gun with the aim key up', { tag: '@nodata' }, () => expectStill(armed(SKILL.RIFLE)))

  test('a grenade down the throw camera', { tag: '@nodata' }, () => {
    // exe: 0x495479 — camera mode 0x0E alone.
    const one = sighted(SKILL.GRENADE)
    one.step()
    expect(one.now().sighting).toBe(true)
    expectStill(one)
  })

  test('a pillbox down its barrel cam', { tag: '@nodata' }, () => {
    const one = shotBattle({ objects: [mountAhead('PILLBOX', 0)] })
    one.engine.indoors.seat(one.shooter, one.engine.indoors.all()[0], createLocomotion(one.engine.query, 0, 0, 0))
    draw(one, HEAVY_M_GUN, false)
    one.engine.battle.setSighting(true)
    one.step()
    expect(one.now().scoped).toBe(true)
    expectStill(one)
  })

  test('a network game', { tag: '@nodata' }, () => {
    // exe: 0x47FC1F..0x47FC21
    const one = sighted(SKILL.RIFLE, { networkGame: true })
    one.step()
    expect(one.now().scoped).toBe(true)
    expectStill(one)
  })

  test('the computer’s pig', { tag: '@nodata' }, () => {
    // exe: weapons/fire/stale-remembered-modes.md § The computer's turn — its input
    // word never has the aim key in it. Here the key is held for it all the same.
    const idle: BrainPort = { ask: () => {}, answer: () => null, thinking: () => true, drop: () => {}, reset: () => {}, close: () => {} }
    const one = sighted(SKILL.RIFLE, { brain: idle })
    one.step()
    expect(one.engine.battle.situation().computerTurn).toBe(true)
    expectStill(one)
  })
})
