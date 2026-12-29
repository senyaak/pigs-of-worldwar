// PHASE 002 (domain) — WHERE THE WALK IS ASKED FROM DECIDES A SHOVED PIG'S FIRST STEP (#1811):
// at a turn's end it is a standing pig's, with no kick off the ground; after another pig's
// landing it is a flight's, and the hop is higher; out of a door it goes by which of the two
// pigs was built first (lib/game/battle/dropAndShove.ts, `ShovedFrom`).
//
// `[exe]`, the disasm repo: `turns/shove-out.md` § The first step is not a flight, whose
// numbers `turns/shove-out.py`, section 4, runs: a pig off the middle of a box 512 a side on
// level ground of type 0.

import { expect, test } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import type { Pig } from '../src/lib/game/game'
import { copyLocomotion } from '../src/lib/game/locomotion'
import { BUILDING, CRATE, flings, put, scene, squeals, thing } from './shoveScene'
import type { Scene } from './shoveScene'

const Z = 3000
const BLOCK: MapObject = { ...thing(CRATE, 'CRATE4', 0, { x: 512, y: 512, z: 512 }), z: Z }
/** Out of the way of the block and of whoever is in it. */
const TANK = thing(BUILDING, 'TANK', -4000, { x: 640, y: 352, z: 640 })

/** The highest the feet of `pig` come in the first hop it is sent on. */
const hop = (one: Scene, pig: Pig): number => {
  const { engine, heard } = one
  const before = flings(heard, pig).length
  one.until('sent off', () => flings(heard, pig).length > before)
  let peak = -pig.position.y
  one.until('down', () => {
    peak = Math.max(peak, -pig.position.y)
    return !engine.battle.aloft(pig)
  })
  return peak
}

/** The pig whose turn it is, put in the mount and on its way out. */
const getOut = ({ engine, game }: Scene): void => {
  engine.indoors.goIn(game.currentPig, engine.indoors.all()[0], copyLocomotion(engine.battle.view().loco))
  engine.battle.action(ActionPress.DoorOrPutAway)
}

/** How high the exe's hop goes, `d` off the middle, by whether the first step is a standing
 * pig's or a flying one's: the script's rows. The remake's come to within half a unit. */
for (const { d, standing, flying } of [
  { d: 120, standing: 5.7, flying: 7.7 },
  { d: 200, standing: 4.3, flying: 6.3 }
]) {
  test.describe(`a pig ${d} off the middle of a block`, () => {
    test('WHEN a turn ends THEN its first step is a standing pig’s', { tag: '@nodata' }, () => {
      const one = scene({ objects: [BLOCK] })
      put(one.friend, d, 0, Z)
      one.endTurn()
      // exe: 0x49530B, then 0x4A8945 before 0x46D1EE.
      const up = hop(one, one.friend)
      expect(Math.abs(up - standing)).toBeLessThan(0.5)
    })

    test('WHEN another pig’s jump lands THEN its first step is a flight’s', { tag: '@nodata' }, () => {
      const one = scene({ objects: [BLOCK] })
      put(one.friend, d, 0, Z)
      one.engine.battle.jump()
      // exe: 0x470B20 in the contacts' pump (0x4A8955), so 0x46D1EE comes before 0x4A8945.
      const up = hop(one, one.friend)
      expect(Math.abs(up - flying)).toBeLessThan(0.5)
    })

    test('WHEN a pig built before it gets out of a vehicle THEN its first step is a flight’s', { tag: '@nodata' }, () => {
      const one = scene({ objects: [TANK, BLOCK] })
      put(one.friend, d, 0, Z)
      getOut(one)
      // exe: 0x47CA95 in the update of the pig getting out (0x46E3E9), and the list is in
      // the order they were built: this one's update is still to come (0x4A8ADD).
      const up = hop(one, one.friend)
      expect(Math.abs(up - flying)).toBeLessThan(0.5)
    })

    test('WHEN a pig built after it gets out of a vehicle THEN its first step is a standing pig’s', { tag: '@nodata' }, () => {
      const one = scene({ objects: [TANK, BLOCK] })
      put(one.friend, 2000, 0, Z)
      one.endTurn()
      one.until('the other side’s turn', () => one.game.currentPig === one.enemy)
      one.game.cutTurnStart()
      one.step(2)
      put(one.friend, d, 0, Z)
      getOut(one)
      const up = hop(one, one.friend)
      expect(Math.abs(up - standing)).toBeLessThan(0.5)
    })
  })
}

test('WHEN it is pressed into two things at a turn’s end THEN the second does not make its first step a flight’s', { tag: '@nodata' }, () => {
  // exe: 0x47DCB9, 0x47DDBC — each writes the velocity and none makes it FLYING.
  const one = scene({ objects: [BLOCK, { ...BLOCK, id: CRATE + 1 }] })
  put(one.friend, 120, 0, Z)
  one.endTurn()
  expect(Math.abs(hop(one, one.friend) - 5.7)).toBeLessThan(0.5)
  expect(squeals(one.heard).length).toBeGreaterThanOrEqual(2)
})

test('WHEN the pig getting out of a building is sent off itself THEN its first step is a standing pig’s, though it hangs over the roof', { tag: '@nodata' }, () => {
  const one = scene({ objects: [{ ...TANK, name: 'SHELTER' }] })
  const { acting, engine, friend, heard } = one
  getOut(one)
  one.until('out', () => engine.indoors.inside(acting) === null)
  one.until('the clip has run', () => {
    // Its friend comes to stand where it is let go.
    put(friend, acting.position.x + 10, acting.position.y, acting.position.z)
    return flings(heard, acting).length > 0
  })
  // exe: 0x46E3E9 comes past the test 0x46D1EE in the same update, for the pig itself too.
  const sent = engine.battle.view().loco.airborne
  expect(sent === null ? null : sent.shoved).toBe(true)
})
