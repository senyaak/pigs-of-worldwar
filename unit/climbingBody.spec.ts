// A PIG CLIMBING IN IS OUT OF THE PHYSICS, whoever climbs: the bodies a hull, a
// turning gun, a loose piece, a thrown pig and one walking home ask after
// (lib/game/battle/bodies.ts, `outOfPhysics`). Pure.
//
// `[exe]` The IN arms raise bit 0 of the body as their last write (building
// 0x46A3F4, vehicle 0x46A0ED), and the candidates of a sweep leave such a body out
// (0x406A3C..0x406A42); `objects/climb-hit.md`, `movement/sweep.md` in the disasm
// repo.

import { createLaunchHolds } from '../src/lib/game/launchHold'
import { expect, test } from '@playwright/test'

import { hullOthers, outOfPhysics } from '../src/lib/game/battle/bodies'
import type { BattleCore } from '../src/lib/game/battle/core'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'

interface Climb {
  /** The acting pig, at a door. */
  acting?: boolean
  /** …thrown out of it by another's landing. */
  thrown?: boolean
  /** The other pig, picked up by a carrier or EJECT's phantom. */
  other?: boolean
}

const scene = ({ acting = false, thrown = false, other = false }: Climb): { core: BattleCore; pigs: Pig[] } => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['acting', 'other'] }],
    spawns: [
      { x: 0, z: 0, heading: 0 },
      { x: 900, z: 0, heading: 0 }
    ]
  })
  const { pigs } = game.players[0]
  const core = {
    everyone: () => pigs,
    indoors: { all: () => [], inside: () => null, holdsBody: () => false },
    corpses: { playingOut: () => false },
    scenery: { remaining: () => [] },
    airDrops: { live: () => [] },
    targets: [],
    state: { climbing: acting ? pigs[0] : null, climbThrown: thrown },
    holds: createLaunchHolds(),
    ejects: { climbingIn: (pig: Pig) => other && pig === pigs[1] }
  } as unknown as BattleCore
  return { core, pigs }
}

/** The pigs a hull or a turning gun can meet. */
const met = (climb: Climb): Pig['id'][] => hullOthers(scene(climb).core).pigs.map(({ id }) => id)

test('WHEN nobody climbs THEN a hull meets both', { tag: '@nodata' }, () => {
  const { pigs } = scene({})
  expect(met({})).toEqual(pigs.map(({ id }) => id))
})

test('WHEN the acting pig climbs in at a door THEN no hull meets it', { tag: '@nodata' }, () => {
  // exe: 0x46A3F4, 0x46A0ED.
  const { core, pigs } = scene({ acting: true })
  expect(outOfPhysics(core)(pigs[0])).toBe(true)
  expect(met({ acting: true })).toEqual([pigs[1].id])
})

test('WHEN its climb was thrown THEN it is met again', { tag: '@nodata' }, () => {
  // exe: 0x470D09 — the flying state clears the bit.
  const { pigs } = scene({})
  expect(met({ acting: true, thrown: true })).toEqual(pigs.map(({ id }) => id))
})

test('WHEN a pig nobody drives climbs into a carrier THEN no hull meets it', { tag: '@nodata' }, () => {
  // exe: 0x46A0ED — one arm for the pick-up (0x4782BD) and for EJECT's phantom
  // (0x46A46C).
  const { pigs } = scene({})
  expect(met({ other: true })).toEqual([pigs[0].id])
})
