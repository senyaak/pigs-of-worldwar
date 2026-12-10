// The computer's path grid on a field the battle has changed, built the way
// the brain builds it (lib/game/aiGround.ts, `pathObjectFor`) on a synthetic
// map. Pure, no Electron.
//
// The map is flat open ground. The acting pig stands at tile (30, 25) and
// walks to tile (30, 35); what is under test stands at tile (30, 30), on the
// straight line between. A thing that rings the grid there marks the tiles
// either side of it along x and z (`ai/path-search.md` § One object's mark),
// (30, 29) among them, so the straight line is no longer the route; a thing
// that does not leaves the line clear, one leg.
//
// The facts' `foes` and `friends` are what the battle hands the brain (alive,
// the hidden foes left out: lib/game/battle/machineFacts.ts); what the grid
// reads is `pathField`.

import { test, expect } from '@playwright/test'

import { objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import type { AiFacts } from '../src/lib/game/ai'
import { pathObjectFor } from '../src/lib/game/aiGround'
import type { AiGround } from '../src/lib/game/aiGround'
import { NO_FALLBACK } from '../src/lib/game/fallbackSpot'
import { tileOf } from '../src/lib/game/mapCells'
import { ObstacleField } from '../src/lib/game/obstacles'
import { createWaterMemo } from '../src/lib/game/pathfind'
import type { PathField } from '../src/lib/game/pathField'
import type { Seen } from '../src/lib/game/ai'
import { stillClock } from '../src/lib/game/searchClock'
import type { SearchKeep } from '../src/lib/game/pathSearch'
import { terrain } from './fixture'

/** A tile's middle, in world units. */
const centre = (tile: number): number => tile * 512 + 256 - 0x4000

/** The thing under test's tile, and the pig's walk across it. */
const MIDDLE = 30
const FROM = { x: centre(30), z: centre(25) }
const TO = { x: centre(30), z: centre(35) }

const NOTHING: PathField = { pigs: [], decoys: [], mines: [], loose: [] }

/** A record at the middle tile: half-extents 128, 32, 128 (fields 8..10 ×
 * 32), so its corner radius is ⌊√(128² + 32² + 128²)⌋ = 183 and its ring
 * R = 183 + 0x80 = 311, the four axis points. */
const record = (name: string, id: number, flags = 0): MapObject => {
  const fields = new Int16Array(31)
  fields[0] = centre(MIDDLE)
  fields[2] = centre(MIDDLE)
  fields[3] = id
  fields[8] = 4
  fields[9] = 1
  fields[10] = 4
  fields[13] = flags
  return objectFromFields(name, fields)
}

/** The facts the path object reads, for a pig of `rank` at `FROM`. */
const facts = (field: PathField, rank = 0, seen: { foes?: Seen[]; friends?: Seen[] } = {}): AiFacts => ({
  timeLeft: 45,
  wits: 0,
  mapId: 0,
  // The walk's patch on (lib/game/walkPatch.ts): the search runs.
  patches: { walk: true },
  previous: null,
  mayAct: true,
  acting: {
    id: 0,
    x: FROM.x,
    y: 0,
    z: FROM.z,
    heading: 0,
    aim: 0,
    health: 50,
    maxHealth: 50,
    walkStep: 52,
    rank,
    inside: null,
    holding: null,
    carrying: [],
    fallback: NO_FALLBACK
  },
  handovers: 0,
  round: 0,
  centre: false,
  players: 1,
  foes: seen.foes ?? [],
  field: [],
  friends: seen.friends ?? [],
  swimming: false,
  swims: false,
  thrown: null,
  chargeWait: false,
  jet: null,
  clock: 0,
  crates: [],
  pathField: field,
  mounts: [],
  doors: { building: null, vehicle: null }
})

/** Flat ground, a mine in the file at the middle tile when `mined`. */
const ground = (objects: MapObject[], mined = false): AiGround => ({
  query: terrain(
    () => 0,
    (x, z) => (mined && tileOf(x) === MIDDLE && tileOf(z) === MIDDLE ? { type: 0x40 } : {})
  ),
  obstacles: new ObstacleField(objects),
  water: createWaterMemo(),
  objects
})

/** Whether the pig's route is the straight line, one leg. */
const straight = (where: AiGround, said: AiFacts): boolean => {
  const answer = pathObjectFor(where, said, stillClock).find(TO, 4, true, null)
  if (typeof answer === 'string') throw new Error(`the search refused: ${answer}`)
  return answer.found && answer.legs === 1
}

const AT_MIDDLE = { x: centre(MIDDLE), y: 0, z: centre(MIDDLE), health: 0, id: 7 }

test('R1: a dying pig is in the way', { tag: '@nodata' }, () => {
  // exe: ai/path-search.md § The other pigs — 0x462530 rings every pig whose
  // drawn byte [obj+0x30] is set (0x462558..0x46255D) and reads no health and
  // no state; a dying pig (state 6, then 7) is still drawn, so it is ringed
  // until the death dispatcher writes 0 (0x4682C0). The battle hands the
  // brain only the living as friends and foes: the dying one is in the field
  // alone.
  expect(straight(ground([]), facts({ ...NOTHING, pigs: [{ id: 7, x: AT_MIDDLE.x, z: AT_MIDDLE.z }] }))).toBe(false)
})

test('R1: a dead or gibbed pig is not in the way, nor are its crates', { tag: '@nodata' }, () => {
  // exe: ai/path-search.md § The other pigs — dead (state 8) or gibbed, the
  // drawn byte is 0 (0x4682C0): no ring.
  expect(straight(ground([]), facts(NOTHING))).toBe(true)
  // exe: the same section — the crates a death drops are pickups of kind 0
  // (0x4641C7..0x4641D8), which neither the object switch (case 4 takes a
  // PROPOINT only, 0x461E3B) nor 0x462530 (kinds 3..5) marks.
  for (const crate of ['CRATE1', 'CRATE2']) {
    expect(straight(ground([record(crate, 1)]), facts(NOTHING))).toBe(true)
  }
})

test('R1: a pig inside a vehicle or building is not in the way', { tag: '@nodata' }, () => {
  // exe: ai/path-search.md § The other pigs — inside, the drawn byte is 0
  // (0x47CAB0, 0x47CB64, 0x47D723): no ring, though it is a living friend.
  const inside = facts(NOTHING, 0, { friends: [AT_MIDDLE] })
  expect(straight(ground([]), inside)).toBe(true)
})

test('R1: a pig hidden as a bush or a crate is in the way as that bush or crate', { tag: '@nodata' }, () => {
  // exe: ai/path-search.md § The other pigs — hidden, the pig's drawn byte is
  // 0 (0x47D3AC), and its decoy, a breakable built by 0x48D000, marks through
  // the object switch's scenery arm 0x461DE4 when the grid is built: a ring of
  // 1.4 × the larger half-extent of the box its kind is built with
  // (objects/breakable-box.md) — BUSH1 0x48D32F, half 96, 134; CRATE4
  // 0x48D307, half 128, 179; BUSH2 0x48D31B, half 224, 313. Each R is under
  // 512: the four axis points (0x4629A0). A hidden foe is not among the foes.
  for (const model of ['BUSH1', 'CRATE4', 'BUSH2']) {
    const hidden = facts({ ...NOTHING, decoys: [{ model, x: AT_MIDDLE.x, z: AT_MIDDLE.z }] })
    expect(straight(ground([]), hidden), model).toBe(false)
  }
})

test('R2: a spent mine is plain ground; a bedded one is a mine', { tag: '@nodata' }, () => {
  // Rank 5, the engineer family, whom the mine pass skips (0x46206A..0x462095),
  // so the lone tile is not forgotten by the pass: ai/path-search.md
  // § Building it, step 3.
  const ENGINEER = 5
  // exe: ai/path-search.md, the bit table — tile flag bit 6 is the grid's 0x10,
  // a wall to the search (0x461F5A..0x461F80).
  expect(straight(ground([], true), facts(NOTHING, ENGINEER))).toBe(false)
  // exe: ai/path-search.md § A mine that has gone off — every trigger clears
  // the live byte's bit through Map::SetMine(…, 0) in the frame it goes off
  // (0x437BBF, 0x46C169, 0x476F1C, 0x4770A9, 0x49C0F7), and a grid built after
  // reads the cleared bit.
  const spent = { ...NOTHING, mines: [{ x: centre(MIDDLE), z: centre(MIDDLE), live: false }] }
  expect(straight(ground([], true), facts(spent, ENGINEER))).toBe(true)
  // exe: the same table — the plant pass is the one setter, Map::SetMine(…, 1)
  // at 0x4374CF.
  const bedded = { ...NOTHING, mines: [{ x: centre(MIDDLE), z: centre(MIDDLE), live: true }] }
  expect(straight(ground([]), facts(bedded, ENGINEER))).toBe(false)
})

test('R3: a stone building\'s floor or roof is no obstacle as placed, and is once loose', { tag: '@nodata' }, () => {
  // exe: ai/path-search.md § Which floors and roofs are rings — the arm
  // 0x461D28 skips the ring while [obj+0x89] is set (0x461D28..0x461D30), 1
  // from the constructor (0x48D09B): as placed, none marks.
  for (const name of ['STF01PPP', 'STR06PPP', 'S1F03PPP', 'S1R01PP2']) {
    expect(straight(ground([record(name, 1)]), facts(NOTHING)), name).toBe(true)
    // exe: the same section — once the byte is 0 (the wake's 0x4A97EC or
    // TakeDamage's 0x48DBE7), a ring of [shape+0xC], R = 183 + 0x80 = 311.
    expect(straight(ground([record(name, 1)]), facts({ ...NOTHING, loose: [1] })), name).toBe(false)
  }
})

test('#501 R3: the building or vehicle the search keeps is no wall; a pig of the same number keeps nothing', { tag: '@nodata' }, () => {
  // exe: ai/path-search.md § The other pigs — 0x462530 rings every drawn
  // building and vehicle (0x4625BA..0x4625C6) but what the acting pig is in
  // (0x4625F2) and the search's keep `[ai+0x108]` (0x4625FA), which the arm
  // of kind 0x100 sets to the building the pig is leaving (ai/executor-arms.md
  // § The arms, 0x445138..0x445145).
  const where = ground([record('SHELTER', 5)])
  const said = facts(NOTHING)
  const route = (keep: SearchKeep): boolean => {
    const answer = pathObjectFor(where, said, stillClock).find(TO, 4, true, keep)
    if (typeof answer === 'string') throw new Error(`the search refused: ${answer}`)
    return answer.found && answer.legs === 1
  }
  expect(route(null)).toBe(false)
  expect(route({ mount: 5 })).toBe(true)
  // The battle numbers its pigs and its objects each from its own count: a
  // pig kept with the same number leaves the building ringed.
  expect(route({ pig: 5 })).toBe(false)
})

test('#501 R3: a pig kept is no wall', { tag: '@nodata' }, () => {
  // exe: the same section, 0x4625FA — the pig a walk goes to.
  const said = facts({ ...NOTHING, pigs: [{ id: 7, x: AT_MIDDLE.x, z: AT_MIDDLE.z }] })
  const answer = pathObjectFor(ground([]), said, stillClock).find(TO, 4, true, { pig: 7 })
  if (typeof answer === 'string') throw new Error(`the search refused: ${answer}`)
  expect(answer.found && answer.legs === 1).toBe(true)
})
