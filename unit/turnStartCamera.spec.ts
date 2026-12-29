// PHASE 002 (domain) — WHO HAS THE CAMERA WHERE TWO TURNS MEET: what a shot left it
// on (#720) against what the handover brings down (#1666). Whole headless battles, a
// step at a time.
//
// `[exe]` `turns/crate-turn-camera.md`, `objects/pickup-turn.md` and
// `weapons/fire/hit-camera.md` in the disasm repo. lib/game/battle/arrival.ts,
// lib/game/battle/handover.ts (`focus`), lib/game/shotCamera.ts.

import { expect, test } from '@playwright/test'

import { objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { hurtPig } from '../src/lib/game/health'
import type { Pig } from '../src/lib/game/game'
import { camera, press, shotBattle } from './shotBattle'
import type { ShotBattle } from './shotBattle'

const PISTOL = 6
const MACHINE_GUN = 9
const GRENADE = 19
const CRATE_ID = 7
const AHEAD = { x: 0, z: 2000 }

/** A CRATE1 with a bazooka in it, for the first handover (field 12). */
const counted = (): MapObject => {
  const fields = new Int16Array(31)
  fields[0] = -4000
  fields[1] = 24
  fields[2] = 4000
  fields[3] = CRATE_ID
  fields[7] = 67
  fields[8] = 6
  fields[9] = 6
  fields[10] = 6
  fields[12] = 1
  fields[14] = 19
  fields[15] = 0x300
  fields[16] = 20
  return objectFromFields('CRATE1', fields)
}

/** The other side's one place to come back to, far from everybody. */
const wayBack = (): MapObject => {
  const fields = new Int16Array(31)
  fields[0] = -6000
  fields[2] = 6000
  fields[28] = 1
  return { ...objectFromFields('GR_ME', fields), id: 9, flags: 1 << 9 }
}

/** What the ordinary chase is on. */
const chased = (one: ShotBattle): string | null => one.now().aftermath?.on ?? null
const waiting = ({ engine }: ShotBattle): boolean => engine.battle.situation().dropping

test.describe('a crate whose handover follows a shot has the camera from whatever the shot left it on', () => {
  for (const { left, skill, others } of [
    { left: 'mode 2', skill: GRENADE, others: [{ x: 9000, z: -9000 }] },
    { left: 'mode 2', skill: MACHINE_GUN, others: [AHEAD] },
    { left: 'still', skill: PISTOL, others: [{ x: 9000, z: -9000 }] }
  ]) {
    test(`${skill}, ${left}`, { tag: '@nodata' }, () => {
      const one = shotBattle({ others, objects: [counted()] })
      const { game, engine } = one
      press(one, skill)
      one.until('the shot over', () => camera(one) === left)
      // Through the wait at the turn's end the shot keeps it, no crate about yet.
      const seen = new Set<string>()
      one.until('the handover', () => {
        if (game.handovers === 0) seen.add(camera(one))
        return game.handovers === 1
      })
      expect([...seen]).toEqual([left])
      // exe: 0x48FB43, 0x48FB51 — the handover takes the camera out of its mode before
      // the walk; 0x497376..0x49738F — so the crate is not refused, and is chased.
      expect(engine.airDrops.falling()).toBe(1)
      while (waiting(one)) {
        expect(camera(one)).toBe('the turn')
        expect(chased(one)).toBe(`crate:${CRATE_ID}`)
        one.step()
      }
      // exe: 0x4911A5..0x4911CB — the still world over, the acting pig's again.
      expect(engine.airDrops.falling()).toBe(0)
      expect(camera(one)).toBe('the turn')
      expect(chased(one)).toBeNull()
    })
  }
})

test('a pig that comes back and dies on the way down leaves the camera on nobody, until the turn starts', { tag: '@nodata' }, () => {
  const one = shotBattle({ others: [AHEAD, { x: 9000, z: -9000 }], objects: [wayBack()], scoreGame: { target: 5 } })
  const { game, engine } = one
  const [other, last] = one.others
  /** An overkill, which the score game answers by sending the pig back. */
  const lose = (pig: Pig): void => {
    expect(hurtPig(pig, 200, false, one.bus.emit)).toBe('gibbed')
    one.bus.emit({ kind: 'killed', pig: pig.id, gibbed: true })
  }
  press(one, PISTOL)
  one.until('the hit', () => one.now().visited !== null)
  lose(other)
  lose(last)
  one.until('the pigs back', () => engine.dropIn.underCanopy(other) && engine.dropIn.underCanopy(last))
  // exe: 0x4973FE, 0x49740C
  expect(game.handovers).toBe(1)
  expect(camera(one)).toBe(`mode 3 on ${last.id}`)
  one.step(5)
  lose(last)
  // exe: 0x467228..0x46724A — the respawn empties the camera's subject here too.
  one.until('the pig taken away', () => camera(one) === 'still', 5)
  // exe: 0x491290..0x4912C5 — only from a pig does it go on to the next under a canopy.
  expect(engine.dropIn.underCanopy(other)).toBe(true)
  const seen = new Set<string>()
  one.until('the turn started', () => {
    if (waiting(one)) seen.add(camera(one))
    return !waiting(one)
  })
  expect([...seen]).toEqual(['still'])
  // exe: 0x4911A5..0x4911CB — the acting pig has it, whatever it was on.
  expect(camera(one)).toBe('the turn')
})
