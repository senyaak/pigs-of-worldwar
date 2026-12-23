// THE BIG_GUN — its magazine, and the first of its six shells, 39 LONG RANGE
// SHELL.
//
// The reading is `weapons/artillery.md` in the disasm repo, read whole: there
// is no called-in strike. Skills 39..44 are the six cells a BIG_GUN building
// carries at `[bld+0x84]` (the constructor's arm, 0x43F4B1), the menu lists
// them ahead of the pig's own while it sits inside (0x468CA0), a shot spends
// the GUN's cell (0x469857..), the aim is the barrel's `[bld+0xE2]` (0x46A960)
// with the power gauge, and the shell leaves from the barrel's tip, 819 units
// down BIGBAR's own x (0x47A082 → 0x440680 → 0x43EC90). All six are built
// (40's flight is unit/mineShell.spec.ts, 41's unit/gasShell.spec.ts, 42's
// unit/fireRainShell.spec.ts, 43's and 44's unit/heavyShells.spec.ts).

import { test, expect } from '@playwright/test'

import { AIM_UNITS, clampAim, readyAim } from '../src/lib/game/aim'
import type { Anim } from '../src/lib/game/anim'
import { FIXED, FRAME_SECONDS } from '../src/lib/game/ballistics'
import { barrelBearing, barrelOf, barrelTilt, barrelTip, carrierHeading, isEmplaced } from '../src/lib/game/barrel'
import { NO_BODY } from '../src/lib/game/body'
import type { Bullets } from '../src/lib/game/bullets'
import { createAttack } from '../src/lib/game/attack'
import { barrelRange, buildingMagazine } from '../src/lib/game/buildings'
import { createEffectField } from '../src/lib/game/effectField'
import { SHELL_EFFECT } from '../src/lib/game/effects'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { lobOf } from '../src/lib/game/grenade'
import type { Heals } from '../src/lib/game/healing'
import { choosableIn, createIndoors } from '../src/lib/game/indoors'
import type { Building, Indoors } from '../src/lib/game/indoors'
import type { Slot } from '../src/lib/game/inventory'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { createLocomotion } from '../src/lib/game/locomotion'
import { mountCentre } from '../src/lib/game/mountCentre'
import { ObstacleField, boxOf } from '../src/lib/game/obstacles'
import { provingGroundObjects } from '../src/lib/game/provingGround'
import type { Sights } from '../src/lib/game/sights'
import { SKILL, skillFromCrate } from '../src/lib/game/skills'
import { endsTurn } from '../src/lib/game/spend'
import type { Strikes } from '../src/lib/game/strikes'
import { weaponOf } from '../src/lib/game/weapons'
import type { MapObject } from '../src/lib/formats/pog'
import { BARREL_SOUND, BATTLE_SOUNDS } from '../src/renderer/src/audio/battle'
import { Place } from '../src/renderer/src/audio/ears'
import { createSkillMenu } from '../src/renderer/src/ui/skillMenu'
import { terrain } from './fixture'
import { press } from './weapons/kit'

const SHELL = SKILL.LONG_RANGE_SHELL
const MINES = SKILL.MINE_SHELL
const GAS = SKILL.GAS_SHELL
const FIRE_RAIN = SKILL.FIRE_RAIN_SHELL
const THOUSAND = SKILL.THOUSAND_LBS_SHELL
const SHOCK = SKILL.SHOCK_SHELL
const BIG_GUN = 1

const record = (id: number, name: string): MapObject =>
  ({
    id,
    name,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    box: { x: 1024, y: 352, z: 352 },
    contents: null
  }) as unknown as MapObject

interface Scene {
  indoors: Indoors
  gun: Building
  first: Pig
  second: Pig
}

/** A map holding one BIG_GUN and nothing else, and two pigs of one side, the
 * first carrying an AIR STRIKE, neither of them in the gun yet. */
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
  first.carrying.push({ skill: SKILL.AIR_STRIKE, amount: 1 })
  second.carrying.length = 0
  const indoors = createIndoors([record(1, 'BIG_GUN')], () => {}, () => 0)
  return { indoors, gun: indoors.all()[0], first, second }
}

/** Put `pig` in the gun the way the map loader seats one. */
function seat({ indoors, gun }: Scene, pig: Pig): void {
  const query = terrain(() => 0)
  indoors.seat(pig, gun, createLocomotion(query, pig.position.x, pig.position.z, pig.heading))
}

