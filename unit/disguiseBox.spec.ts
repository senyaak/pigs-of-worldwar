// PHASE 002 (domain) — what a blast or a round meets of a hidden pig: its DISGUISE's box,
// at the disguise's place, size and turn, and not the pig's 160 × 320 × 160 (#1289). Pure.
//
// `[exe]` the pig's body is out of the physics (0x47D3B6), so no sweep finds it (0x406A3C),
// and the decoy is a prop like any other (weapons/espionage.md § What reaches a hidden pig
// at all, weapons/hidden-pig-hit.md). It keeps the box its kind is built with, standing on
// the pig's floor (objects/breakable-box.md; 0x47D31B..0x47D3A6): a CRATE4 192 × 192 × 256,
// a CACTUS 128 × 320 × 128, a TREEG 192 × 704 × 192.

import { expect, test } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { burst } from '../src/lib/game/blast'
import { createBullets } from '../src/lib/game/bullets'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { DROPLET, blastReach } from '../src/lib/game/grenade'
import { createHide } from '../src/lib/game/hide'
import type { Decoy, Hides } from '../src/lib/game/hide'
import { createLobs } from '../src/lib/game/lobs'
import { createMines } from '../src/lib/game/mines'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { NO_POSE } from '../src/lib/game/pose'
import type { Point } from '../src/lib/game/pose'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { terrain } from './fixture'
import { NO_SHELLS } from './mineWorld'

const PISTOL = 6
const ROCKET = 15
/** A GRENADE's blast: thirty points over 1024. */
const RADIUS = 1024
const GRENADE = { damage: 30 * DAMAGE_UNIT, reach: blastReach(RADIUS) }
/** Facing the world's +z, and its +x. */
const ALONG_Z = 0
const ALONG_X = Math.PI / 2
/** The middle of a cell of the map's grid: a grenade's blast reaches past none of the
 * nine its sweep looks in. */
const AT: Point = { x: 1024, y: 0, z: 1024 }
const from = (x: number, up: number, z: number): Point => ({ x: AT.x + x, y: AT.y - up, z: AT.z + z })

interface Scene {
  pig: Pig
  hides: Hides
  heard: BattleEvent[]
}

/** A pig standing at `AT`, hidden as `model`. */
const hiddenAs = (model: Decoy['model'], heading: number): Scene => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['SCOUT'] }],
    spawns: [{ ...AT, heading, pigClass: 0 }]
  })
  const [pig] = game.players[0].pigs
  const heard: BattleEvent[] = []
  const prop = { name: model, id: 1, type: 0, ...AT, yaw: 0 } as unknown as MapObject
  const hides = createHide(
    { pigs: () => [pig], objects: [prop], pickups: () => [], clips: [], claimId: () => 2, pose: NO_POSE, random: () => 0, training: false },
    (event) => heard.push(event)
  )
  expect(hides.concealNow(pig)).toBe(true)
  expect(hides.decoys()[0].model).toBe(model)
  return { pig, hides, heard }
}

/** What a grenade going off at `at` takes off the disguise, in points: 0 for not caught. */
const blastAt = (model: Decoy['model'], at: Point, heading = ALONG_Z): number => {
  const { pig, hides } = hiddenAs(model, heading)
  let taken = 0
  burst(
    at,
    GRENADE,
    {
      pigs: () => [pig],
      targets: [],
      present: () => true,
      training: false,
      disguises: { box: hides.box, absorb: (_pig, amount) => void (taken += amount) }
    },
    () => {}
  )
  return taken
}

test.describe('R1 a blast catches a hidden pig by its disguise\'s box', () => {
  test('a crate: 96 past the radius across it and 128 along it, where the pig\'s own box is 80', { tag: '@nodata' }, () => {
    // exe: movement/box-sphere.md § What the player sees, 0x404200 — strictly inside the
    // radius past a face; the faces, objects/breakable-box.md, arm 0x48D307.
    for (const way of [1, -1]) {
      expect(blastAt('CRATE4', from(way * 1119.9, 0, 0))).toBeGreaterThan(0)
      expect(blastAt('CRATE4', from(way * 1120, 0, 0))).toBe(0)
      expect(blastAt('CRATE4', from(0, 0, way * 1151.9))).toBeGreaterThan(0)
      expect(blastAt('CRATE4', from(0, 0, way * 1152))).toBe(0)
    }
  })

  test('…and turned with it: a pig that faced along x has its crate lie along x', { tag: '@nodata' }, () => {
    // exe: 0x47D2CC, 0x48D51F..0x48D54C — the decoy is turned by the pig's yaw.
    expect(blastAt('CRATE4', from(1151.9, 0, 0), ALONG_X)).toBeGreaterThan(0)
    expect(blastAt('CRATE4', from(0, 0, 1120), ALONG_X)).toBe(0)
  })

  test('a blast overhead: a crate is lower than the pig, a tree taller', { tag: '@nodata' }, () => {
    // exe: 0x47D36F..0x47D3A6 — the disguise stands on the pig's floor: a crate's top is
    // 192 up, a TREEG's 704, where the pig's is 320.
    expect(blastAt('CRATE4', from(0, 192 + RADIUS - 1, 0))).toBeGreaterThan(0)
    expect(blastAt('CRATE4', from(0, 192 + RADIUS, 0)), 'the pig alone would be met').toBe(0)
    expect(blastAt('TREEG', from(0, 704 + RADIUS - 1, 0)), 'the pig would not be met').toBeGreaterThan(0)
    expect(blastAt('TREEG', from(0, 704 + RADIUS, 0))).toBe(0)
  })

  test('a cactus is thinner than the pig: a blast only the pig\'s box would meet does nothing', { tag: '@nodata' }, () => {
    // exe: objects/breakable-box.md, arm 0x48D3A4 — 64 either side.
    expect(blastAt('CACTUS', from(1087.9, 0, 0))).toBeGreaterThan(0)
    expect(blastAt('CACTUS', from(1088, 0, 0))).toBe(0)
  })
})

