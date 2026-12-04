// A PILLBOX'S MAGAZINE — three rounds each of 45 HEAVY M-GUN and 46 FLAME
// THROWER, built into the building, and the rounds a shot from its seat takes
// out of them.
//
// The reading is `weapons/emplaced.md` § Where the two skills come from and
// `weapons/artillery.md` § The gun owns the shells (the cells, 0x43F439), with
// `skills/menu.md` § A building's magazine and `Pig::Attack`'s spend (the
// building's arm, 0x469857..0x4698B5), in the disasm repo.

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import type { Anim } from '../src/lib/game/anim'
import type { Bullets } from '../src/lib/game/bullets'
import { buildingMagazine } from '../src/lib/game/buildings'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { Heals } from '../src/lib/game/healing'
import { choosableIn, createIndoors } from '../src/lib/game/indoors'
import type { Building, Indoors } from '../src/lib/game/indoors'
import type { Slot } from '../src/lib/game/inventory'
import type { Lobs } from '../src/lib/game/lobs'
import { createLocomotion } from '../src/lib/game/locomotion'
import { mountMagazine } from '../src/lib/game/mounts'
import type { Sights } from '../src/lib/game/sights'
import type { Strikes } from '../src/lib/game/strikes'
import type { MapObject } from '../src/lib/formats/pog'
import { createSkillMenu } from '../src/renderer/src/ui/skillMenu'
import { terrain } from './fixture'

const HEAVY_M_GUN = 45
const FLAME_THROWER = 46
const PILLBOX = 4

const record = (id: number, name: string): MapObject =>
  ({
    id,
    name,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    box: { x: 640, y: 384, z: 384 },
    contents: null
  }) as unknown as MapObject

interface Scene {
  indoors: Indoors
  pillbox: Building
  first: Pig
  second: Pig
}

/** A map holding one PILLBOX and nothing else, and two pigs of one side with
 * empty trotters, neither of them in it yet. */
function scene(): Scene {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['first', 'second'] }],
    spawns: [
      { x: 0, z: 0, heading: 0 },
      { x: 100, z: 0, heading: 0 }
    ]
  })
  const [first, second] = game.players[0].pigs
  first.carrying.length = 0
  second.carrying.length = 0
  const indoors = createIndoors([record(1, 'PILLBOX')], () => {}, () => 0)
  return { indoors, pillbox: indoors.all()[0], first, second }
}

/** Put `pig` in the pillbox the way the map loader seats one. */
function seat({ indoors, pillbox }: Scene, pig: Pig): void {
  const query = terrain(() => 0)
  indoors.seat(pig, pillbox, createLocomotion(query, pig.position.x, pig.position.z, pig.heading))
}

/** The menu `pig` is shown where it sits. */
function menuOf({ indoors }: Scene, pig: Pig): Slot[] {
  const inside = indoors.inside(pig)
  expect(inside).not.toBeNull()
  return choosableIn(pig.carrying, inside, inside === null ? 0 : indoors.aboard(inside.id).length)
}

/**
 * Fire `skill` once from the seat `pig` is in, through the real attack: the
 * press, the ten-frame fuse, and the round leaving. The magazine is the one the
 * battle wires (lib/game/battle/core.ts): whatever the pig sits in. The flight
 * is not under test, so the gun reports the round away and nothing more.
 */
function fireFrom({ indoors, pillbox }: Scene, pig: Pig, skill: number): void {
  pig.holding = skill
  let fired = 0
  const attack = createAttack({
    shots: {
      live: () => [],
      busy: () => false,
      bursting: () => false,
      fire: () => {
        fired++
        return true
      }
    } as unknown as Bullets,
    grenades: { parked: () => false, thrown: () => 0, live: () => 0, throwOne: () => false } as unknown as Lobs,
    swings: { begin: () => false } as unknown as Strikes,
    heals: { begin: () => false } as unknown as Heals,
    pockets: { begin: () => false },
    hides: { begin: () => false },
    sacrifice: { begin: () => false },
    firstAid: { begin: () => false },
    shockwave: { begin: () => false },
    jetpack: { begin: () => false, bailable: () => false, bail: () => false, live: () => false },
    guided: { launch: () => false, detonate: () => false, live: () => false },
    mines: { lay: () => false },
    sights: { refuse: () => {}, angle: () => 0 } as unknown as Sights,
    // Sat in the pillbox: the barrel is there (the gate on 45..49).
    mount: () => ({ from: { x: 0, y: 0, z: 0 }, heading: 0, aim: 0, carrier: pillbox.id }),
    magazine: (who) => indoors.inside(who)?.magazine ?? null,
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: [],
    bark: () => {}
  })
  attack.press()
  attack.hold(true)
  expect(attack.begin(pig, skill)).toBe('used')
  for (let i = 0; i < 1200 && fired === 0; i++) attack.update(1 / 60, pig, skill)
  expect(fired).toBe(1)
}

