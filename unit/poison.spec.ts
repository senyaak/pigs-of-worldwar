// PHASE 002 (domain) — the POISON bit, and the swamp that sets it. Pure, no
// Electron.
//
// The exe's shape (`weapons/gas.md` in the disasm repo): bit 8 of the status
// word, NO timer — ten points at the start of every one of the pig's own
// turns, for ever, killing under eleven — and any heal takes it off
// (`Pig::Heal` zeroes the word; the engine cures on the `healed` event).

import { test, expect } from '@playwright/test'

import { POISON_PER_TURN, createPoison } from '../src/lib/game/poison'
import { POISONED_MISS_HEALTH, missesTurn } from '../src/lib/game/missedTurn'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { SWIMMERS, createDrowning } from '../src/lib/game/drowning'
import { SWAMP_TILE } from '../src/lib/game/terrain'
import { TILE_WATER } from '../src/lib/formats/pmg'
import type { Pig } from '../src/lib/game/game'
import type { BattleEvent } from '../src/lib/game/events'
import { terrain } from './fixture'

const pigAt = (health: number, id = 1): Pig =>
  ({
    id,
    name: 'SCOUT',
    index: 0,
    health,
    carrying: [],
    holding: null,
    position: { x: 0, y: 0, z: 0 },
    body: NO_BODY,
    heading: 0,
    pigClass: 8,
    record: 8,
    gone: false,
    drop: null
  }) as unknown as Pig

const field = (): { poison: ReturnType<typeof createPoison>; heard: BattleEvent[] } => {
  const heard: BattleEvent[] = []
  return { poison: createPoison({ training: false }, (event) => heard.push(event)), heard }
}

test('ten points at the pig\'s own turn, for ever — and a fresh bit is announced once', { tag: '@nodata' }, () => {
  const { poison, heard } = field()
  const pig = pigAt(75)
  poison.afflict(pig)
  poison.afflict(pig)
  expect(heard.filter((one) => one.kind === 'poisoned')).toHaveLength(1)
  poison.turnStarted(pig)
  poison.turnStarted(pig)
  expect(pig.health).toBe(75 - 2 * POISON_PER_TURN)
  const bitten = heard.filter((one) => one.kind === 'damaged')
  expect(bitten).toHaveLength(2)
  expect(bitten[0]).toMatchObject({ amount: POISON_PER_TURN, pig: pig.id })
})

test('under eleven it dies the moment it takes its turn', { tag: '@nodata' }, () => {
  const { poison, heard } = field()
  const pig = pigAt(10)
  poison.afflict(pig)
  poison.turnStarted(pig)
  expect(pig.health).toBe(0)
  expect(heard.some((one) => one.kind === 'killed' && one.pig === pig.id)).toBe(true)
})

test('a poisoned pig on ten points or fewer misses its turn; over ten it plays', { tag: '@nodata' }, () => {
  // exe: weapons/gas.md § FREEZE, 0x48F8F2..0x48F902 — `Game::NextTurn` tests
  // the poison's bit and then `cmp [pig+0x4C], 0x500` / `jg` past mode 3:
  // 0x500 128ths, ten points, and ten itself goes to mode 3.
  expect(POISONED_MISS_HEALTH).toBe(10)
  expect(missesTurn(false, true, 10)).toBe(true)
  expect(missesTurn(false, true, 1)).toBe(true)
  expect(missesTurn(false, true, 10.5)).toBe(false)
  expect(missesTurn(false, true, 11)).toBe(false)
  // …the line is the poison's alone: an unpoisoned pig on ten plays its turn
  // (the `je` at 0x48F8F9 skips the compare).
  expect(missesTurn(false, false, 10)).toBe(false)
  // exe: 0x48F8E0 — a frozen pig misses it at any health (UNCHANGED, #65).
  expect(missesTurn(true, false, 75)).toBe(true)
  expect(missesTurn(true, true, 75)).toBe(true)
})

test('a cure takes it off — the next turn costs nothing', { tag: '@nodata' }, () => {
  const { poison, heard } = field()
  const pig = pigAt(75)
  poison.afflict(pig)
  poison.cure(pig.id)
  expect(poison.poisoned(pig)).toBe(false)
  poison.turnStarted(pig)
  expect(pig.health).toBe(75)
  expect(heard.filter((one) => one.kind === 'damaged')).toHaveLength(0)
  // …and the training ground spares a poisoned pig the way it spares any hit.
  const heardT: BattleEvent[] = []
  const spared = createPoison({ training: true }, (event) => heardT.push(event))
  const trainee = pigAt(5, 2)
  spared.afflict(trainee)
  spared.turnStarted(trainee)
  expect(trainee.health).toBe(1)
  expect(heardT.some((one) => one.kind === 'killed')).toBe(false)
})

// The SWAMP puts the same bit on. exe: `water/notes.md` and `movement/clips.md`,
// 0x470082 -> 0x4700de — in the water's tick, a masked tile type of 11 jumps
// past the class test and sets the poison bit. The type is read MASKED
// (0x46fde4): a shipped swamp tile stores 0x2b, type 11 under the water bit
// (`docs/facts/terrain.md`, measured), which is what these tiles store.
const SWAMP = TILE_WATER | SWAMP_TILE
/** Open water, type 4 under the bit — the other kind a pig swims in. */
const OPEN_WATER = TILE_WATER | 4

const wade = (stored: number, pig: Pig): { poison: ReturnType<typeof createPoison>; heard: BattleEvent[] } => {
  const { poison, heard } = field()
  const query = terrain(
    () => 0,
    () => ({ type: stored })
  )
  const drowning = createDrowning({ pigs: () => [pig], query, training: false, poison, players: 1 }, (event) => heard.push(event))
  drowning.update(FRAME_SECONDS, { acting: null, walkAway: false, aloft: () => false, attacking: () => false, riding: () => false })
  return { poison, heard }
}

test('the swamp poisons a pig in it, and other water does not', { tag: '@nodata' }, () => {
  expect(SWAMP).toBe(0x2b)
  // exe: water/notes.md, 0x4700de — type 11: the bit goes on, announced once.
  const bogged = pigAt(75)
  const swamp = wade(SWAMP, bogged)
  expect(swamp.poison.poisoned(bogged)).toBe(true)
  expect(swamp.heard.filter((one) => one.kind === 'poisoned')).toHaveLength(1)
  // exe: water/notes.md, 0x470082 — any other type falls through to the class
  // test and never reaches the bit.
  const soaked = pigAt(75)
  expect(wade(OPEN_WATER, soaked).poison.poisoned(soaked)).toBe(false)
})

test('the swamp spares no class: a swimmer takes its bite there', { tag: '@nodata' }, () => {
  // exe: water/notes.md, 0x470082 -> 0x4700de — the jump skips the exemption
  // of classes 4 and 14..16 (0x47008d), so the bite at 0x4700e5 lands on them.
  const swimmerClass = 4
  expect(SWIMMERS.has(swimmerClass)).toBe(true)
  const commando = (): Pig => ({ ...pigAt(75), pigClass: swimmerClass }) as Pig
  const inBog = commando()
  wade(SWAMP, inBog)
  expect(inBog.health).toBeLessThan(75)
  const inOpen = commando()
  wade(OPEN_WATER, inOpen)
  expect(inOpen.health).toBe(75)
})
