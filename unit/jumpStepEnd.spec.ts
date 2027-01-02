// PHASE 002 (domain) — WHERE THE STEP A JUMP WAS ASKED ON ENDS (#1726): in the water there
// is no jump, on a mine the mine goes off and the pig jumps. `movement/jump.md` § The
// launch in the disasm repo; lib/game/locomotion.ts, lib/game/battle/driving.ts. The step
// itself is unit/jumpStep.spec.ts.

import { expect, test } from '@playwright/test'

import { TILE_MINE } from '../src/lib/formats/pmg'
import { FRAME_SECONDS, JUMP_COOLDOWN_SECONDS } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { INLAND, SHORE, scene, swimming, wetTile } from './waterScene'
import type { Scene } from './waterScene'

const loco = ({ engine }: Scene): LocomotionState => engine.battle.view().loco
/** The engine's steps one of the exe's frames ends in: 40 ms (0x48F02B). */
const STEPS_IN_ONE = Math.ceil(FRAME_SECONDS / STEP_SECONDS)

/** The jump asked for under `walk`, and that frame's step to its end. */
const ask = (one: Scene, walk: 1 | -1): void => {
  one.engine.battle.setIntent(walk, 0, true)
  one.engine.battle.jump()
  one.step(STEPS_IN_ONE)
}

test.describe('WHEN the step ends in the water THEN the pig swims and there is no jump', () => {
  // This pig's step is 60 forward and 30 back (`movement/walk-speed.md`, 15 sixteenths).
  for (const { way, walk, facing, from } of [
    { way: 'forward', walk: 1, facing: 'water', from: [10, 30, 58] },
    { way: 'backward', walk: -1, facing: 'shore', from: [5, 20, 28] }
  ] as const) {
    for (const short of from) {
      test(`${way}, from ${short} short of it`, { tag: '@nodata' }, () => {
        const one = scene(SHORE + short, { facing })
        ask(one, walk)
        expect(one.pig.position.x, 'over the shore').toBeLessThan(SHORE)
        // exe: 0x46AFC0 — `TryJump` has spent the cooldown, jump or no jump.
        expect(loco(one).jumpReadyIn).toBeGreaterThan(JUMP_COOLDOWN_SECONDS - 2 * STEP_SECONDS)
        // exe: 0x46BCCA, 0x46BCCF — the splash, and out before the launch; nor does one
        // come later, the crouch's second and more.
        for (let k = 0; k < 90; k++) {
          expect(loco(one).airborne, `off the ground, ${k} steps on`).toBeNull()
          expect(loco(one).windUp, `crouched, ${k} steps on`).toBeLessThanOrEqual(0)
          one.step()
        }
        expect(swimming(one)).toBe(true)
      })
    }
  }
})

/** A row of mined tiles across the way, its near edge here. */
const MINED = Math.ceil(INLAND / 512) * 512
const mined = (x: number, z: number): { type?: number } =>
  x === MINED && Math.abs(z) <= 512 ? { type: TILE_MINE } : wetTile(x, z)

/** Where the mines went off, as they do. */
const heard = ({ bus }: Scene): number[] => {
  const tripped: number[] = []
  bus.on((event) => {
    if (event.kind === 'mineTripped') tripped.push(event.at.x)
  })
  return tripped
}

test.describe('WHEN the step ends on a mine THEN it goes off and the pig jumps', () => {
  // The engine's pieces of the step end 25, 50 and 60 on, so from 54 and 58 only the
  // last one gets to the tile.
  for (const short of [10, 30, 54, 58]) {
    test(`from ${short} short of the tile`, { tag: '@nodata' }, () => {
      const one = scene(MINED - short, { facing: 'shore', ground: mined })
      const tripped = heard(one)
      ask(one, 1)
      // exe: 0x46BFD9..0x46C169, 0x46C199 — the mine, then the launch.
      expect(tripped).toHaveLength(1)
      expect(tripped[0]).toBeGreaterThanOrEqual(MINED)
      expect(loco(one).airborne, 'off the ground').not.toBeNull()
    })
  }

  test('a step that ends short of the tile leaves the mine alone', { tag: '@nodata' }, () => {
    const one = scene(MINED - 80, { facing: 'shore', ground: mined })
    const tripped = heard(one)
    ask(one, 1)
    expect(loco(one).airborne).not.toBeNull()
    // exe: 0x46B1FE — in the air the pig's walk asks no tile, not the mine's it flies over.
    while (one.pig.position.x < MINED) one.step()
    one.step()
    expect(loco(one).airborne, 'over the tile').not.toBeNull()
    expect(tripped).toEqual([])
  })
})
