// PHASE 002 (domain) — THROWN WITH A WEAPON IN THE HAND, WHILE NOBODY DRIVES (#970):
// the acting pig sent off the one it is pressed into (lib/game/battle/dropAndShove.ts)
// or thrown by its own blast goes through the water as a driven pig does. A whole
// headless engine on flat fixture ground; no installation.
//
// `[exe]`, the disasm repo: the pig's update runs in every mode (0x4A8982), and so
// does the splash a flight ends in (`water/splash.md`, 0x4714AF → 0x470190): the
// skill stays in the hand, a draw is over at once and the weapon channel is cleared.
// The swim to the shore is the ordinary walk (`terrain/boundary.md` § How it walks),
// whose step to dry ground poses the weapon (`weapons/fire/may-act.md`, 0x46BE63).

import { expect, test } from '@playwright/test'

import { STEP_SECONDS } from '../src/lib/game/engine'
import { answerPlain } from '../src/lib/game/landing'
import { ANIM } from '../src/lib/game/locomotion'
import { SKILL } from '../src/lib/game/skills'
import { weaponOf } from '../src/lib/game/weapons'
import { SHORE, drawn, scene, swimming } from './waterScene'
import type { Scene } from './waterScene'

const AIMING = weaponOf(SKILL.RIFLE).aimClip

/** Its flight is over, in the water. */
const landedWet = (one: Scene): void =>
  one.until(() => swimming(one) && one.engine.battle.view().loco.airborne === null, 'it is in the water')

/** A mate comes down pressed into the acting pig, on its dry side: both are sent off,
 * the acting pig over the water, and the settle beat holds the turn. */
const pressed = (one: Scene): void => {
  const { bus, engine, game, pig } = one
  const mate = game.players[0].pigs[1]
  mate.position = { x: pig.position.x + 60, y: pig.position.y, z: pig.position.z }
  answerPlain(mate, { flying: false, speed: 10, onObject: false, surface: 0 }, bus.emit)
  one.step()
  expect(engine.battle.view().loco.airborne, 'it is sent off').not.toBeNull()
  expect(engine.battle.situation().locked, 'nobody drives').toBe(true)
}

test('WHEN it is sent off into the water THEN it swims with the weapon in its hand and its arms down, and has it up ashore', { tag: '@nodata' }, () => {
  const one = scene(SHORE + 40, { mates: 1 })
  const { engine, game, pig } = one
  one.take(SKILL.RIFLE)
  drawn(one)
  one.step(2)
  expect(one.worn().arms, 'up on the shore').toBe(AIMING)
  pressed(one)
  landedWet(one)
  one.step(2)
  // exe: 0x47030A..0x470313, and nobody puts the weapon away (0x469090's callers).
  expect(one.worn()).toEqual({ clip: ANIM.SWIM, arms: -1, holding: SKILL.RIFLE })
  one.until(() => !engine.battle.situation().locked, 'the turn is handed back')
  one.step(2)
  expect(game.currentPig).toBe(pig)
  expect(swimming(one), 'ashore').toBe(false)
  // exe: 0x46BE63.
  expect(one.worn()).toMatchObject({ arms: AIMING, holding: SKILL.RIFLE })
})

test('WHEN it is sent off into the water in the middle of a draw THEN the draw is over there', { tag: '@nodata' }, () => {
  const one = scene(SHORE + 40, { mates: 1 })
  const { engine } = one
  one.take(SKILL.RIFLE)
  expect(engine.battle.view().readying, 'being drawn').toBeGreaterThan(0)
  pressed(one)
  landedWet(one)
  one.step()
  // exe: 0x4702B1..0x4702E1.
  expect(engine.battle.view().readying).toBe(0)
  expect(one.worn().holding).toBe(SKILL.RIFLE)
})

test('WHEN its own blast throws it into the water THEN its arms are down there', { tag: '@nodata' }, () => {
  const one = scene(SHORE + 40)
  const { engine, pig } = one
  one.take(SKILL.BAZOOKA)
  drawn(one)
  one.press()
  engine.battle.setFiring(false, false)
  one.until(() => engine.battle.view().aftermath !== null, 'the beat after the blow')
  expect(pig.holding).toBe(SKILL.BAZOOKA)
  engine.battle.fling(pig, { vx: -800, vy: -800, vz: 0 })
  landedWet(one)
  one.step(2)
  expect(engine.battle.view().aftermath, 'in the beat yet').not.toBeNull()
  expect(one.worn()).toEqual({ clip: ANIM.SWIM, arms: -1, holding: SKILL.BAZOOKA })
})

test('WHEN the wait at its turn\'s end sends it off into the water THEN it swims there with nothing in its hand, and the turn passes', { tag: '@nodata' }, () => {
  const one = scene(SHORE + 40, { mates: 1 })
  const { engine, game, pig } = one
  one.take(SKILL.RIFLE)
  drawn(one)
  const mate = game.players[0].pigs[1]
  mate.position = { x: pig.position.x + 60, y: pig.position.y, z: pig.position.z }
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
  // exe: 0x49530B — asked by the wait, once the turn's end has put the weapon away
  // (0x494466), so the splash finds an empty hand.
  one.until(() => engine.battle.view().loco.airborne !== null, 'it is sent off')
  landedWet(one)
  one.step(2)
  expect(one.worn()).toEqual({ clip: ANIM.SWIM, arms: -1, holding: null })
  one.until(() => game.currentPig !== pig, 'the turn passes')
  expect(engine.query.isWater(pig.position.x, pig.position.z), 'ashore').toBe(false)
})
