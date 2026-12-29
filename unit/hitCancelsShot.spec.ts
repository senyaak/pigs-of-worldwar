// PHASE 002 (domain) — a hit during a single shot's fuse calls the shot off,
// and starts the count of frames outside the box again.
//
// Read whole in `damage/hit-cancels-attack.md` (the disasm repo): on every
// call of `Pig::TakeDamage` with an amount that is not exactly 0, whatever
// the cause, the arm 0x467BD6..0x467C02 clears the shot pending between the
// press and the fire (0x467BE8) and the count of frames outside the box
// (0x467BF4); an amount of exactly 0 jumps past the arm (0x467B7F). The
// pig's update calls `Pig::Attack` only while that pending shot is up
// (0x46DBC3, `speech/line-handle.md`), so the shot never leaves.
//
// Each hurt here is dealt by the real `hurtPig` on the battle's real bus and
// listener, into the real attack (lib/game/attack.ts) and the real walk home
// (lib/game/walkHome.ts); the rest of the battle is stubbed quiet.

import { expect, test } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import type { Attack, AttackParts } from '../src/lib/game/attack'
import type { Anim } from '../src/lib/game/anim'
import type { BattleCore } from '../src/lib/game/battle/core'
import { listen } from '../src/lib/game/battle/listeners'
import { createState } from '../src/lib/game/battle/state'
import { NO_BODY } from '../src/lib/game/body'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { TRAINING_FLOOR, hurtPig } from '../src/lib/game/health'
import type { Lobs } from '../src/lib/game/lobs'
import { createLocomotion } from '../src/lib/game/locomotion'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { createScoreboard } from '../src/lib/game/scoreboard'
import { FIRE_FUSE } from '../src/lib/game/shot'
import type { Sights } from '../src/lib/game/sights'
import { SKILL } from '../src/lib/game/skills'
import type { Strikes } from '../src/lib/game/strikes'
import { STAND_OUTSIDE, createWalkHome } from '../src/lib/game/walkHome'
import type { WalkHome } from '../src/lib/game/walkHome'
import { terrain } from './fixture'
import { noEjects } from './quietWalk'

/** Outside the box (±0x3000) and inside the bound (±0x3DFF): where a pig
 * thrown past the line stands and counts (`terrain/boundary.md`). */
const OUTSIDE_X = -13000

/** Steps of the engine in the fuse: ten of the exe's frames (0x46937B). */
const FUSE_STEPS = Math.round(FIRE_FUSE / STEP_SECONDS)
/** …and in the wait before a pig outside sets off home (0x46CE84). */
const STAND_STEPS = Math.round(STAND_OUTSIDE / STEP_SECONDS)

interface Scene {
  game: Game
  /** The acting pig, holding 7 RIFLE. */
  shooter: Pig
  /** A pig of the other side, standing outside the box. */
  outside: Pig
  attack: Attack
  home: WalkHome
  /** Rounds the rifle put in the air. */
  fired: () => number
  /** Press FIRE: the press is answered at once, as `fireButton` does. */
  press: () => void
  /** One engine step: the fuse and the count of frames outside. */
  step: (count?: number) => void
  /** Hurt a pig through the real `hurtPig`, onto the battle's bus. */
  hurt: (pig: Pig, amount: number) => void
}

