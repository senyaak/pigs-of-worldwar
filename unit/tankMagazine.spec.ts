// A TANK'S MAGAZINE — the two cells each tank is built with, and the rounds a
// shot from its seat takes out of them.
//
// The reading is `skills/crate-makers.md` § The vehicles' magazines and
// `skills/menu.md` § A vehicle's magazine (the cells), with `Pig::Attack`'s
// spend at 0x469610 (who pays), in the disasm repo.

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import type { Anim } from '../src/lib/game/anim'
import type { Bullets } from '../src/lib/game/bullets'
import type { Heals } from '../src/lib/game/healing'
import { choosableIn, createIndoors } from '../src/lib/game/indoors'
import type { Building } from '../src/lib/game/indoors'
import { UNLIMITED } from '../src/lib/game/inventory'
import type { Lobs } from '../src/lib/game/lobs'
import { spendMagazine } from '../src/lib/game/magazine'
import { mountMagazine } from '../src/lib/game/mounts'
import type { Sights } from '../src/lib/game/sights'
import { SKILL } from '../src/lib/game/skills'
import type { Strikes } from '../src/lib/game/strikes'
import { vehicleMagazine } from '../src/lib/game/vehicles'
import type { MapObject } from '../src/lib/formats/pog'
import { createSkillMenu } from '../src/renderer/src/ui/skillMenu'
import { pigOf } from './weapons/kit'

const AMLAUNCH = 0
const AM_TANK = 1
const BOAT = 2
const TANK = 3
const CARRY = 4

const record = (name: string): MapObject =>
  ({
    id: 1,
    name,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    box: { x: 640, y: 384, z: 384 },
    contents: null
  }) as unknown as MapObject

/** The one mount on a map that holds only it. */
const mountOn = (name: string): Building => createIndoors([record(name)], () => {}, () => 0).all()[0]

/**
 * Fire `skill` once from `seat`'s magazine through the real attack: the press,
 * the gauge (held until it tops out), the ten-frame fuse, and the throw. The
 * flight is not under test, so the lob is taken as soon as it is thrown.
 */
function fireFrom(seat: Building, skill: number, carrying: { skill: number; amount: number }[] = []): void {
  const pig = pigOf(0)
  pig.carrying.length = 0
  pig.carrying.push(...carrying)
  pig.holding = skill
  let thrown = 0
  const attack = createAttack({
    shots: { live: () => [], busy: () => false, bursting: () => false } as unknown as Bullets,
    grenades: {
      thrown: () => 0,
      live: () => 0,
      throwOne: () => {
        thrown++
        return true
      }
    } as unknown as Lobs,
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
    sights: { refuse: () => {}, angle: () => 0x200 } as unknown as Sights,
    // The pig is sat in the tank: the barrel is there (the gate on 45..49) and
    // the magazine is the tank's own.
    mount: () => ({ from: { x: 0, y: 0, z: 0 }, heading: 0, carrier: seat.id }),
    magazine: (who) => (who === pig ? seat.magazine : null),
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: [],
    bark: () => {}
  })
  attack.press()
  attack.hold(true)
  expect(attack.begin(pig, skill)).toBe('used')
  for (let i = 0; i < 1200 && thrown === 0; i++) attack.update(1 / 60, pig, skill)
  expect(thrown).toBe(1)
}

/** The menu a lone pig sat in this mount is shown. */
const menuIn = (seat: Building): { skill: number; amount: number }[] => choosableIn([], seat, 1)

test.describe('R1 a TANK: 47 once and 48 without limit, never 49', () => {
  test('its menu is 47 with one round, then 48 unlimited, and no 49', { tag: '@nodata' }, () => {
    // exe: skills/crate-makers.md § The vehicles' magazines, 0x499B09 — kind 3
    // fills {47, 1}, {48, −1}, count 2; skills/menu.md § The builder, 0x468C26
    // — in a vehicle the menu is the vehicle's list, in its order.
    expect(menuIn(mountOn('TANK'))).toEqual([
      { skill: SKILL.TANK_AIRBURST, amount: 1 },
      { skill: SKILL.TANK_BAZOOKA, amount: UNLIMITED }
    ])
    expect(vehicleMagazine(TANK).map((cell) => cell.skill)).not.toContain(SKILL.TANK_MORTAR)
  })

  test('fired, the 47 is spent: listed at nothing, and SELECT refuses it', { tag: '@nodata' }, () => {
    const tank = mountOn('TANK')
    fireFrom(tank, SKILL.TANK_AIRBURST)
    // exe: 0x469830 — the vehicle's cell goes down by one and is not emptied;
    // skills/menu.md, 0x468C74 / 0x493333 — a cell of amount 0 is listed with
    // state 1 and SELECT will not take it.
    expect(menuIn(tank)).toEqual([
      { skill: SKILL.TANK_AIRBURST, amount: 0 },
      { skill: SKILL.TANK_BAZOOKA, amount: UNLIMITED }
    ])
    const menu = createSkillMenu()
    menu.toggle(menuIn(tank))
    expect(menu.chosen()).toBe(SKILL.TANK_AIRBURST)
    expect(menu.selectable()).toBe(false)
  })

  test('…for the rest of the battle: the next pig in finds it spent', { tag: '@nodata' }, () => {
    const tank = mountOn('TANK')
    fireFrom(tank, SKILL.TANK_AIRBURST)
    // exe: skills/menu.md § A vehicle's magazine — the cells are the vehicle's
    // `[veh+0x84]`, filled once by its constructor (0x499AF9) and by nothing
    // else, so another pig climbing in reads the same cell.
    expect(choosableIn([{ skill: SKILL.GRENADE, amount: 3 }], tank, 1)[0]).toEqual({
      skill: SKILL.TANK_AIRBURST,
      amount: 0
    })
  })

  test('48 never runs down', { tag: '@nodata' }, () => {
    const tank = mountOn('TANK')
    fireFrom(tank, SKILL.TANK_BAZOOKA)
    fireFrom(tank, SKILL.TANK_BAZOOKA)
    // exe: 0x469826 — an amount of −1 is left alone.
    expect(menuIn(tank)[1]).toEqual({ skill: SKILL.TANK_BAZOOKA, amount: UNLIMITED })
    expect(menuIn(tank)[0]).toEqual({ skill: SKILL.TANK_AIRBURST, amount: 1 })
  })

  test("a pig's own round of it pays first, and the tank's is kept", { tag: '@nodata' }, () => {
    const tank = mountOn('TANK')
    fireFrom(tank, SKILL.TANK_AIRBURST, [{ skill: SKILL.TANK_AIRBURST, amount: 2 }])
    // exe: 0x46975E..0x4697E1 — the pig's slots are walked first and a match
    // skips the object's cells (`test bl, bl; jne` at 0x4697DF).
    expect(menuIn(tank)[0]).toEqual({ skill: SKILL.TANK_AIRBURST, amount: 1 })
  })
})

