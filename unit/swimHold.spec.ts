// PHASE 002 (domain) — WHAT ENDS THE WAIT FOR A PIG IN THE WATER (#1357). The turn's
// end and the end of the game hold for every pig in it (0x47000D, 0x495288), so each way
// a pig can stay in it has to come to an end, or be the exe's own. A whole headless
// engine on flat fixture ground; no installation. The swim itself is
// unit/swimAshore.spec.ts's.

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { Pig } from '../src/lib/game/game'
import { isDead, kill } from '../src/lib/game/health'
import { MAD_FRAMES, SOBER_FRAMES } from '../src/lib/game/madness'
import { INLAND, SHORE, enemyOf, runOut, scene, throwIn, wet } from './waterScene'

/** A class the water spares in a one-player game (0x47008D). */
const SPARED: Pig['pigClass'] = 4
const GRUNT: Pig['pigClass'] = 0

for (const [who, pigClass, frames] of [
  // exe: weapons/gas.md § MADNESS, 0x46D214..0x46D23D: a frame at a time, in any state,
  // of any class, once the canister is finished (0x437600).
  ['a class the water spares, after the whole 250 frames', SPARED, MAD_FRAMES],
  // exe: 0x467BE1: the bite is damage above zero, which leaves 25.
  ['a class it bites, after 25', GRUNT, SOBER_FRAMES]
] as const) {
  test(`R3 WHEN a mad pig in the water holds the turn's end THEN its madness runs out in the wait: ${who}`, { tag: '@nodata' }, () => {
    const one = scene(INLAND)
    const { engine, game, pig } = one
    const other = enemyOf(one)
    other.pigClass = pigClass
    throwIn(one, other)
    // Far enough in that its run does not bring it out while it is mad, and near enough
    // that the bite does not kill it on the way back.
    other.position = { ...other.position, x: SHORE - 500 - frames * 18 }
    engine.madness.afflict(other)
    runOut(one)
    one.until(() => engine.battle.view().walkAway !== null, 'the turn is ending')
    engine.madness.release([other])
    let steps = 0
    one.until(() => {
      steps++
      expect(engine.battle.view().walkAway, 'the wait stands').not.toBeNull()
      return !engine.madness.mad(other)
    }, 'it is itself again')
    expect(wet(one, other)).toBe(true)
    const took = (steps * STEP_SECONDS) / FRAME_SECONDS
    expect(took).toBeGreaterThan(frames - 2)
    expect(took).toBeLessThan(frames + 2)
    one.until(() => !wet(one, other), 'it is ashore')
    expect(isDead(other)).toBe(false)
    expect(game.currentPig, 'held to the shore').toBe(pig)
    one.until(() => game.currentPig !== pig, 'the turn passes')
  })
}

test('WHEN the battle is decided while a pig swims THEN it ends once that pig is ashore', { tag: '@nodata' }, () => {
  const one = scene(INLAND, { mates: 1 })
  const { bus, engine, game } = one
  const mate = game.players[0].pigs[1]
  mate.pigClass = SPARED
  throwIn(one, mate)
  // A swim of some eight seconds: longer than the last enemy's dying.
  mate.position = { ...mate.position, x: SHORE - 3200 }
  kill(enemyOf(one), bus.emit)
  runOut(one)
  // exe: 0x495288 — the verdict is `Game::NextTurn`'s (0x48F490 → 0x4966A0), past the
  // wait the swimmer holds.
  one.until(() => {
    if (wet(one, mate)) expect(engine.battle.view().ending, 'not yet').toBeNull()
    return !wet(one, mate)
  }, 'it is ashore')
  one.until(() => engine.battle.view().ending !== null, 'the game ends')
  expect(engine.battle.view().ending?.won).toBe(true)
  expect(isDead(mate)).toBe(false)
})

/** Where a pig's middle is clear of the pier on the shore's side: the pier's own at
 * SHORE - 1000, 256 to its side, 80 of pig. */
const CLEAR = SHORE - 1000 + 256 + 80

/** Whether a spared pig put `deep` inside the shore side of a fixed piece, on the line to
 * a tile's centre and facing it, is ashore ten seconds later. */
const comesOut = (deep: number, more: MapObject[] = []): boolean => {
  const one = scene(INLAND, { objects: [{ ...pier(true), z: 256 }, ...more] })
  const other = enemyOf(one)
  other.pigClass = SPARED
  other.position = { x: CLEAR - deep, y: 0, z: 256 }
  other.heading = Math.PI / 2
  one.step(Math.round(10 / STEP_SECONDS))
  return !wet(one, other)
}

test('WHEN the spot 64 ahead is clear of the piece THEN it swims through it, and from no deeper', { tag: '@nodata' }, () => {
  // exe: `Pig::Walk` turns the whole request of 0x40 into a spot (0x46E106, 0x46AB36),
  // before the water cuts the step to 16 (0x46ADF7). With nothing there but the ground
  // (0x478B80, 0x46AC1B) the step is taken without asking what is where it ends
  // (0x46B3E3..0x46B52C). `movement/pig-ground-step.md` § In the walk.
  for (const [deep, out] of [
    [12, true],
    [32, true],
    [63, true],
    [65, false]
  ] as const) {
    expect(comesOut(deep), `${deep} deep`).toBe(out)
  }
})

test('WHEN another thing stands 64 ahead THEN one frame’s stroke still carries it out of the piece', { tag: '@nodata' }, () => {
  // exe: then the step is `TryMove`'s, which asks by where the whole of it ENDS, 16 on
  // (0x46B6B9, 0x478E73). A post the pig meets at 64 ahead and not at 16.
  const post: MapObject = { ...pier(true), id: 2, x: CLEAR + 130, z: 256, box: { x: 40, y: 512, z: 40 } }
  expect(comesOut(12, [post]), '12 deep').toBe(true)
  expect(comesOut(20, [post]), '20 deep').toBe(false)
})

