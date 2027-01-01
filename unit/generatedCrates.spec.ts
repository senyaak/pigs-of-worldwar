// PHASE 002 (domain) — A GENERATED LEVEL'S CRATES on its ground (#1413): where the
// level load puts them, what each holds, and that they move no pig. Pure: made
// ground and a headless engine on it, no installation.
//
// The source is `objects/gen-objects.md` § The crates and `skills/crate-makers.md`
// § The generated level's crates in the disasm repo. lib/game/generated/crates.ts,
// lib/game/generated/fielding.ts. The draws themselves are
// unit/generatedObjects.spec.ts's, the two machines' unit/networkStart.spec.ts's.

import { expect, test } from '@playwright/test'

import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import type { ScoreGame } from '../src/lib/game/deathMatch'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { FIRST_FIELD_STATES, FieldRow } from '../src/lib/game/fieldConditions'
import type { Game } from '../src/lib/game/game'
import { CRATE_TABLE, crateRecords, placeCrates } from '../src/lib/game/generated/crates'
import { CrtRand } from '../src/lib/game/generated/crtRand'
import { fieldGenerated } from '../src/lib/game/generated/fielding'
import type { GeneratedFielding } from '../src/lib/game/generated/fielding'
import { dropPigs } from '../src/lib/game/generated/pigDrop'
import { amountOf } from '../src/lib/game/inventory'
import { cellsOf } from '../src/lib/game/mapCells'
import { newSides } from '../src/lib/game/multiPlayerSetup'
import { SlotState } from '../src/lib/game/multiPlayerSlots'
import { musterGame } from '../src/lib/game/muster'
import { pickupsOf } from '../src/lib/game/pickups'
import { seeded } from '../src/lib/game/random'
import { skillFromCrate } from '../src/lib/game/skills'
import { terrain, terrainBlocks } from './fixture'

const HIGH = 1000
const flat = (): number => HIGH
const GROUND = terrain(flat)
const CELLS = cellsOf(GROUND)
/** Half a skill crate (0x4643AF). */
const HALF = 96

const TEAMS = Array.from({ length: 2 }, (_, nation) => ({
  name: `TEAM ${nation}`,
  pigNames: Array.from({ length: 9 }, (_row, row) => `N${nation}P${row}`)
}))

/** A large object, whose id the template gave it. */
const pillbox = ((): ReturnType<typeof objectFromFields> => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[1] = HIGH
  fields[3] = 12
  return objectFromFields('PILLBOX', fields)
})()

const fieldedWith = (pickUps: number): GeneratedFielding =>
  fieldGenerated(
    CELLS,
    [pillbox],
    { sides: newSides([SlotState.Player, SlotState.Player], TEAMS, seeded(1)), pigs: FIRST_FIELD_STATES[FieldRow.Pigs] },
    { mirrored: false, pickUps },
    new CrtRand(7)
  )

const cratesIn = ({ objects }: GeneratedFielding): GeneratedFielding['objects'] => objects.filter(({ name }) => name === 'CRATE1')

interface Bench {
  engine: Engine
  game: Game
  step(count?: number): void
}

const bench = ({ squads, objects, stores }: GeneratedFielding, scoreGame: ScoreGame | null = null): Bench => {
  const game = musterGame({ squads, map: 'GENMUD', ground: GROUND, bodyOf: () => NO_BODY }, 2, false, scoreGame)
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects, clips: [], skeleton: [], map: 'GENMUD', parachutes: true },
    bus: createBus(),
    onChanged: () => {},
    query: GROUND,
    respawnStores: stores
  })
  return {
    engine,
    game,
    step(count = 1) {
      for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
    }
  }
}

/** The acting pig walks into the crate, and back out of its way. */
const take = ({ engine, game }: Bench, id: number): number | null => {
  const at = engine.scenery.at(id)
  if (at === null) throw new Error(`no crate ${id}`)
  const pig = game.currentPig
  const from = pig.position
  pig.position = { ...from, x: at.x, z: at.z }
  const skill = engine.scenery.collect(pig)
  pig.position = from
  return skill
}

