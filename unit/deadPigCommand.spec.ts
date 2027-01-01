// A DEAD PIG RUNS ITS MARKER'S COMMAND. Pure, no Electron.
//
// The death dispatcher (0x4680E0) ends every kind it builds a corpse for —
// land, water, swamp, gib — with the shared tail: the camera on the dying pig
// (0x468AA8), then `Object::RunScript` on the pig itself (0x468AE5,
// `damage/remains.md` § The end; `script/notes.md` § Who runs it). The command
// it runs is the one the loader hung on the pig from its marker (0x4A62A7,
// `script/move-to-objective.md`). An opcode 1 makes a crate at the command's
// own tile, built "just placed", so it waits hidden for the crate turn
// (0x4AA1BD, 0x46422D; `turns/crate-turn-camera.md`). The corpse is wired to a
// REAL scenery the way the engine wires it (lib/game/engine.ts, `runScript`).
// The same on SUPLINE's own markers, in a headless battle, is
// e2e/002/objective-dead-pig.spec.ts.

import { test, expect } from '@playwright/test'

import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { createCorpses, DeathKind } from '../src/lib/game/corpses'
import { createScenery } from '../src/lib/game/scenery'
import type { Scenery } from '../src/lib/game/scenery'
import { tileCentre } from '../src/lib/game/scriptDrop'
import { HELD_LIFT } from '../src/lib/game/crateTurn'
import { skillFromCrate } from '../src/lib/game/skills'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { NO_BODY } from '../src/lib/game/body'
import type { Anim } from '../src/lib/game/anim'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { terrain } from './fixture'

/** A spawn marker carrying one command: field 14 the opcode, field 15 the
 * wait label low and the value high, field 16 the amount, 25/27 the drop point
 * (the layout 0x4A7130 builds from — `script/notes.md`). */
const marker = (id: number, opcode: number, value: number, amount: number, at: { x: number; z: number }): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[0] = 1000
  fields[2] = -2000
  fields[3] = id
  fields[14] = opcode
  fields[15] = value << 8
  fields[16] = amount
  fields[25] = at.x
  fields[27] = at.z
  return objectFromFields('CO_ME', fields)
}

/** SUPLINE's CO_ME markers carry opcode 1; any crate byte does here — 51 is
 * ARTGUN's (unit/scriptDrop.spec.ts). */
const VALUE = 51
const DROP_AT = { x: -9468, z: 505 }

const pigAt = (x: number, z: number): Pig =>
  ({
    id: 4,
    health: 0,
    medals: 0,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    gone: false
  }) as unknown as Pig

/** The clips are done the moment they start: the dying plays nothing out. */
const quickAnim = (): Anim =>
  ({
    setClip: () => {},
    overlay: () => {},
    playOnce: () => {},
    animating: () => false
  }) as unknown as Anim

/** What happened, in order: the battle's events and the corpse's own blast. */
type Logged = BattleEvent | { kind: 'blast' }

interface Bench {
  log: Logged[]
  /** Each canopy drop the scenery asked for (lib/game/airDrop.ts, `send`). */
  sent: { id: number; fromY: number; lift: number }[]
  scenery: Scenery
  die: (pig: Pig, atOnce: DeathKind | null) => void
}

const bench = (record: MapObject): Bench => {
  const log: Logged[] = []
  const sent: Bench['sent'] = []
  const scenery = createScenery(
    [record],
    false,
    false,
    () => pigAt(0, 0),
    (id, fromY, lift) => sent.push({ id, fromY, lift }),
    () => 0,
    () => 0,
    (event) => log.push(event),
    () => false
  )
  const corpses = createCorpses(
    {
      anim: quickAnim(),
      query: terrain(() => 0),
      tumbling: () => false,
      still: () => {},
      roll: () => 0,
      seatedAt: () => null,
      acting: () => false,
      sideOf: () => 0,
      poisoned: () => false,
      sweep: () => {},
      blast: () => log.push({ kind: 'blast' }),
      handOut: (skill, amount, at, bearing) => scenery.handOut(skill, amount, at, bearing),
      leaveBoots: () => scenery.claimId(),
      // The engine's wiring: the pig's marker record (`Game.recordOf`).
      runScript: (_pig, fromY) => scenery.advance(record.id, fromY),
      scoreGame: null,
      respawn: () => {}
    },
    (event) => log.push(event)
  )
  const die = (pig: Pig, atOnce: DeathKind | null): void => {
    corpses.claim(pig, atOnce)
    // Marked as the turn-end pass marks it (exe: damage/dying-body.md, 0x49778A).
    if (atOnce === null) corpses.mark(pig)
    for (let step = 0; step < 4 && corpses.live() > 0; step++) corpses.update(STEP_SECONDS)
    expect(pig.gone, 'the death played out').toBe(true)
  }
  return { log, sent, scenery, die }
}