const scene = (training = false): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['shooter'] },
      { name: 'B', pigNames: ['outside'] }
    ],
    spawns: [
      { x: 0, z: 0, y: 0, heading: 0, body: NO_BODY },
      { x: OUTSIDE_X, z: 0, y: 0, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const pigs = game.players.flatMap((player) => player.pigs)
  const [shooter, outside] = pigs
  shooter.holding = SKILL.RIFLE
  const query = terrain(() => 0)
  const bus = createBus()
  const state = createState(game, query, () => false)
  state.holding = SKILL.RIFLE
  let rounds = 0
  const quiet = { begin: () => false }
  const parts: AttackParts = {
    shots: {
      fire: () => {
        rounds++
        return true
      },
      busy: () => false,
      bursting: () => false
    } as unknown as AttackParts['shots'],
    grenades: { parked: () => false, thrown: () => 0, live: () => 0 } as unknown as Lobs,
    swings: { begin: () => false } as unknown as Strikes,
    heals: quiet as unknown as AttackParts['heals'],
    pockets: quiet,
    hides: quiet,
    sacrifice: quiet,
    firstAid: quiet,
    shockwave: quiet,
    jetpack: { begin: () => false, bailable: () => false, bail: () => false, live: () => false },
    guided: { launch: () => false, detonate: () => false, live: () => false },
    sights: { refuse: () => {}, angle: () => 0 } as unknown as Sights,
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: [],
    bark: () => {}
  }
  const attack = createAttack(parts)
  const home = createWalkHome({
    pigs: () => pigs,
    query,
    obstacles: { ...NO_OBSTACLES, live: () => [] },
    training,
    riding: () => false,
    outOfPhysics: (pig) => pig.gone,
    tumbles: {
      has: () => false,
      aloft: () => false,
      adopt: () => {},
      flight: () => undefined,
      drop: () => {}
    },
    wear: () => {},
    worn: () => null,
    soaked: () => 0,
    mad: () => false,
    asks: () => null,
    emit: bus.emit
  })
  listen({
    game,
    query,
    bus,
    emit: bus.emit,
    everyone: () => pigs,
    state,
    attack,
    // The skills with a fuse of their own are unit/hitCallsOffSkill.spec.ts's.
    swings: { hurt: () => {} },
    heals: { hurt: () => {} },
    firstAid: { hurt: () => {} },
    shockwave: { hurt: () => {} },
    walkHome: home,
    training,
    scoreboard: createScoreboard(),
    ejects: noEjects()
  } as unknown as BattleCore)
  const loco = createLocomotion(query, 0, 0, 0)
  return {
    game,
    shooter,
    outside,
    attack,
    home,
    fired: () => rounds,
    press: () => {
      attack.press()
      attack.begin(shooter, SKILL.RIFLE)
    },
    step: (count = 1) => {
      for (let k = 0; k < count; k++) {
        attack.update(STEP_SECONDS, shooter, SKILL.RIFLE)
        home.update(STEP_SECONDS, { acting: shooter, walkAway: false, loco, fall: () => {}, stepsTo: () => {} })
      }
    },
    hurt: (pig, amount) => void hurtPig(pig, amount, training, bus.emit)
  }
}

// ---- R1 a hit during a single shot's fuse cancels the shot ----

test('R1 the rifle fires at the end of its fuse when nothing hurts the pig', { tag: '@nodata' }, () => {
  const one = scene()
  one.press()
  one.step(FUSE_STEPS + 5)
  // exe: weapons/fire/pig-fire-does-not-fire.md, 0x46937B, 0x46DBE2 — ten
  // frames, then `Pig::Attack`.
  expect(one.fired()).toBe(1)
})

test('R1 WHEN the pig is hurt for 1 point or more between its FIRE press and its shot THEN no shot leaves', { tag: '@nodata' }, () => {
  const one = scene()
  one.press()
  one.step(Math.floor(FUSE_STEPS / 2))
  expect(one.attack.busy()).toBe(true)
  one.hurt(one.shooter, 1)
  one.step(FUSE_STEPS * 10)
  // exe: damage/hit-cancels-attack.md, 0x467BE8 — the pending shot cleared;
  // speech/line-handle.md, 0x46DBC3 — no `Pig::Attack` without it.
  expect(one.fired()).toBe(0)
  expect(one.attack.busy()).toBe(false)
})

test('R1 WHEN the pig is hurt while its line holds the shot after the fuse THEN no shot leaves', { tag: '@nodata' }, () => {
  const one = scene()
  one.press()
  one.attack.setSpeaking(true)
  one.step(FUSE_STEPS * 3)
  expect(one.fired()).toBe(0)
  one.hurt(one.shooter, 3)
  one.attack.setSpeaking(false)
  one.step(FUSE_STEPS)
  // exe: speech/line-handle.md, 0x46DBC3..0x46DBD6 — the fuse sits at 0 while
  // the line plays, the shot still pending; 0x467BE8 clears it.
  expect(one.fired()).toBe(0)
})

test('R1 WHEN the pig is hurt for exactly 0 THEN the shot leaves as it would', { tag: '@nodata' }, () => {
  const one = scene()
  one.press()
  one.step(Math.floor(FUSE_STEPS / 2))
  one.hurt(one.shooter, 0)
  one.step(FUSE_STEPS)
  // exe: damage/hit-cancels-attack.md, 0x467B7F — an amount of 0 jumps past
  // the arm.
  expect(one.fired()).toBe(1)
})

test('R1 a hit on another pig leaves the shooter\'s shot alone', { tag: '@nodata' }, () => {
  const one = scene()
  one.press()
  one.step(Math.floor(FUSE_STEPS / 2))
  one.hurt(one.outside, 5)
  one.step(FUSE_STEPS)
  // exe: 0x467BE8 clears the HURT pig's own pending shot, nobody else's.
  expect(one.fired()).toBe(1)
})

// ---- R2 a hit restarts the out-of-bounds count ----

/** Stand `outside` most of the wait, hurt it for `amount`, and say whether it
 * has set off home after as many steps again. */
const waitAfterHurt = (one: Scene, amount: number): boolean => {
  const before = STAND_STEPS - 20
  one.step(before)
  expect(one.home.walking(one.outside)).toBe(false)
  one.hurt(one.outside, amount)
  // Past the whole wait counted from the start, short of it from the hurt.
  one.step(40)
  return one.home.walking(one.outside)
}

test('R2 a pig outside the box sets off home after its wait when nothing hurts it', { tag: '@nodata' }, () => {
  const one = scene()
  one.step(STAND_STEPS + 20)
  // exe: terrain/boundary.md, 0x46CE84 — past 0x32 frames, the search.
  expect(one.home.walking(one.outside)).toBe(true)
})

test('R2 WHEN a pig outside the box is hurt for 1 point or more THEN its frames-outside count starts again from 0', { tag: '@nodata' }, () => {
  const one = scene()
  // exe: damage/hit-cancels-attack.md, 0x467BF4; terrain/boundary.md — the
  // count zeroed, so the fifty frames are stood again from the hurt.
  expect(waitAfterHurt(one, 1)).toBe(false)
  one.step(STAND_STEPS)
  expect(one.home.walking(one.outside)).toBe(true)
})

test('R2 WHEN the training ground holds the hurt pig at one point THEN its count starts again all the same', { tag: '@nodata' }, () => {
  const one = scene(true)
  one.outside.health = TRAINING_FLOOR
  // exe: 0x467BF4 runs before the subtraction and the training floor
  // (0x467C03, 0x467C76; `damage/training-floor.md`): the health does not
  // move, and the count is zeroed anyway.
  expect(waitAfterHurt(one, 5)).toBe(false)
  expect(one.outside.health).toBe(TRAINING_FLOOR)
})

test('R2 WHEN a pig outside the box is hurt for exactly 0 THEN its count runs on', { tag: '@nodata' }, () => {
  const one = scene()
  // exe: 0x467B7F — an amount of 0 jumps past the arm.
  expect(waitAfterHurt(one, 0)).toBe(true)
})