test('R1 the level has PICK-UPS × 5 crates, drawn after the pigs off the same stream', { tag: '@nodata' }, () => {
  // exe: 0x4534C4..0x4534DA — [0x52076C] × 5, the row's three states.
  for (const pickUps of [0, 1, 2]) {
    const fielding = fieldedWith(pickUps)
    expect(cratesIn(fielding)).toHaveLength(pickUps * 5)
    // exe: 0x453F8A..0x453F9B — after the last pig, on its grid: no pig moves for them.
    expect(fielding.drop).toEqual(fieldedWith(0).drop)
    const sides = fielding.squads.flatMap((squad, side) => squad.spawns.map(() => side))
    const stream = new CrtRand(7)
    const { busy } = dropPigs(CELLS, [pillbox], sides, { mirrored: false, teams: 2 }, stream)
    const placed = placeCrates(CELLS, busy, pickUps, stream)
    expect(cratesIn(fielding).map(({ x, y, z, made }) => ({ x, y, z, ...made }))).toEqual(
      placed.map(({ x, y, z, skill, amount }) => ({ x, y, z, skill, amount }))
    )
  }
})

test('R1 each has an id of its own, past the large objects\'', { tag: '@nodata' }, () => {
  expect(fieldedWith(1).objects.map(({ id }) => id)).toEqual([12, 13, 14, 15, 16, 17])
})

test('R1 each stands from the first step where it was put, its middle 64 over the ground, unturned', { tag: '@nodata' }, () => {
  const fielding = fieldedWith(2)
  const one = bench(fielding)
  one.step(10)
  const { scenery } = one.engine
  expect(scenery.remaining()).toHaveLength(10)
  for (const crate of cratesIn(fielding)) {
    // exe: 0x453554, 0x4535B4..0x4535BB — SampleHeight + 64 as the centre, the angle 0;
    // 0x4535CC — no canopy, so it is not woken and nothing moves it.
    expect(scenery.at(crate.id)).toEqual({ x: crate.x, y: -(HIGH + 64), z: crate.z })
    expect(scenery.bodyOf(crate.id)?.at.turn).toEqual({ x: 0, y: 0, z: 0, w: 1 })
    expect(scenery.awake(crate.id)).toBe(false)
  }
})

test('R1 what it holds is the table\'s skill as it stands, and not what a map\'s crate byte turns into', { tag: '@nodata' }, () => {
  const crates = CRATE_TABLE.map(({ skill, amount }, k) => ({ col: 0, row: 0, x: k * 512, y: 0, z: 0, skill, amount }))
  // exe: 0x4535CA, 0x4535CB — the row's skill and amount, handed over unchanged.
  expect(pickupsOf(crateRecords(crates, 1)).map(({ kind, skill, amount }) => ({ kind, skill, amount }))).toEqual(
    CRATE_TABLE.map(({ skill, amount }) => ({ kind: 'crate', skill, amount }))
  )
  // exe: 0x4D9DC8 — the byte table would hand over another for most of them.
  expect(CRATE_TABLE.filter(({ skill }) => skillFromCrate(skill) !== skill).length).toBeGreaterThan(10)
})

test('R1 a pig that walks into one takes what it holds', { tag: '@nodata' }, () => {
  const fielding = fieldedWith(1)
  const one = bench(fielding)
  one.step(10)
  for (const { id, made } of cratesIn(fielding)) {
    if (made === undefined) throw new Error('a crate the level made holds nothing')
    const pig = one.game.currentPig
    pig.carrying.length = 0
    expect(take(one, id)).toBe(made.skill)
    expect(amountOf(pig.carrying, made.skill)).toBe(made.amount)
  }
  expect(one.engine.scenery.remaining()).toEqual([])
})

test('R1 in a death match one comes back down onto the ground over its spot', { tag: '@nodata' }, () => {
  const fielding = fieldedWith(1)
  const one = bench(fielding, { target: 5 })
  one.step(10)
  const [crate] = cratesIn(fielding)
  take(one, crate.id)
  // exe: 0x464715 — 2560 over the spot it was made at.
  expect(one.engine.scenery.heldAt(crate.id)?.y).toBe(-(HIGH + 64) - 0xa00)
  const due = one.game.handovers + 5 * 2 + 7
  for (let n = 0; one.game.handovers < due; n++) {
    if (n > 200) throw new Error('the turns never pass')
    one.game.cutTurnStart()
    one.game.hurryTurn(STEP_SECONDS / 2)
    const from = one.game.handovers
    for (let k = 0; one.game.handovers === from && k < 2000; k++) {
      one.engine.battle.cutTurnBeat()
      one.step()
    }
  }
  for (let k = 0; one.engine.airDrops.falling() > 0 && k < 4000; k++) one.step()
  // exe: objects/pickup-height.md § A woken pickup lands and stops — its bottom on the ground.
  expect(one.engine.scenery.at(crate.id)).toEqual({ x: crate.x, y: -(HIGH + HALF), z: crate.z })
})
