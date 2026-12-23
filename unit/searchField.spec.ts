// The computer's path grid on a field the battle has changed, built the way
// the brain builds it (lib/game/aiGround.ts, `pathObjectFor`) on a synthetic
// map, and the map's cells its walk choosers read off the same field
// (`oraclesFor`). Pure, no Electron.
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
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import type { AiFacts, AiOracles } from '../src/lib/game/ai'
import { oraclesFor, pathObjectFor } from '../src/lib/game/aiGround'
import type { AiGround } from '../src/lib/game/aiGround'
import { NO_FALLBACK } from '../src/lib/game/fallbackSpot'
import { LOOK_OUT, highestNear } from '../src/lib/game/highGround'
import { lobDirection, lookOut } from '../src/lib/game/lobSpot'
import { tileOf } from '../src/lib/game/mapCells'
import type { MapCells } from '../src/lib/game/mapCells'
import { ObstacleField } from '../src/lib/game/obstacles'
import { createWaterMemo } from '../src/lib/game/pathfind'
import type { PathField } from '../src/lib/game/pathField'
import type { Seen } from '../src/lib/game/ai'
import { stillClock } from '../src/lib/game/searchClock'
import type { SearchKeep } from '../src/lib/game/pathSearch'
import { SKILL } from '../src/lib/game/skills'
import { terrain } from './fixture'

/** A tile's middle, in world units. */
const centre = (tile: number): number => tile * 512 + 256 - 0x4000

/** The thing under test's tile, and the pig's walk across it. */
const MIDDLE = 30
const FROM = { x: centre(30), z: centre(25) }
const TO = { x: centre(30), z: centre(35) }

const NOTHING: PathField = { pigs: [], decoys: [], built: [], mines: [], loose: [] }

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
  secondLap: false,
  // The walk's patch on (lib/game/walkPatch.ts): the search runs.
  patches: { ...SHIPPED_PATCHES, walk: true },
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
  gone: [],
  friends: seen.friends ?? [],
  swimming: false,
  goingHome: false,
  swims: false,
  thrown: null,
  chargeWait: false,
  airCalled: false,
  jet: null,
  clock: 0,
  crates: [],
  bursts: 0,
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

test('#591 R2: a dead pig\'s boots on the field when the grid is built are in the way; boots left after it are not', { tag: '@nodata' }, () => {
  // exe: ai/path-search.md § The other pigs — the boots are a breakable of
  // kind 1 that the object switch sends to 0x461DE4 when the grid is built: a
  // ring of ⌊1.4 × 64⌋ = 89 (the box 0x48D2EA..0x48D2F6), R = 89 + 0x80 = 217,
  // under 512: the four axis points, all inside the boots' own tile.
  const boots = { ...NOTHING, built: [{ model: 'BOOTS', x: AT_MIDDLE.x, z: AT_MIDDLE.z }] }
  expect(straight(ground([]), facts(boots))).toBe(false)
  // exe: the same section — the object marks are made once, at the build:
  // boots left after it are not on that grid. A path object built before the
  // death keeps its open line however the field has changed since.
  const before = pathObjectFor(ground([]), facts(NOTHING), stillClock)
  const answer = before.find(TO, 4, true, null)
  if (typeof answer === 'string') throw new Error(`the search refused: ${answer}`)
  expect(answer.found && answer.legs === 1).toBe(true)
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

/** The world's oracles for the pig at `FROM` on `where`, as the brain asks
 * them (lib/game/aiGround.ts, `oraclesFor`). */
const oracles = (where: AiGround, field: PathField): AiOracles =>
  oraclesFor(where, facts(field), () => 0, stillClock)

/** The mine of the file at the middle tile, set off. */
const SPENT: PathField = { ...NOTHING, mines: [{ x: centre(MIDDLE), z: centre(MIDDLE), live: false }] }

test('#592 R1: the lob spot takes a spent mine\'s tile as open', { tag: '@nodata' }, () => {
  // The target seven tiles short of the middle along x, so direction 2,
  // (1, 0), looks 3584 out at the middle tile (exe: 0xE00, 0x447FE4; the
  // pairs of 0x4C2F00).
  const target = { x: centre(MIDDLE - 7), z: centre(MIDDLE) }
  const out = lookOut(SKILL.GRENADE, false)
  // A roll of 0.3 picks index 2 of those kept: direction 2 with all eight
  // open, direction 3 with the middle shut (exe: `rand` modulo the count,
  // 0x449D6C..0x449D78).
  const pick = (cells: MapCells): number => lobDirection(cells, target, out, () => 0.3)
  // exe: ai/walk-choice.md § The lobbed shot's spot — 0x449BE0 shuts a tile
  // whose flag byte, the map's +0x13B0E, has bit 6 (0x449CC0..0x449D16).
  expect(pick(oracles(ground([], true), NOTHING).cells())).toBe(3)
  // exe: ai/path-search.md § A mine that has gone off — that byte is the live
  // one, [[0x537FA0]+0x14] + 0x13B0E, which Map::SetMine 0x4A6F00 clears when
  // the mine goes off (0x4A6F82, 0x4A6F90): the tile is open again.
  expect(pick(oracles(ground([], true), SPENT).cells())).toBe(2)
})

test('#592 R1: the high ground takes a spent mine\'s tile as open', { tag: '@nodata' }, () => {
  // Flat ground but the middle tile's stored corner, its low-x high-z vertex
  // (lib/game/mapCells.ts), raised: the one tile above 0, five tiles from the
  // pig along +z.
  const corner = { x: (MIDDLE - 32) * 512, z: (MIDDLE + 1 - 32) * 512 }
  const hill = (mined: boolean): AiGround => ({
    ...ground([], mined),
    query: terrain(
      (x, z) => (tileOf(x) === tileOf(corner.x) && tileOf(z) === tileOf(corner.z) ? 200 : 0),
      (x, z) => (mined && tileOf(x) === MIDDLE && tileOf(z) === MIDDLE ? { type: 0x40 } : {})
    )
  })
  const near = (where: AiGround, field: PathField): ReturnType<typeof highestNear> =>
    highestNear(oracles(where, field).cells(), FROM.x, FROM.z, LOOK_OUT)
  expect(near(hill(false), NOTHING)).toEqual({ direction: 0, step: MIDDLE - 25 })
  // exe: ai/walk-choice.md § The high ground — 0x447280 skips a tile whose
  // flag byte has bit 6 (0x447380..0x4473C7).
  expect(near(hill(true), NOTHING)).toBeNull()
  // exe: ai/path-search.md § A mine that has gone off — the same live byte,
  // cleared by Map::SetMine 0x4A6F00 (0x4A6F82): the tile counts again.
  expect(near(hill(true), SPENT)).toEqual({ direction: 0, step: MIDDLE - 25 })
})
