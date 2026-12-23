// A COMPUTER PIG IN A TANK PRESSES 0x43 (#838): nothing is fired and the turn
// never ends, the exe's own defect, built as the exe has it
// (docs/facts/exe-fixes.md). In a whole headless engine on flat fixture ground,
// the shipped brain in the seat; which deed the brain lists and the hull it turns
// are unit/grunt.spec.ts's and unit/computerHull.spec.ts's.
//
// `[exe]`, the disasm repo: `ai/vehicle-blow.md` for the press and the lock,
// `turns/press-flag.md` for what lowers the flag, `objects/vehicle-collision.md`
// for the hull's size. Every loop here is bounded: the turn does not end.

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import type { BodyExtent } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { HandRow } from '../src/lib/game/handRow'
import { colliderPose } from '../src/lib/game/hullCollider'
import { hullBoxOf } from '../src/lib/game/hullBody'
import { leanStep } from '../src/lib/game/hullLean'
import { setDownInPlace } from '../src/lib/game/hullSetDown'
import type { Building } from '../src/lib/game/indoors'
import { mountCentre } from '../src/lib/game/mountCentre'
import { overlap } from '../src/lib/game/orientedBox'
import { pigBoxOn } from '../src/lib/game/pigBox'
import { HULL_SHAPES } from '../src/lib/game/vehicles'
import { createLocomotion } from '../src/lib/game/locomotion'
import { terrain, terrainBlocks } from './fixture'

const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: 20,
  rotations: new Float32Array(20 * 15 * 3)
}))
const BODY: BodyExtent = { footOffset: 160 }
/** The skill a pig in a vehicle blows with (exe: 0x441D3E). */
const BLOW = 0x43
const TURN_SECONDS = 30
/** Enough for the enemy to live through being run over. */
const HEALTH = 500
/** How far out along the nose the enemy stands on the roof: under the 300 of
 * 0x444EB7, and on the hull, whose nose is 352 out (exe:
 * objects/vehicle-collision.md, the TANK's row). */
const NOSE = 290
/** …and beside the hull, whose flank is 192 out: 80 is half the pig's box. */
const BESIDE = 280

const TANK = {
  id: 1,
  name: 'TANK',
  x: 0,
  y: 192,
  z: 0,
  yaw: 0,
  shape: SHAPE_BOX,
  flags: 0,
  box: { x: 640, y: 384, z: 384 },
  contents: null,
  fields: []
} as unknown as MapObject

/** How the ground falls away toward +z: 0.4 is 21.8 degrees. */
const HILL = 0.4

/**
 * A TANK with its nose down the hill, the computer's pig in it and an enemy on
 * the nose end of its roof; or, on level ground, an enemy at the same place of
 * its roof or on the ground beside it.
 */
type Where = 'nose' | 'level roof' | 'beside'