test.describe('R1 a PILLBOX: three rounds of 45 and three of 46, spent from the building', () => {
  test('a pig entering a fresh PILLBOX sees 45 with 3 and 46 with 3', { tag: '@nodata' }, () => {
    const at = scene()
    seat(at, at.first)
    // exe: weapons/emplaced.md, 0x43F439 — the PILLBOX's constructor arm writes
    // {45, 3}, {46, 3} into `[bld+0x84]` (0x43F43E, 0x43F454; the amount is
    // the register still holding the kind, weapons/artillery.md § The gun owns
    // the shells), count 2 (0x43F46A); skills/menu.md § The builder, 0x468CA0
    // — in a building the menu is the building's list, in its order.
    expect(menuOf(at, at.first)).toEqual([
      { skill: HEAVY_M_GUN, amount: 3 },
      { skill: FLAME_THROWER, amount: 3 }
    ])
  })

  test('each press spends one from the building, not from the pig', { tag: '@nodata' }, () => {
    const at = scene()
    seat(at, at.first)
    fireFrom(at, at.first, HEAVY_M_GUN)
    // exe: 0x469857..0x4698B5 — a pig in a building (state 4) with no slot of
    // its own of the skill pays from the building's cell, which goes down by
    // one (0x469893); weapons/emplaced.md — "the fire step decrements the
    // BUILDING's slot".
    expect(menuOf(at, at.first)).toEqual([
      { skill: HEAVY_M_GUN, amount: 2 },
      { skill: FLAME_THROWER, amount: 3 }
    ])
    expect(at.first.carrying).toEqual([])
    fireFrom(at, at.first, FLAME_THROWER)
    expect(menuOf(at, at.first)).toEqual([
      { skill: HEAVY_M_GUN, amount: 2 },
      { skill: FLAME_THROWER, amount: 2 }
    ])
  })

  test('fired three times, the 45 is listed at 0 and SELECT refuses it', { tag: '@nodata' }, () => {
    const at = scene()
    seat(at, at.first)
    for (let i = 0; i < 3; i++) fireFrom(at, at.first, HEAVY_M_GUN)
    // exe: 0x469894 — the building's cell is decremented in place and kept, not
    // emptied; skills/menu.md, 0x468C74 / 0x493333 — a cell of amount 0 is
    // listed with state 1 and SELECT will not take it.
    expect(menuOf(at, at.first)).toEqual([
      { skill: HEAVY_M_GUN, amount: 0 },
      { skill: FLAME_THROWER, amount: 3 }
    ])
    const menu = createSkillMenu()
    menu.toggle(menuOf(at, at.first))
    expect(menu.chosen()).toBe(HEAVY_M_GUN)
    expect(menu.selectable()).toBe(false)
    // …and the 46 beside it is still there to choose.
    menu.move(1, 0)
    expect(menu.chosen()).toBe(FLAME_THROWER)
    expect(menu.selectable()).toBe(true)
  })

  test('a second pig entering later sees the same spent count', { tag: '@nodata' }, () => {
    const at = scene()
    seat(at, at.first)
    for (let i = 0; i < 3; i++) fireFrom(at, at.first, HEAVY_M_GUN)
    fireFrom(at, at.first, FLAME_THROWER)
    at.indoors.leave(at.first)
    seat(at, at.second)
    // exe: weapons/artillery.md § The gun owns the shells — the list is the
    // building's, filled once by its constructor and by nothing else
    // (skills/menu.md § A building's magazine), so the next pig to climb in
    // finds what the last one left.
    expect(menuOf(at, at.second)).toEqual([
      { skill: HEAVY_M_GUN, amount: 0 },
      { skill: FLAME_THROWER, amount: 2 }
    ])
  })

  test('each pillbox is built with its own full magazine', { tag: '@nodata' }, () => {
    // exe: 0x43F20D..0x43F46A — every constructor call clears and fills its
    // own object's cells; a fresh battle gives every gun a full magazine
    // (weapons/artillery.md § The gun owns the shells).
    const indoors = createIndoors([record(1, 'PILLBOX'), record(2, 'PILLBOX')], () => {}, () => 0)
    const [one, two] = indoors.all()
    one.magazine[0].amount = 0
    expect(two.magazine).toEqual([
      { skill: HEAVY_M_GUN, amount: 3 },
      { skill: FLAME_THROWER, amount: 3 }
    ])
    expect(buildingMagazine(PILLBOX)).toEqual(two.magazine)
    expect(mountMagazine('building', PILLBOX)).toEqual(two.magazine)
  })

  test('UNCHANGED: the other five buildings hold no magazine', { tag: '@nodata' }, () => {
    // exe: skills/menu.md § A building's magazine — the constructor fills it
    // for the PILLBOX and the BIG_GUN only; the BIG_GUN's six shells are
    // #79's to build, so it stays empty here as it was.
    for (const kind of [1, 2, 3, 5, 6]) expect(buildingMagazine(kind), `kind ${kind}`).toEqual([])
  })
})
