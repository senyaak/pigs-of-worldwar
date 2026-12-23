// What the computer's path grid is told of a changed field
// (lib/game/pathField.ts): which pigs are drawn, which floors are loose, which
// mine tiles the battle has changed, and the box a decoy is built with
// (lib/game/breakableBox.ts). Pure, no Electron. What the grid makes of them
// is unit/searchField.spec.ts.

import { test, expect } from '@playwright/test'

import { objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { BUILT_SIDES, builtHalves } from '../src/lib/game/breakableBox'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { die } from '../src/lib/game/health'
import { DISGUISE_MODELS } from '../src/lib/game/hide'
import { createMines } from '../src/lib/game/mines'
import { drawn, loose, pathFieldOf } from '../src/lib/game/pathField'
import { takeDamage } from '../src/lib/game/pieceDamage'
import { NO_POSE } from '../src/lib/game/pose'
import { bootsTarget, targetsOf } from '../src/lib/game/targets'
import { builtMarks } from '../src/lib/game/searchMarks'
import { GRID_OFFSET } from '../src/lib/game/searchGrid'
import { terrain } from './fixture'
import { TrippedBy } from '../src/lib/game/trippedMine'
import { NO_SHELLS } from './mineWorld'

/** Skill 35, the plain MINE (lib/game/mines.ts, `isMine`). */
const MINE = 35

/** Five pigs of one side, the way a battle builds them. */
const fivePigs = (): Pig[] => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['acting', 'dying', 'dead', 'hidden', 'inside'] }],
    spawns: [0, 1, 2, 3, 4].map((i) => ({ x: i * 1000, z: 0, heading: 0, pigClass: 0 }))
  })
  return game.players[0].pigs
}

/** A record of `name` with field 13 = `flags`. */
const record = (name: string, id: number, flags = 0): MapObject => {
  const fields = new Int16Array(31)
  fields[3] = id
  fields[8] = 4
  fields[9] = 1
  fields[10] = 4
  fields[12] = 0xff
  fields[13] = flags
  return objectFromFields(name, fields)
}

test('R1: a pig is drawn alive and while dying; not once gone, hidden or inside', { tag: '@nodata' }, () => {
  const [acting, dying, dead, hidden, inside] = fivePigs()
  // exe: ai/path-search.md § The other pigs, the table of [pig+0x30]'s
  // writers — dying (states 6 and 7) nothing writes it; the dispatcher's 0 at
  // 0x4682C0 (dead or gibbed), Pig::SetHidden's at 0x47D3AC, and the climb-in's
  // at 0x47CAB0, 0x47CB64 and 0x47D723 take it away.
  die(dying)
  die(dead)
  dead.gone = true
  hidden.hidden = true
  expect(drawn(acting, false)).toBe(true)
  expect(drawn(dying, false)).toBe(true)
  expect(drawn(dead, false)).toBe(false)
  expect(drawn(hidden, false)).toBe(false)
  expect(drawn(inside, true)).toBe(false)
  // exe: § The other pigs — the acting pig is never ringed (0x4625EE).
  const field = pathFieldOf({
    pigs: [acting, dying, dead, hidden, inside],
    acting,
    away: (pig) => pig === inside,
    decoys: [{ id: 1, pig: hidden.id, model: 'BUSH1', x: 3000, y: 0, z: 0, yaw: 0, health: 20, healBack: false }],
    mines: [],
    objects: [],
    targets: []
  })
  expect(field.pigs).toEqual([{ id: dying.id, x: 1000, z: 0 }])
  expect(field.decoys).toEqual([{ model: 'BUSH1', x: 3000, z: 0 }])
})

test('R1: a decoy is ringed at the box its kind is built with', { tag: '@nodata' }, () => {
  // exe: objects/breakable-box.md, the switch at 0x48D2CB (bytes 0x48D638,
  // arms 0x48D5B8) — the sides each decoy model's arm hands 0x4AA830.
  // …and the boots', the one other piece the battle builds (0x468634, arm 0x48D2EA).
  expect([...BUILT_SIDES.keys()].sort()).toEqual([...DISGUISE_MODELS, 'BOOTS'].sort())
  expect(builtHalves('CRATE4')).toEqual([128, 96]) // 0x48D307: 0x100, 0xC0, 0xC0
  expect(builtHalves('BUSH1')).toEqual([96, 96]) // 0x48D32F: 0xC0, 0x140, 0xC0
  expect(builtHalves('BUSH2')).toEqual([224, 224]) // 0x48D31B: 0x1C0 each
  expect(builtHalves('BUSH3')).toEqual([96, 96]) // 0x48D32F
  expect(builtHalves('TREEB')).toEqual([96, 96]) // 0x48D354: 0xC0, 0x200, 0xC0
  expect(builtHalves('TREEG')).toEqual([96, 96]) // 0x48D368: 0xC0, 0x2C0, 0xC0
  expect(builtHalves('TREEP')).toEqual([96, 96]) // 0x48D37C: 0xC0, 0x5C0, 0xC0
  expect(builtHalves('TREEPA')).toEqual([64, 64]) // 0x48D402: 0x80, 0x580, 0x80
  expect(builtHalves('TREEW')).toEqual([128, 128]) // 0x48D390: 0x100, 0x380, 0x100
  expect(builtHalves('CACTUS')).toEqual([64, 64]) // 0x48D3A4: 0x80, 0x140, 0x80
  expect(builtHalves('CACT2')).toEqual([64, 32]) // 0x48D3B8: 0x80, 0xC0, 0x40
})