test('R2 the falloff is measured to the disguise\'s middle, over its own corner radius, and not cut to whole points', { tag: '@nodata' }, () => {
  // exe: 0x48EB2E → 0x48CC40..0x48CC4F — the radius and the box's corner radius less 512,
  // cut: a TREEG's √(96² + 352² + 96²) = 377.3 makes 889. 1024 from its middle, 352 up,
  // 512 past the core: 3840 − ⌊3 · 512 · 3840 / (4 · 889)⌋ = 2182 (0x48CC5D..0x48CC6F),
  // where the pig's 707 would leave 1755; handed to the decoy as it is (0x48EB36).
  expect(blastAt('TREEG', from(1024, 352, 0))).toBe(2182 / 128)
  // A CRATE4's 186.6 makes 698, its middle 96 up: 3840 − ⌊5898240 / 2792⌋ = 1728.
  expect(blastAt('CRATE4', from(1024, 96, 0))).toBe(1728 / 128)
})

/** A round of `skill` flying level along +z, `aside` of the disguise's middle and `up`
 * over the ground: where it ended, along z from that middle, or null when it was not
 * stopped by it. */
const shotPast = (model: Decoy['model'], aside: number, up: number, heading = ALONG_Z, skill = PISTOL): number | null => {
  const { pig, hides, heard } = hiddenAs(model, heading)
  const health = pig.health
  let met = false
  const bullets = createBullets(
    {
      pigs: () => [pig],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: NO_OBSTACLES,
      mines: { tread: () => false },
      pose: NO_POSE,
      random: () => 0.5,
      disguises: { box: hides.box, absorb: () => void (met = true) }
    },
    (event) => heard.push(event)
  )
  expect(bullets.release(skill, from(aside, up, -400), 0, 0, undefined)).toBe(true)
  for (let step = 0; step < 50 && !heard.some(({ kind }) => kind === 'shotLanded'); step++) bullets.update(1 / 60)
  expect(pig.health).toBe(health)
  const landed = heard.find((one) => one.kind === 'shotLanded')
  return met && landed !== undefined ? landed.at.z - AT.z : null
}

test.describe('R3 a round is stopped by the disguise\'s box', () => {
  test('a crate: past the pig\'s side, not over its own top', { tag: '@nodata' }, () => {
    // exe: weapons/hidden-pig-hit.md, 0x4381F0..0x43854C — the round's contact is the
    // decoy's: 96 across and 192 tall, where the pig is 80 and 320.
    expect(shotPast('CRATE4', 95, 100)).not.toBeNull()
    expect(shotPast('CRATE4', 97, 100)).toBeNull()
    expect(shotPast('CRATE4', 0, 191)).not.toBeNull()
    expect(shotPast('CRATE4', 0, 193), 'over the crate, through where the pig would be').toBeNull()
    // …and 128 when the pig faced across the shot.
    expect(shotPast('CRATE4', 127, 100, ALONG_X)).not.toBeNull()
    expect(shotPast('CRATE4', 129, 100, ALONG_X)).toBeNull()
  })

  test('a tree: as tall as it stands', { tag: '@nodata' }, () => {
    // exe: objects/breakable-box.md, arm 0x48D368 — 704 tall.
    expect(shotPast('TREEG', 0, 703)).not.toBeNull()
    expect(shotPast('TREEG', 0, 705)).toBeNull()
  })

  test('a cactus: a round through the pig\'s side flies on', { tag: '@nodata' }, () => {
    expect(shotPast('CACTUS', 63, 100)).not.toBeNull()
    expect(shotPast('CACTUS', 65, 100)).toBeNull()
  })

  test('a fire-rain droplet, over the pig\'s head, touches the tree', { tag: '@nodata' }, () => {
    /** Whether a droplet let go 600 up, this far off the tree's middle, meets it on its way past. */
    const touches = (off: number): boolean => {
      const { pig, hides } = hiddenAs('TREEG', ALONG_Z)
      let met = false
      const world = { pigs: () => [pig], targets: [], present: () => true, training: false, query: terrain(() => 0), random: () => 0 }
      const lobs = createLobs(
        {
          ...world,
          obstacles: NO_OBSTACLES,
          mines: createMines({ ...world, ...NO_SHELLS }, () => {}),
          pose: NO_POSE,
          disguises: { box: hides.box, absorb: () => void (met = true) }
        },
        () => {}
      )
      lobs.drop(DROPLET, from(0, 600, off), 0, 0, 0)
      for (let step = 0; step < 5; step++) lobs.update(FRAME_SECONDS)
      return met
    }
    // exe: 0x432232, a ball of 128; weapons/hidden-pig-hit.md § The rounds, one by one.
    expect(touches(-(96 + 127))).toBe(true)
    expect(touches(-(96 + 129))).toBe(false)
  })

  test('the 15 ROCKET goes off on it: the disguise takes the burst', { tag: '@nodata' }, () => {
    // exe: 0x43847B; the box of the round is 64, so it stops 32 short of the face.
    expect(shotPast('CRATE4', 120, 100, ALONG_Z, ROCKET)).not.toBeNull()
  })
})