/** The menu `pig` is shown where it sits. */
function menuOf({ indoors }: Scene, pig: Pig): Slot[] {
  const inside = indoors.inside(pig)
  expect(inside).not.toBeNull()
  return choosableIn(pig.carrying, inside, inside === null ? 0 : indoors.aboard(inside.id).length)
}

/** Every cell the menu shows, in its order, read by walking the cursor along
 * it: the list `choosableIn` gives plus the menu's own SKIP TURN. */
function cellsShown(offered: Slot[]): number[] {
  const menu = createSkillMenu()
  menu.toggle(offered)
  const cells: number[] = []
  for (let i = 0; i < 16; i++) {
    const skill = menu.chosen()
    if (skill === null) break
    cells.push(skill)
    if (skill === SKILL.SKIP_TURN) break
    menu.move(1, 0)
  }
  return cells
}

/**
 * Fire one shell from the seat `pig` is in, through the real attack: the press,
 * the gauge held until it tops out, the ten-frame fuse, and the throw. The
 * magazine is the one the battle wires (lib/game/battle/core.ts): whatever the
 * pig sits in. The flight is not under test here, so the throw is counted.
 */
function fireFrom({ indoors, gun }: Scene, pig: Pig): void {
  pig.holding = SHELL
  let thrown = 0
  const attack = createAttack({
    shots: { live: () => [], busy: () => false, bursting: () => false } as unknown as Bullets,
    grenades: {
      parked: () => false,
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
    // Sat in the gun: the barrel is there (the gate on 39, 0x47B456).
    mount: () => ({ from: { x: 0, y: 0, z: 0 }, heading: 0, aim: 0x200, carrier: gun.id }),
    magazine: (who) => {
      const inside = indoors.inside(who)
      return inside === null ? null : inside.magazine
    },
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: [],
    bark: () => {}
  })
  attack.press()
  attack.hold(true)
  expect(attack.begin(pig, SHELL)).toBe('charging')
  for (let i = 0; i < 1200 && thrown === 0; i++) attack.update(1 / 60, pig, SHELL)
  expect(thrown).toBe(1)
}

test.describe("the BIG_GUN's magazine", () => {
  test('a pig in a fresh gun sees 39 with three, 40..44 with one, then its own 58, then SKIP TURN', { tag: '@nodata' }, () => {
    const at = scene()
    seat(at, at.first)
    // exe: weapons/artillery.md § The gun owns the shells, 0x43F4B1 — the
    // BIG_GUN's arm of the constructor writes {39, 3} into the first cell of
    // its magazine, then {40, 1}, {41, 1}, {42, 1}, {43, 1} and {44, 1};
    // § The menu shows the gun's list, then the pig's — 0x468CA0 lists the
    // building's cells first, 0x468DEF keeps only 57..59 of the pig's own, and
    // 0x468F13 writes SKIP TURN last.
    expect(menuOf(at, at.first)).toEqual([
      { skill: SHELL, amount: 3 },
      { skill: MINES, amount: 1 },
      { skill: GAS, amount: 1 },
      { skill: FIRE_RAIN, amount: 1 },
      { skill: THOUSAND, amount: 1 },
      { skill: SHOCK, amount: 1 },
      { skill: SKILL.AIR_STRIKE, amount: 1 }
    ])
    expect(cellsShown(menuOf(at, at.first))).toEqual([SHELL, MINES, GAS, FIRE_RAIN, THOUSAND, SHOCK, SKILL.AIR_STRIKE, SKILL.SKIP_TURN])
    expect(buildingMagazine(BIG_GUN)).toEqual([
      { skill: SHELL, amount: 3 },
      { skill: MINES, amount: 1 },
      { skill: GAS, amount: 1 },
      { skill: FIRE_RAIN, amount: 1 },
      { skill: THOUSAND, amount: 1 },
      { skill: SHOCK, amount: 1 }
    ])
  })

  test('39 fires three times, from the gun and not the pig, and then is spent', { tag: '@nodata' }, () => {
    const at = scene()
    seat(at, at.first)
    for (const left of [2, 1, 0]) {
      fireFrom(at, at.first)
      // exe: weapons/artillery.md § The menu — the fire step (0x469857) walks
      // the building's list for the skill in hand and decrements the GUN's
      // cell; the pig's own inventory is untouched by a shell.
      expect(menuOf(at, at.first)[0]).toEqual({ skill: SHELL, amount: left })
      expect(at.first.carrying).toEqual([{ skill: SKILL.AIR_STRIKE, amount: 1 }])
    }
    // exe: skills/menu.md, 0x468C74 / 0x493333 — a cell of amount 0 stays on
    // the menu and SELECT will not take it.
    const menu = createSkillMenu()
    menu.toggle(menuOf(at, at.first))
    expect(menu.chosen()).toBe(SHELL)
    expect(menu.selectable()).toBe(false)
  })

  test('the magazine is the GUN\'s: a second pig in the same gun finds what is left', { tag: '@nodata' }, () => {
    const at = scene()
    seat(at, at.first)
    fireFrom(at, at.first)
    at.indoors.leave(at.first)
    seat(at, at.second)
    // exe: weapons/artillery.md § The gun owns the shells — the list is the
    // building's, made when the map loads, so shells spent are spent for
    // everyone: the next pig to climb in finds what the last one left.
    expect(menuOf(at, at.second)).toEqual([
      { skill: SHELL, amount: 2 },
      { skill: MINES, amount: 1 },
      { skill: GAS, amount: 1 },
      { skill: FIRE_RAIN, amount: 1 },
      { skill: THOUSAND, amount: 1 },
      { skill: SHOCK, amount: 1 }
    ])
  })

  test('each gun is built with its own full magazine', { tag: '@nodata' }, () => {
    // exe: 0x43F20D..0x43F4B1 — every constructor call fills its own object's
    // cells; a fresh battle gives every gun a full magazine.
    const indoors = createIndoors([record(1, 'BIG_GUN'), record(2, 'BIG_GUN')], () => {}, () => 0)
    const [one, two] = indoors.all()
    one.magazine[0].amount = 0
    expect(two.magazine).toEqual([
      { skill: SHELL, amount: 3 },
      { skill: MINES, amount: 1 },
      { skill: GAS, amount: 1 },
      { skill: FIRE_RAIN, amount: 1 },
      { skill: THOUSAND, amount: 1 },
      { skill: SHOCK, amount: 1 }
    ])
  })
})

test.describe('THE GATE — 39 is the gun\'s, and off it the press does nothing', () => {
  test('on its feet a pig pressing FIRE with 39 gets nothing; in the seat it charges', { tag: '@nodata' }, () => {
    // exe: weapons/artillery.md § The fire arm, 0x47B456 — `[pig+0x170]` null
    // jumps to the tail 0x47CD88, nothing happens. Crate byte 35 is in the
    // table (0x4D9DC8) though no shipped map places it.
    expect(isEmplaced(SHELL)).toBe(true)
    expect(skillFromCrate(35)).toBe(SHELL)
    expect(press(0, SHELL)).toBe('inert')
    // exe: record 39 at 0x4D7F30, +0x14 = 1 — the gauge; the press starts it.
    expect(press(0, SHELL, true)).toBe('gauge')
  })

  test('the record: nothing in the trotters, no firing clip, a gauge, an aim, and it ends the turn', { tag: '@nodata' }, () => {
    // exe: record 39 at 0x4D7F30 — +0x0C model 0, +0x14 gauge 1, +0x15 aims 1,
    // +0x1C 1 (ends the turn), +0x20 attack clip −1 (weapons/artillery.md §
    // The fire arm: "hand model 0, power gauge 1, aims 1").
    const weapon = weaponOf(SHELL)
    expect(weapon.model).toBe(0)
    expect(weapon.attackClip).toBe(-1)
    expect(weapon.power).toBe(true)
    expect(weapon.aims).toBe(true)
    expect(endsTurn(SHELL)).toBe(true)
  })
})

test.describe("the aim is the BARREL's", () => {
  test('level to 45° up and never below, and the gun comes up at 45°', { tag: '@nodata' }, () => {
    const range = barrelRange(BIG_GUN)
    // exe: weapons/emplaced.md, `Building::ChangeAim` 0x440221 — kind−1 of 0,
    // the BIG_GUN, clamps `[bld+0xE2]` to [0, 0x200].
    expect(range).toEqual([0, 0x200])
    expect(clampAim(SHELL, 900, range)).toBe(0x200)
    expect(clampAim(SHELL, -300, range)).toBe(0)
    // exe: objects/barrels.md § What moves the angle, 0x469281 — state 4 with
    // anything but 45/46 takes the barrel to 0x200.
    expect(readyAim(SHELL)).toBe(0x200)
    // exe: weapons/emplaced.md, 0x4401F8 — record +0x15 is 1, so the barrel
    // follows the aim rather than levelling.
    expect(barrelTilt(SHELL, 300)).toBe(300)
  })
})

test.describe("the muzzle is the barrel's tip", () => {
  /** The proving ground's copy of the shipped BIG_GUN record. */
  const gunRecord = (): MapObject => {
    const found = provingGroundObjects().find((one) => one.name === 'BIG_GUN')
    if (!found) throw new Error('the proving ground places no BIG_GUN')
    return found
  }

  test('819 units down BIGBAR from where it hangs, at the barrel\'s elevation', { tag: '@nodata' }, () => {
    const row = barrelOf('building', BIG_GUN)
    if (!row) throw new Error('no barrel on a BIG_GUN')
    // exe: weapons/artillery.md § The muzzle, 0x43ECB9 — row 0 of 0x4C2D60,
    // BIGBAR, tip L = 819.
    expect(row.model).toBe('BIGBAR')
    expect(row.tip).toBe(819)
    const field = boxOf(gunRecord())
    const centre = mountCentre({ box: field, mount: 'building', kind: BIG_GUN })
    for (const tilt of [0, 0x100, 0x200]) {
      const tip = barrelTip(centre, field.turn, row, tilt, { pitch: 0, roll: 0 })
      const level = barrelTip(centre, field.turn, { ...row, tip: 0 }, tilt, { pitch: 0, roll: 0 })
      // exe: 0x43ED2C — out = barrel position + M·(L, 0, 0): L from the hinge,
      // along the barrel's own x, which the tilt `[bld+0xE2]` lifts.
      const along = { x: tip.x - level.x, y: tip.y - level.y, z: tip.z - level.z }
      expect(Math.hypot(along.x, along.y, along.z), `tilt ${tilt}`).toBeCloseTo(819, 6)
      const rise = Math.atan2(-along.y, Math.hypot(along.x, along.z))
      expect((rise / (2 * Math.PI)) * AIM_UNITS, `tilt ${tilt}`).toBeCloseTo(tilt, 6)
    }
  })

  test('the shell is born at the tip and leaves the way the barrel points, at the charge', { tag: '@nodata' }, () => {
    const gun = gunRecord()
    const field = boxOf(gun)
    const row = barrelOf('building', BIG_GUN)
    if (!row) throw new Error('no barrel on a BIG_GUN')
    const tilt = 0x180
    const from = barrelTip(mountCentre({ box: field, mount: 'building', kind: BIG_GUN }), field.turn, row, tilt, {
      pitch: 0,
      roll: 0
    })
    const pig = {
      id: 99,
      position: { x: field.x, y: (field.top + field.bottom) / 2, z: field.z },
      body: NO_BODY,
      // Facing anywhere but the gun's way: the shell does not ask.
      heading: carrierHeading(field) + Math.PI / 2,
      holding: SHELL,
      health: 100
    } as unknown as Pig
    const lobs = createLobs(
      {
        pigs: () => [],
        targets: [],
        present: () => true,
        training: false,
        query: terrain(() => 0),
        obstacles: new ObstacleField([gun]),
        mines: { tread: () => false } as never,
        pose: { boneToWorld: () => null },
        random: () => 0
      },
      () => {}
    )
    const mounted = { from, ...barrelBearing('building', field, tilt, { pitch: 0, roll: 0 }), carrier: gun.id }
    // A sights angle that is not the barrel's: the shell takes the barrel's.
    expect(lobs.throwOne(pig, 0, GAUGE_FULL, mounted)).toBe(true)
    const shell = lobs.all()[0]
    // exe: weapons/artillery.md § The muzzle, 0x47A173 — the shot is born at
    // `Building::GetMuzzle`'s point, the barrel's tip.
    expect({ x: shell.x, y: shell.y, z: shell.z }).toEqual(from)
    // exe: 0x47A16F — the heading is the building's own yaw, negated; 0x46A960
    // — the elevation is the barrel's `[bld+0xE2]`.
    const heading = Math.atan2(shell.vx, shell.vz)
    const off = Math.atan2(Math.sin(heading - carrierHeading(field)), Math.cos(heading - carrierHeading(field)))
    expect(off).toBeCloseTo(0, 9)
    const rise = Math.atan2(-shell.vy, Math.hypot(shell.vx, shell.vz))
    expect((rise / (2 * Math.PI)) * AIM_UNITS).toBeCloseTo(tilt, 6)
    // …and a full gauge throws it one short of the row's 500, while a quarter
    // throws it at a quarter: the constructor's `row.speed * charge >> 12`
    // (weapons/fire/gauge.md § 3, 0x432159) — 500 * 0xFFF >> 12 = 499 and
    // 500 * 0x400 >> 12 = 125 a frame.
    expect(Math.hypot(shell.vx, shell.vy, shell.vz) * FRAME_SECONDS).toBeCloseTo(499, 9)
    expect(lobs.throwOne(pig, 0, 0x400, mounted)).toBe(true)
    const quarter = lobs.all()[1]
    expect(Math.hypot(quarter.vx, quarter.vy, quarter.vz) * FRAME_SECONDS).toBeCloseTo(125, 9)
  })
})

test.describe('the shell itself', () => {
  test('row 6 of 0x4C2030: sixty points, contact after five frames', { tag: '@nodata' }, () => {
    const shell = lobOf(SHELL)
    if (!shell) throw new Error('39 has no row')
    // exe: weapons/artillery.md § The six shells — record +0x10 = 394, kind 6;
    // row 0x4C2120: +0x00 speed 500, +0x04 2048, +0x08 3900, +0x0C 7680,
    // +0x14 arming 5, +0x18 fuse 0, +0x1C low byte 0 (contact), +0x1D 0 (no
    // hand-detonate), +0x20/+0x22 409/409.
    expect(shell.id).toBe(394)
    expect(shell.kind).toBe(6)
    expect(shell.speed).toBe(500)
    expect(shell.blast).toBe(2048)
    expect(shell.force).toBe(3900)
    expect(shell.damage).toBe(7680)
    expect(shell.arming).toBe(5)
    expect(shell.fuse).toBe(0)
    expect(shell.contact).toBe(true)
    expect(shell.handDetonate).toBe(false)
    expect(shell.friction).toBeCloseTo(409 / FIXED, 9)
    expect(shell.restitution).toBeCloseTo(409 / FIXED, 9)
  })

  test('it goes off as effect 0x4E, parameter row 1 — the bazooka\'s smoke', { tag: '@nodata' }, () => {
    // exe: weapons/artillery.md § The six shells — destructor 0x434865 pushes
    // 0x4E; `byte [0x489680 + 0x4D]` = 0x34 → arm 0x488FAA, `push 1`
    // (effects/parameters.md, row 1).
    const shell = lobOf(SHELL)
    if (!shell) throw new Error('39 has no row')
    expect(shell.effect).toBe(0x4e)
    expect(SHELL_EFFECT.id).toBe(0x4e)
    expect(SHELL_EFFECT.kind).toBe(1)
    // …so the field draws for 0x4E what it draws for the bazooka's 0x53, the
    // other id on row 1, and not the grenade's row-0 0x54.
    const drawn = (effect: number): unknown => {
      const field = createEffectField(() => 0)
      field.blast({ x: 0, y: 0, z: 0 }, effect)
      field.update(0.2)
      return field.all().map(({ row, ...rest }) => ({ ...rest, kind: row === null ? null : row.kind }))
    }
    expect(drawn(0x4e)).toEqual(drawn(0x53))
    expect(drawn(0x4e)).not.toEqual(drawn(0x54))
  })

  test("it is heard: L_ARTIL as it leaves, E_1000P as it goes off", { tag: '@nodata' }, () => {
    // exe: weapons/artillery.md § The fire arm — Sound::Play(0x23, 100, 100)
    // at 0x47B499, 35 L_ARTIL; the destructor's tail plays 13, E_1000P, at
    // 100/100 (0x434D69).
    const fired = BARREL_SOUND[SHELL]
    expect(fired).toBe('artillery')
    expect(BATTLE_SOUNDS.artillery).toEqual({ sound: 'L_ARTIL', volume: 100, pitch: 100, place: Place.World })
    expect(BATTLE_SOUNDS.shellBlast).toEqual({ sound: 'E_1000P', volume: 100, pitch: 100, place: Place.World })
  })
})
