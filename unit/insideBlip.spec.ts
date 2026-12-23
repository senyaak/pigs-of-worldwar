// PHASE 002 (domain) — A PIG INSIDE A BUILDING OR A VEHICLE on the battle's map
// (#812). Pure, no Electron, no installation.
//
// A pig inside keeps its blip, at the middle of what it is in. A scout, a sniper
// or a spy inside keeps one on the other sides' turns too, where one on foot has
// none: the exe's defect (docs/facts/exe-fixes.md), and its blip is white. Every
// number is off `scanner/inside-blip.md`: exe 0x440C67..0x440C95 and 0x440E0F,
// dll 0x1000493A, 0x10004991 and 0x100049A1.

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { die } from '../src/lib/game/health'
import { createIndoors } from '../src/lib/game/indoors'
import type { Building, Indoors } from '../src/lib/game/indoors'
import { createLocomotion } from '../src/lib/game/locomotion'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import { BLINK_SECONDS, pigBlips } from '../src/lib/game/scanner'
import type { Blip } from '../src/lib/game/scanner'
import { terrain } from './fixture'

// exe: scanner/visibility.md — classes 8, 9 and 10 (0x440C67).
const SCOUT = 8
const SNIPER = 9
const SPY = 10
const GRUNT = 0

// exe: scanner/blips.md, dll 0x1002BE70 — a British pig's green, a French one's
// blue; dll 0x100049A1 — the white, 0xFFFFFFFF.
const GREEN = [0, 255, 0]
const BLUE = [0, 0, 255]
const WHITE = [255, 255, 255]

const OURS = 0
const THEIRS = 1

const record = (id: number, name: string, x: number, z: number): MapObject =>
  ({
    id,
    name,
    x,
    y: 176,
    z,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null
  }) as unknown as MapObject

const TANK = record(1, 'TANK', 4096, -2048)
const SHELTER = record(2, 'SHELTER', -5120, 3072)
const PILLBOX = record(3, 'PILLBOX', 8192, 8192)
const BIG_GUN = record(4, 'BIG_GUN', -8192, -8192)
const MOUNTS = [TANK, SHELTER, PILLBOX, BIG_GUN]

interface Field {
  /** What the map shows on this side's turn, the pigs in squad order. */
  blips(acting: number, clock?: number, targeting?: boolean): Blip[]
  indoors: Indoors
  enemy: Pig
  /** The enemy put in the mount of this record. */
  putIn(record: MapObject): Building
}

/** One pig of ours, a British grunt that acts, and one French pig of this class on
 * flat ground, with one of each mount standing about. */
const field = (pigClass: number): Field => {
  const query = terrain(() => 0)
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['Nobby'] },
      { name: 'THEIRS', pigNames: ['Pierre'] }
    ],
    spawns: [
      { x: 1024, z: 1024 },
      { x: -1024, z: 512, pigClass }
    ]
  })
  const indoors = createIndoors(MOUNTS, () => {}, (pig) => game.players.findIndex((side) => side.pigs.includes(pig)))
  const enemy = game.players[THEIRS].pigs[0]
  return {
    indoors,
    enemy,
    blips: (acting, clock = 0, targeting = false) =>
      pigBlips(
        game.players,
        acting,
        clock,
        { away: (pig) => game.waiting(pig), inside: (pig) => indoors.inside(pig) !== null, targeting },
        SHIPPED_PATCHES
      ),
    putIn(at) {
      const mount = indoors.all().find((one) => one.id === at.id)
      if (mount === undefined) throw new Error(`${at.name} is no mount`)
      indoors.seat(enemy, mount, createLocomotion(query, enemy.position.x, enemy.position.z, enemy.heading))
      return mount
    }
  }
}

test("R1: an enemy sniper inside a TANK on the player's turn is a white blip at the tank's centre", { tag: '@nodata' }, () => {
  const { blips, putIn } = field(SNIPER)
  putIn(TANK)
  // exe: 0x440E0F turns the no-blip word 0xFF into 0xFF01, which dll 0x1000493A
  // does not drop; dll 0x10004991, 0x100049A1 — bit 1 of its size picks white.
  // It is the pig's own marker, kind 0 (dll 0x100049E9), where the pig is seated:
  // the hull's centre (0x49A5F2..0x49A64D).
  expect(blips(OURS)[1]).toEqual({ x: TANK.x, z: TANK.z, icon: 'iconpig', colour: WHITE })
})

