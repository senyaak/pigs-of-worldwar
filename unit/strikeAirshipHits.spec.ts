// PHASE 002 (domain) — nothing hits a strike airship. Pure.
//
// `objects/airship-hits.md` (the disasm repo): the vehicle constructor takes
// the body of an airship sent with cargo out of the physics, `[body+0x44] |= 1`
// at 0x499EE1, and nothing clears it; no contact is ever queued with that body
// on either side (the sweeps' tests 0x416867, 0x406AEA, 0x416BA6, 0x4171A8,
// 0x406A3F), so the hit slots 0x49C630 / 0x49C650 are never called on it, and
// its only end is flying out of the map past ±31230. lib/game/airships.ts.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { AIRSHIP_RADIUS, Cargo, GONE_PAST } from '../src/lib/game/airship'
import { createAirships } from '../src/lib/game/airships'
import { AIRSHIP_BOMB } from '../src/lib/game/grenade'
import { createLobs } from '../src/lib/game/lobs'
import { ObstacleField } from '../src/lib/game/obstacles'
import { createStrikeCamera } from '../src/lib/game/strikeCamera'
import type { BattleEvent } from '../src/lib/game/events'
import { terrain } from './fixture'

const field = terrain(() => 0)
const target = { x: 0, y: 0, z: 0 }

test('a contact round inside a hovering strike airship falls through it, and the airship flies on out', { tag: '@nodata' }, () => {
  const events: BattleEvent[] = []
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: field,
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => null },
      random: () => 0
    },
    (event) => events.push(event)
  )
  const airships = createAirships(
    { ceiling: field.peak, lobs, camera: createStrikeCamera({ blast: { marker: () => {} } }), release: () => {}, finished: () => {} },
    (event) => events.push(event)
  )
  airships.launch(target, 0, Cargo.Bombs)
  const [ship] = airships.flights()
  for (let n = 0; n < 4000 && !ship.hovering; n++) airships.update(FRAME_SECONDS)
  expect(ship.hovering).toBe(true)

  // A bomb's row is a CONTACT round (row 2 at 0x4C2080): one let go at rest in
  // the very middle of the hull. Bit 0 keeps the airship's body out of every
  // sweep (0x406A3F, 0x4171A8), so the round meets nothing until the ground.
  const round = lobs.drop(AIRSHIP_BOMB, { x: ship.x, y: ship.y, z: ship.z }, 0, 0, 0)
  if (round === null) throw new Error('no row for the bomb')
  let insideFor = 0
  for (let n = 0; n < 4000 && lobs.all().includes(round); n++) {
    if (Math.abs(round.y - ship.y) < AIRSHIP_RADIUS) insideFor++
    lobs.update(STEP_SECONDS)
    airships.update(STEP_SECONDS)
  }
  // It spent steps inside the hull's box and went off only on the ground,
  // far under it.
  expect(insideFor).toBeGreaterThan(1)
  expect(lobs.all()).not.toContain(round)
  expect(round.y).toBeGreaterThan(ship.y + AIRSHIP_RADIUS)

  // …and the airship, every bomb's blast below it, drops all five and leaves:
  // exe 0x49ABB9 — the wreck arm runs on `[veh+0x170] == 3`, which nothing
  // writes for it (`objects/airship-hits.md` § Every other way to the wreck).
  for (let n = 0; n < 20_000 && !ship.gone; n++) {
    lobs.update(STEP_SECONDS)
    airships.update(STEP_SECONDS)
  }
  expect(ship.dropped).toBe(5)
  expect(ship.gone).toBe(true)
  // exe: 0x49CC9E..0x49CD0B — gone only past ±31230.
  expect(Math.max(Math.abs(ship.x), Math.abs(ship.z))).toBeGreaterThan(GONE_PAST)
  expect(airships.all()).toHaveLength(0)
  // Nothing of a hull's was announced for it: no wreck, no crate.
  expect(events.some((event) => event.kind.toLowerCase().includes('wreck'))).toBe(false)
})