const scene = (where: Where, { airship = false, vehicle = 'TANK', chum = false } = {}) => {
  const ground = (_x: number, z: number): number => (where === 'nose' ? 4000 - z * HILL : 0)
  const game = new Game({
    players: [
      { name: 'A', pigNames: chum ? ['driver', 'chum'] : ['driver'] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [
      { x: 600, y: -ground(600, 0), z: 0, heading: 0, body: BODY },
      ...(chum ? [{ x: -BESIDE, y: -ground(-BESIDE, 0), z: 0, heading: 0, body: BODY }] : []),
      { x: 9000, y: -ground(9000, 9000), z: 9000, heading: 0, body: BODY }
    ],
    turnSeconds: TURN_SECONDS
  })
  const driver = game.players[0].pigs[0]
  const enemy = game.players[1].pigs[0]
  const query = terrain(ground)
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(ground),
      terrainArt: [],
      objects: [{ ...TANK, name: vehicle, y: ground(0, 0) + 192 } as MapObject],
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query,
    computer: (side) => side === 0,
    // A network game has no ambient airship (0x4916A3).
    networkGame: !airship
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  step(5)
  const heightOf = (x: number, z: number): number => query.height(x, z)
  const [hull] = engine.indoors.all()
  // Leaned with the ground as a hull that has been driven there is: one stood
  // there by the map leans four steps and no more (0x49E200).
  for (let k = 0; k < 200; k++) leanStep(hull.lean, hull.box, HULL_SHAPES[hull.kind], heightOf, 1)
  const { top, bottom } = setDownInPlace(hull, heightOf)
  hull.box.top = top
  hull.box.bottom = bottom
  engine.indoors.seat(driver, hull, createLocomotion(query, driver.position.x, driver.position.z, 0))
  if (where === 'beside') enemy.position = { x: BESIDE, y: query.height(BESIDE, 0), z: 0 }
  else enemy.position = { x: 0, y: roofAt(hull), z: NOSE }
  enemy.health = HEALTH
  game.cutTurnStart()
  const until = (what: string, done: () => boolean, limit = 500): void => {
    for (let k = 0; k < limit && !done(); k++) step()
    expect(done(), what).toBe(true)
  }
  return { game, engine, driver, enemy, heard, step, until, now: () => engine.snapshot() }
}

/** Where the soles of a pig are that stands clear on the hull's nose end: its
 * box brought down to the hull's (exe: movement/collision-box.md, 0x4798B0). */
const roofAt = (hull: Building): number => {
  const shape = HULL_SHAPES[hull.kind]
  const box = hullBoxOf(colliderPose(hull), shape)
  let feet = mountCentre(hull).y - 1000
  while (!overlap(pigBoxOn({ x: 0, y: feet + 1, z: NOSE }), box)) feet++
  return feet
}

/** On to the frame the shipped brain has taken 0x43 in hand. */
const inHand = (one: ReturnType<typeof scene>): void => one.until('0x43 in hand', () => one.driver.holding === BLOW)

/** …and on until its press has gone nowhere: the time left cut to the wait. */
const pressed = (one: ReturnType<typeof scene>): void => {
  inHand(one)
  one.until('the press', () => one.now().timeLeft < 1)
}

test('#838 R1: 0x43 in hand brings the gauge up and stands the camera back, and FIRE fills it', { tag: '@nodata' }, () => {
  const one = scene('nose')
  // Empty hands: no gauge, and the turn's own row.
  expect(one.engine.battle.charging()).toBeNull()
  inHand(one)
  one.step()
  // exe: ai/vehicle-blow.md § The request — record 67's +0x14 is not 0, the
  // gauge's flag up (0x493CA9..0x493CC9); past the switch's byte map, the thrown
  // weapon's row and camera mode 4 (0x493C82..0x493C98).
  expect(one.engine.battle.charging()).toBe(0)
  expect(one.now().handRow).toBe(HandRow.Thrown)
  // exe: 0x444FB1..0x444FB8, 0x493AE1 — FIRE, and the press starts a charge.
  one.until('FIRE', () => one.engine.battle.situation().charging)
})

test('#838 R2: the press fires nothing, and the camera comes back in', { tag: '@nodata' }, () => {
  const one = scene('nose')
  inHand(one)
  one.step()
  one.heard.length = 0
  one.until('the press', () => one.now().timeLeft < 1)
  one.step(300)
  // exe: ai/vehicle-blow.md § The fire routine, 0x493E8B → 0x49425C — no
  // `Pig::Fire`: no shot, no cry, no clip, nobody hurt. Nor does the clock run
  // out: the elapsed time comes to the length and not over it (0x48FFF3). What is
  // left is the pigs' own breathing and the order.
  const standing: readonly BattleEvent['kind'][] = ['clipNoise', 'aiDecided']
  expect(one.heard.map((event) => event.kind).filter((kind) => !standing.includes(kind))).toEqual([])
  expect(one.engine.battle.view().firing).toBeNull()
  expect(one.enemy.health).toBe(HEALTH)
  // exe: 0x494614, 0x494622 — the blade row and camera mode 4; the gauge's
  // flag is left up (0x49426A) with nothing in it (0x494296).
  expect(one.now().handRow).toBe(HandRow.Blade)
  expect(one.engine.battle.charging()).toBe(0)
})

test('#838 R3: the turn never ends, its time put back to 4 hundredths over and over', { tag: '@nodata' }, () => {
  const one = scene('nose')
  pressed(one)
  const orders = (): number => one.heard.filter((event) => event.kind === 'aiDecided').length
  const asked = orders()
  // Four of its turns long.
  for (let k = 0; k * STEP_SECONDS < 4 * TURN_SECONDS; k++) {
    one.step()
    expect(one.game.currentPig).toBe(one.driver)
    // exe: ai/vehicle-blow.md § The flag chain, 0x4945E1..0x4945F1.
    expect(one.now().timeLeft).toBeCloseTo(0.04, 9)
  }
  expect(one.driver.holding).toBe(BLOW)
  // exe: 0x44152E — `[ai+0x460]` up, the computer answers nothing more.
  expect(orders()).toBe(asked)
  // The player's way out is the pause, which a gauge filling would shut
  // (frontend/computer-turn-pause.md, 0x4902F0): none is.
  const { charging, computerTurn } = one.engine.battle.situation()
  expect({ charging, computerTurn }).toEqual({ charging: false, computerTurn: true })
})

test('#838 R3: while it is held the clock drawn stands at the whole turn, and does not tick', { tag: '@nodata' }, () => {
  const one = scene('nose')
  inHand(one)
  one.step()
  const view = (): ReturnType<typeof one.engine.battle.view> => one.engine.battle.view()
  // Before the press it is the time left.
  expect(view().clockShown).toBe(one.now().timeLeft)
  one.until('the press', () => one.now().timeLeft < 1)
  for (let k = 0; k < 600; k++) {
    one.step()
    // exe: 0x458B31..0x458B44 — the length less the elapsed time, which the arm
    // has just put to the wait (0x4945F7).
    expect(view().clockShown).toBeCloseTo(TURN_SECONDS - 0.04, 9)
    // exe: 0x490815..0x490827 → 0x490932 — nothing left as the tick's block runs.
    expect(view().clockTick).toBeNull()
  }
})

test('#838 R3: the ambient airship is still sent while the turn is held', { tag: '@nodata' }, () => {
  // exe: objects/airship.md § Who builds it, 0x4916D5 — its gate is normal
  // mode's with no charge in the gauge, and that is where the turn stands.
  const one = scene('nose', { airship: true })
  pressed(one)
  one.until('the airship', () => one.engine.ambient.flight() !== null, 6000)
  expect(one.game.currentPig).toBe(one.driver)
})

test('#838 R3: a blow on the pig in the turn ends it all the same', { tag: '@nodata' }, () => {
  // exe: 0x467D4F — `Game::EndTurn` from inside the damage, which asks nothing
  // of the press flag.
  const one = scene('nose')
  pressed(one)
  one.step(100)
  one.engine.battle.announce({ kind: 'damaged', at: { x: 0, y: 0, z: 0 }, pig: one.driver.id, amount: 1, blow: true })
  one.step()
  // exe: 0x4944DA — mode 13, which presses no more: the time left is drawn again.
  expect(one.engine.battle.view().clockShown).toBeLessThanOrEqual(0.04)
  one.until('the turn passed', () => one.game.currentPig === one.enemy, 1000)
  expect(one.heard.filter((event) => event.kind === 'clockRanOut')).toEqual([])
})

test('#838 R1: on a level hull the enemy on its roof is too high, and the turn is an ordinary one', { tag: '@nodata' }, () => {
  // exe: 0x444F10..0x444F73 — the two BODIES' heights, over 300 apart, drop the
  // plan. The roof is 192 over the hull's body (objects/vehicle-collision.md) and
  // a pig's body 160 over the roof (movement/collision-box.md): 352.
  const one = scene('level roof')
  for (let k = 0; k * STEP_SECONDS < 2 * TURN_SECONDS && one.game.currentPig === one.driver; k++) {
    one.step()
    expect(one.driver.holding).not.toBe(BLOW)
  }
  expect(one.game.currentPig).toBe(one.enemy)
})

/** exe: objects/vehicle-ram.md — `Game::EndTurn` from the knock, the tank's
 * (0x4781DF) and a carrier's of another side's pig (0x478411). Their hulls are
 * 352 and 384 long each way, over the 300 of 0x444EB7, so neither faces him
 * without touching him. */
const beside = (vehicle: string): void => {
  const one = scene('beside', { vehicle })
  one.until('run over', () => one.enemy.health < HEALTH)
  const [hull] = one.engine.indoors.all()
  const stopped = hull.box.turn
  // exe: 0x4781C9, 0x4783F6..0x4783FF — 120 a 40 ms step, 45 degrees up: 85 up on
  // the first of them, and away from the hull.
  const from = { ...one.enemy.position }
  one.step(3)
  expect(from.y - one.enemy.position.y).toBeGreaterThan(60)
  expect(one.enemy.position.x - from.x).toBeGreaterThan(60)
  one.until('the turn passed', () => one.game.currentPig === one.enemy, 1000)
  expect(one.driver.holding).not.toBe(BLOW)
  // exe: 0x4781DF, 0x49518A — the turn is over there and then, and no key turns
  // the hull on once he is out of its way.
  expect(hull.box.turn).toBe(stopped)
  // exe: 0x4781A5, 0x4783DE — 20 points, and once: mode 13 reads no keys
  // (0x49518A).
  expect(one.enemy.health).toBe(HEALTH - 20)
}

test('#838 R1: an enemy beside a TANK is run over as it turns to face him, which ends the turn', { tag: '@nodata' }, () => {
  beside('TANK')
})

test('#1704 R1: …and beside an AMLAUNCH, a carrier, just the same', { tag: '@nodata' }, () => {
  beside('AMLAUNCH')
})

test('#1704 R2: a chum a carrier would take aboard is knocked when this turn has taken all he has left', { tag: '@nodata' }, () => {
  // exe: 0x478214..0x478222 — his health less `[pig+0x1AC]`, the damage since
  // the last wound pass (0x467B53), which his health has lost already.
  const met = (damage: number): number => {
    const one = scene('beside', { vehicle: 'AMLAUNCH', chum: true })
    const chum = one.game.players[0].pigs[1]
    chum.health = 30
    one.engine.battle.announce({ kind: 'hurt', pig: chum.id, amount: damage })
    one.until('the hull has touched them', () => one.enemy.health < HEALTH)
    one.step(2)
    return chum.health
  }
  expect(met(29), 'aboard, unhurt').toBe(30)
  // exe: 0x4783DE — 20 points.
  expect(met(30), 'knocked').toBe(10)
})