test('R1: it holds steady, where the camera\'s own pig blinks between white and its colour', { tag: '@nodata' }, () => {
  const { blips, putIn } = field(SNIPER)
  putIn(TANK)
  const turns = [0, 1, 2, 3].map((half) => blips(OURS, half * BLINK_SECONDS).map((one) => one.colour))
  // exe: 0x440C89 writes the one word on every picture, with no look at the clock
  // the camera's subject takes its two from (0x440C48).
  expect(turns.map(([, sniper]) => sniper)).toEqual([WHITE, WHITE, WHITE, WHITE])
  expect(turns.map(([acting]) => acting)).toEqual([GREEN, WHITE, GREEN, WHITE])
})

test('R1: a scout, a sniper and a spy alike, in a building, a gun or a vehicle alike', { tag: '@nodata' }, () => {
  for (const pigClass of [SCOUT, SNIPER, SPY]) {
    for (const mount of MOUNTS) {
      const { blips, putIn } = field(pigClass)
      putIn(mount)
      // exe: 0x44E4EB..0x44E4F7 asks only that the pig is in something; neither
      // the class of the mount nor which of the three the pig is comes into it.
      expect(blips(OURS)[1], `class ${pigClass} in a ${mount.name}`).toEqual({
        x: mount.x,
        z: mount.z,
        icon: 'iconpig',
        colour: WHITE
      })
    }
  }
})

test("R2: on its own side's turn the sniper inside is an ordinary blip in its colour", { tag: '@nodata' }, () => {
  const { blips, putIn } = field(SNIPER)
  putIn(TANK)
  // exe: 0x440C81 finds its team the turn's, and the word is 4 (0x440C95): its size
  // has bit 1 down, so the colour is its nation's (dll 0x100049A9..0x100049DE).
  for (const clock of [0, BLINK_SECONDS]) {
    expect(blips(THEIRS, clock)[1]).toEqual({ x: TANK.x, z: TANK.z, icon: 'iconpig', colour: BLUE })
  }
})

test('UNCHANGED: on foot it has no blip off its turn, before it gets in and once it is out', { tag: '@nodata' }, () => {
  const { blips, putIn, indoors, enemy } = field(SNIPER)
  // exe: 0x440C89, dll 0x1000493A — 0xFF, dropped: a drawn pig's word is not
  // negated (0x440E01..0x440E06).
  expect(blips(OURS)).toHaveLength(1)
  putIn(TANK)
  expect(blips(OURS)).toHaveLength(2)
  // exe: 0x469CA7 — the way out draws it again at the press.
  indoors.leave(enemy)
  expect(blips(OURS)).toHaveLength(1)
  expect(blips(THEIRS)[1].colour).toEqual(BLUE)
})

test('UNCHANGED: an occupant of any other class keeps its colour on every turn', { tag: '@nodata' }, () => {
  const { blips, putIn } = field(GRUNT)
  putIn(TANK)
  // exe: the word 4 negated is −4 (0x440C95, 0x440E0F), whose size is still 4.
  for (const acting of [OURS, THEIRS]) {
    expect(blips(acting)[1], `side ${acting}'s turn`).toEqual({ x: TANK.x, z: TANK.z, icon: 'iconpig', colour: BLUE })
  }
})

test('a sniper that died inside has no blip', { tag: '@nodata' }, () => {
  const { blips, putIn, enemy } = field(SNIPER)
  putIn(TANK)
  die(enemy)
  // exe: damage/dying-inside.md — taken off the mount at its death (0x467D7E)
  // with its draw byte still down, so it never reaches the draw (0x44E4E4).
  expect(blips(OURS)).toHaveLength(1)
})

test('in the targeting view the sniper inside has none', { tag: '@nodata' }, () => {
  const { blips, putIn } = field(SNIPER)
  putIn(TANK)
  // exe: 0x440B2B goes to mode 9's own arm, which hands the library no model of
  // an off-turn one (0x440B7E..0x440BA1).
  expect(blips(OURS, 0, true)).toHaveLength(1)
})