test('#591 R2: a dead pig\'s boots standing are on the field, a ring of 1.4 × 64', { tag: '@nodata' }, () => {
  const [acting] = fivePigs()
  const tree = record('TREEB', 1)
  const field = pathFieldOf({
    pigs: [acting],
    acting,
    away: () => false,
    decoys: [],
    mines: [],
    objects: [tree],
    targets: [...targetsOf([tree]), bootsTarget(2, { x: 3000.6, y: -40, z: -700.2 }, 0)]
  })
  // exe: ai/path-search.md § The other pigs — what a death leaves is no pig:
  // the boots are a breakable of kind 1 (0x48D000(0x1D, ...) at 0x468634),
  // marked when a grid is built; the map's own records are the grid's already.
  expect(field.built).toEqual([{ model: 'BOOTS', x: 3000.6, z: -700.2 }])
  // exe: objects/breakable-box.md, arm 0x48D2EA — pushes 0x40, 0x40, 0x80:
  // a box 64 × 64 × 128, half-extents 32 in x and 64 in z.
  expect(builtHalves('BOOTS')).toEqual([64, 32])
  // exe: ai/path-search.md § What marks a cell — kind 1 goes to 0x461DE4
  // (kind − 2 below 0, ja at 0x461D13): a ring of 1.4 × the larger half-extent
  // in x and z, truncated (0x461E14..0x461E36), ⌊1.4 × 64⌋ = 89, on the
  // boots' whole x and z.
  expect(builtMarks(field.built)).toEqual([
    { kind: 'ring', x: 3000 + GRID_OFFSET, z: -700 + GRID_OFFSET, radius: 89 }
  ])
})

test('R2: a mine that goes off is a cleared bit; one bedded is a set one', { tag: '@nodata' }, () => {
  const pigs: Pig[] = []
  const mines = createMines(
    {
      ...NO_SHELLS,
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      // The file's mine at the tile whose low corner is (−1024, −1024).
      query: terrain(
        () => 0,
        (x, z) => (x === -1024 && z === -1024 ? { type: 0x40 } : {})
      ),
      random: () => 0,
      pose: NO_POSE
    },
    () => undefined
  )
  expect(mines.bits()).toEqual([])
  // exe: ai/path-search.md § A mine that has gone off — the tread clears the
  // live byte's bit, Map::SetMine(…, 0) at 0x46C169.
  expect(mines.tread(-768, -768, TrippedBy.Pig)).toBe(true)
  expect(mines.bits()).toEqual([{ x: -768, z: -768, live: false }])
  // exe: the same table — the plant pass sets it, Map::SetMine(…, 1) at
  // 0x4374CF; the spent tile is live again under a fresh mine.
  const [sapper] = fivePigs()
  sapper.position = { x: -768, y: 0, z: -768 }
  pigs.push(sapper)
  mines.lay(sapper, MINE)
  sapper.position.x = 9000
  mines.bedAll()
  expect(mines.bits()).toEqual([{ x: -768, z: -768, live: true }])
})

test('R3: a floor or roof is loose past a third of its table health, never with the fixed bit', { tag: '@nodata' }, () => {
  const objects = [record('STF01PPP', 1), record('STR06PPP', 2), record('STW01PPP', 3), record('STF01PPP', 4, 0x40)]
  const targets = targetsOf(objects)
  const [floor, roof, wall, fixed] = targets
  // exe: objects/breakable-wake.md § The heal-back — TakeDamage clears
  // [obj+0x89] when a hit leaves the piece under trunc(2·table/3) in 128ths,
  // 2·7680/3 = 5120, 40 of a floor's 60 points (0x48DBB7..0x48DBE7). Left at
  // 40 it is still at rest; under it, loose, though the same hit gives it 15
  // back (0x48DBE1..0x48DBF8).
  takeDamage(floor, 20)
  expect(loose(floor)).toBe(false)
  takeDamage(roof, 21)
  expect(roof.health).toBe(54)
  expect(loose(roof)).toBe(true)
  takeDamage(wall, 30)
  // exe: the same note § The wake — bit 6 of field 13 is [obj+0x28], which
  // TakeDamage refuses at once (0x48D999): the byte stays 1 for good (CAMP's
  // and DEMO's floors).
  takeDamage(fixed, 59)
  expect(loose(fixed)).toBe(false)

  // Only the floors and roofs the arm 0x461D28 asks are reported: not the wall.
  const field = pathFieldOf({
    pigs: [],
    acting: fivePigs()[0],
    away: () => false,
    decoys: [],
    mines: [],
    objects,
    targets
  })
  expect(field.loose).toEqual([2])
})