const where = (log: Logged[], kind: Logged['kind']): number => log.findIndex((one) => one.kind === kind)

test('a pig dying on land runs its marker command last: opcode 1 makes a crate at the tile, held', { tag: '@nodata' }, () => {
  const record = marker(9, 1, VALUE, 1, DROP_AT)
  const { log, sent, scenery, die } = bench(record)
  // Before the death, nothing: today's gap was that it never ran.
  expect(scenery.holding()).toBe(false)
  die(pigAt(1000, -2000), null)
  // exe: damage/remains.md § The end — 0x468AE5 comes after the kind's arm
  // (the blast, 0x4688AD) and the camera (0x468AA8): the corpse's bang and its
  // remains first, the command after.
  const made = log.find((one) => one.kind === 'crateMade')
  if (made?.kind !== 'crateMade') throw new Error('the command made no crate')
  expect(where(log, 'blast')).toBeGreaterThanOrEqual(0)
  expect(where(log, 'blast')).toBeLessThan(where(log, 'crateMade'))
  expect(where(log, 'remains')).toBeLessThan(where(log, 'crateMade'))
  // exe: script/notes.md, 0x4AA1BD — a value byte that is not 0xFF makes model
  // 0x14, CRATE1, at `tile << 9 − 0x3F00` of the command's own tile (0x4A7130):
  // -9468 is tile 13, centre -9472; 505 is tile 32, centre 256 — not where the
  // pig died.
  expect(made.name).toBe('CRATE1')
  expect(tileCentre(DROP_AT.x)).toBe(-9472)
  expect(tileCentre(DROP_AT.z)).toBe(256)
  expect({ x: made.at.x, z: made.at.z }).toEqual({ x: -9472, z: 256 })
  // exe: 0x4AA1BD's maker passes 1 for the "just placed" byte (0x46422D), so
  // the crate waits hidden for the crate turn (0x46450D..0x464559,
  // `turns/crate-turn-camera.md`).
  expect(scenery.holding()).toBe(true)
  expect(log).toContainEqual({ kind: 'shown', id: made.id, visible: false })
  const crate = scenery.uncollected().find((one) => one.id === made.id)
  // exe: 0x4AA1BD — the value through 0x4D9DC8, × `[cmd+4]`.
  expect(crate?.skill).toBe(skillFromCrate(VALUE))
  expect(crate?.amount).toBe(1)
  // exe: 0x4AA2CE..0x4AA2E0 — the sergeant's supply line, section 4.
  expect(log.filter((one) => one.kind === 'sergeant').map((one) => (one.kind === 'sergeant' ? one.section : 0))).toEqual([4])
  // Nothing is sent down at the death itself…
  expect(sent).toEqual([])
  // …but by the crate turn, from 0xA00 over its place (0x4661A0 → 0x466010).
  expect(scenery.crateTurn()).toEqual([made.id])
  expect(sent).toEqual([{ id: made.id, fromY: made.at.y, lift: HELD_LIFT }])
})

test('every kind of death runs it, once, after the remains', { tag: '@nodata' }, () => {
  // exe: damage/remains.md § The end, every kind but 4 — land, water, swamp and
  // the gib all reach 0x468AA8 and 0x468AE5; kind 4, the departed network
  // side's, returns at 0x468B62 and has no caller here (`DeathKind`).
  for (const kind of [DeathKind.Land, DeathKind.Water, DeathKind.Swamp, DeathKind.Gibbed]) {
    const record = marker(9, 1, VALUE, 1, DROP_AT)
    const { log, die } = bench(record)
    die(pigAt(1000, -2000), kind)
    const made = log.filter((one) => one.kind === 'crateMade')
    expect(made, `kind ${kind}`).toHaveLength(1)
    expect(where(log, 'remains'), `kind ${kind}`).toBeLessThan(where(log, 'crateMade'))
  }
})

test('a marker with no command makes nothing when its pig dies', { tag: '@nodata' }, () => {
  const record = marker(9, 0, 0, 0, DROP_AT)
  const { log, scenery, die } = bench(record)
  die(pigAt(1000, -2000), null)
  expect(log.filter((one) => one.kind === 'crateMade')).toEqual([])
  expect(scenery.holding()).toBe(false)
})