test.describe('R2 an AM_TANK: 48 without limit and 49 once, never 47', () => {
  test('its menu is 48 unlimited, then 49 with one round, and no 47', { tag: '@nodata' }, () => {
    // exe: skills/crate-makers.md § The vehicles' magazines, 0x499B90 — kind 1
    // fills {48, −1}, {49, 1}, count 2 (0x499BB8).
    expect(menuIn(mountOn('AM_TANK'))).toEqual([
      { skill: SKILL.TANK_BAZOOKA, amount: UNLIMITED },
      { skill: SKILL.TANK_MORTAR, amount: 1 }
    ])
    expect(vehicleMagazine(AM_TANK).map((cell) => cell.skill)).not.toContain(SKILL.TANK_AIRBURST)
  })

  test('fired, the 49 is spent and stays listed at nothing', { tag: '@nodata' }, () => {
    const amphibian = mountOn('AM_TANK')
    fireFrom(amphibian, SKILL.TANK_MORTAR)
    // exe: 0x469830 — down by one, the cell kept; 0x468C74 — listed, refused.
    expect(menuIn(amphibian)).toEqual([
      { skill: SKILL.TANK_BAZOOKA, amount: UNLIMITED },
      { skill: SKILL.TANK_MORTAR, amount: 0 }
    ])
  })

  test('UNCHANGED: the carriers hold EJECT alone, the boat nothing, a pillbox its two', { tag: '@nodata' }, () => {
    // exe: skills/menu.md § A vehicle's magazine, 0x499C15 / 0x499C1F / 0x499C27
    // — the carriers' one cell {62, 0}; BOAT, AIRSHIP1 and PP1 get none.
    expect(vehicleMagazine(AMLAUNCH)).toEqual([{ skill: SKILL.EJECT_PIG, amount: 0 }])
    expect(vehicleMagazine(CARRY)).toEqual([{ skill: SKILL.EJECT_PIG, amount: 0 }])
    expect(vehicleMagazine(BOAT)).toEqual([])
    expect(vehicleMagazine(5)).toEqual([])
    expect(vehicleMagazine(6)).toEqual([])
    // The buildings' amounts are not this issue's: a PILLBOX's 45 and 46 stay
    // as they were (weapons/emplaced.md, 0x43F439 — the skills).
    expect(mountMagazine('building', 4)).toEqual([
      { skill: 45, amount: UNLIMITED },
      { skill: 46, amount: UNLIMITED }
    ])
  })
})

test.describe("the object's spend", () => {
  test('62 EJECT costs nothing, an unlimited cell nothing, a counted one one', { tag: '@nodata' }, () => {
    const carrier = vehicleMagazine(CARRY)
    carrier[0].amount = 2
    // exe: skills/notes.md § SPENT, 0x46982B — 62 in a vehicle costs nothing.
    expect(spendMagazine(carrier, SKILL.EJECT_PIG)).toBe(true)
    expect(carrier[0].amount).toBe(2)
    const tank = vehicleMagazine(TANK)
    // exe: 0x469826 / 0x469830.
    expect(spendMagazine(tank, SKILL.TANK_BAZOOKA)).toBe(true)
    expect(spendMagazine(tank, SKILL.TANK_AIRBURST)).toBe(true)
    expect(tank).toEqual([
      { skill: SKILL.TANK_AIRBURST, amount: 0 },
      { skill: SKILL.TANK_BAZOOKA, amount: UNLIMITED }
    ])
    // A skill the tank does not hold is not its to pay.
    expect(spendMagazine(tank, SKILL.TANK_MORTAR)).toBe(false)
  })

  test('each tank is built with its own full magazine', { tag: '@nodata' }, () => {
    // exe: 0x499A3F..0x499B35 — every constructor call clears and fills its
    // own object's cells.
    const one = vehicleMagazine(TANK)
    spendMagazine(one, SKILL.TANK_AIRBURST)
    expect(vehicleMagazine(TANK)[0]).toEqual({ skill: SKILL.TANK_AIRBURST, amount: 1 })
  })
})