test('WHEN one frame’s stroke carries it out THEN it goes ahead, a clear side or not', { tag: '@nodata' }, () => {
  // exe: `TryMove` asks where the whole step ends first (0x478E73), and the sides only
  // of a step that meets something there (0x4790D9). 16 inside the pier's end as well, so
  // the side 32 off is clear.
  const at = { x: CLEAR - 12, z: 256 }
  const post: MapObject = { ...pier(true), id: 2, x: CLEAR + 130, z: 256, box: { x: 40, y: 512, z: 40 } }
  const one = scene(INLAND, { objects: [{ ...pier(true), z: at.z - 320 }, post] })
  const other = enemyOf(one)
  other.pigClass = SPARED
  other.position = { ...at, y: 0 }
  other.heading = Math.PI / 2
  one.until(() => other.position.x !== at.x || other.position.z !== at.z, 'it moves')
  expect(other.position.x).toBeGreaterThan(at.x)
  expect(other.position.z).toBeCloseTo(at.z, 5)
})

/** The end of a bridge standing in the water, a tile across, fixed by the map or not
 * (bit 6 of field 13). */
const pier = (fixed: boolean): MapObject =>
  ({
    id: 1,
    name: 'BRIDGE_S',
    x: SHORE - 1000,
    y: 0,
    z: 0,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: fixed ? 0x40 : 0,
    box: { x: 512, y: 512, z: 512 },
    contents: null,
    fields: []
  }) as unknown as MapObject

test('WHEN the spot 64 ahead is clear of a loose piece THEN the pig swims out of it and knocks nothing', { tag: '@nodata' }, () => {
  // exe: that arm of the step queues no contact (0x46B3E3..0x46B52C), so nothing hears of
  // the pig in state 2 (0x4773E0); its nudge passes over a piece nothing has loosened or
  // hurt yet (0x4A9DA3, movement/walk-nudge.md).
  const one = scene(INLAND, { objects: [pier(false)] })
  const other = enemyOf(one)
  other.pigClass = SPARED
  const piece = (): object | undefined => one.engine.scenery.obstacles.live().find(({ id }) => id === 1)
  const before = { ...piece() }
  expect(before).toHaveProperty('x', SHORE - 1000)
  other.position = { x: CLEAR - 32, y: 0, z: 0 }
  other.heading = Math.PI / 2
  one.until(() => !wet(one, other), 'it is ashore')
  expect(piece()).toEqual(before)
})

test('WHEN a jump lands THEN a pig held in a fixed piece is thrown off it, and from near its side swims ashore', { tag: '@nodata' }, () => {
  // exe: turns/drop-and-shove.md. `Pig::Land` runs the drop and shove over every pig and
  // asks no wait's flag (0x470B20); a pig in state 0 or 2 is not passed over
  // (0x47D857..0x47D89B), and one more than 32 into a thing is sent off it, away from its
  // middle, fixed or not (0x47DCB9..0x47DDBC).
  const one = scene(INLAND, { objects: [pier(true)] })
  const { engine } = one
  const other = enemyOf(one)
  other.pigClass = SPARED
  // Too deep for the spot 64 ahead to be clear, and near enough for the throw to change that.
  const held = CLEAR - 96
  other.position = { x: held, y: 0, z: 0 }
  one.step(Math.round(10 / STEP_SECONDS))
  expect(wet(one, other), 'held').toBe(true)
  expect(other.position.x).toBeCloseTo(held, 5)
  engine.battle.jump()
  one.until(() => engine.battle.aloft(other), 'it is thrown')
  one.until(() => !engine.battle.aloft(other) && !wet(one, other), 'it is ashore')
  expect(isDead(other)).toBe(false)
})

for (const [what, fixed] of [
  ['one the map fixes holds it, and the turn’s end, while no pig lands or gets out of anything', true],
  ['any other is knocked loose, and it swims on', false]
] as const) {
  test(`WHEN a pig the water spares is down in the water inside a piece of a bridge THEN ${what}`, { tag: '@nodata' }, () => {
    const one = scene(INLAND, { objects: [pier(fixed)] })
    const { engine, game } = one
    const other = enemyOf(one)
    other.pigClass = SPARED
    other.position = { x: SHORE - 1000, y: 0, z: 0 }
    runOut(one)
    one.until(() => engine.battle.view().walkAway !== null, 'the turn is ending')
    const from = { ...other.position }
    one.step(Math.round(60 / STEP_SECONDS))
    // exe: terrain/boundary.md § How it walks. A step an object refuses ends the walk
    // (0x46B8CC..0x46B8DB) and the count sends it off again (0x47004A), with no count of
    // the tries; the thing it touches is woken and thrown (0x4773E0..0x47752F), but for a
    // fixed one (0x4A97AE); and the wait counts nothing (0x495288..0x495329). Its own
    // drop and shove comes after the flag this pig keeps up (0x49530B).
    expect(wet(one, other)).toBe(fixed)
    expect(isDead(other)).toBe(false)
    if (!fixed) {
      expect(game.handovers, 'the turn has passed').toBe(1)
      return
    }
    expect(other.position.x).toBeCloseTo(from.x, 5)
    expect(other.position.z).toBeCloseTo(from.z, 5)
    expect(engine.battle.view().walkAway, 'the wait stands').not.toBeNull()
    expect(game.handovers).toBe(0)
  })
}
