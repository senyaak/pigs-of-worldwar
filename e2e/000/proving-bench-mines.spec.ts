// PHASE 000 (continued) — THE MINE BENCH: the three charges a pig PUTS DOWN, laid on
// the proving ground through the real attack (e2e/bench.ts) beside a dummy, and what
// each does against the numbers read from the exe.
//
// Three things every case asserts, and where each is read:
//
// - **The fuse**, from the bus: when it clicks, when it goes off. Every count takes
//   `rand & 7` on top of its row's +0x18 (weapons/fire/projectile-class.md; the state
//   machine at 0x436A62, weapons/cluster.md).
// - **Damage at the core and at the rim**: row +0x0C over 128, whole inside 512 units
//   (weapons/fire/damage.md, 0x48CC33), and a dummy a unit inside the sweep's edge and
//   one past it.
// - **The throw of the dummy**: row +0x08 over a pig's mass of 30, falling off from
//   the burst itself with no core (weapons/fire/phantom-sweep.md, 0x40A500;
//   `throwAt`), as a speed in exe units a frame: up a flat twice that whatever the
//   bearing, across that along the bearing from the burst
//   (weapons/fire/blast-push-projectile.md, 0x40A82A; `expectThrow`). The mine
//   destructors read the row by
//   the projectile's kind (0x433CF4, 0x433D3F: +0x04, +0x08, +0x0C), so it is the row
//   of what went off.
//
// **A laid charge does not move, and this bench does not assert it**: the shot arms
// make all three with a charge of 0 and a pitch of 0, so each is born with no speed
// and is stilled where it first touches (weapons/laid-charge-rest.md, 0x47B336 for 35
// and 36, 0x47B3EC for 37) — unit/gaugeFloor.spec.ts holds that, and where it is born
// and what it lands on unit/laidCharge.spec.ts and unit/laidMineFall.spec.ts.
//
// A mine goes off two ways, and both are here. **Refused**: a pig within 512 of it when
// the turn's clock runs out, and the layer counts against his own, so it blows where it
// lies on its own row, 38 or 39 (weapons/mines.md, 0x4374E4). **Trodden**: nobody near
// at the turn's end, so it becomes the tile's bit, and a pig standing on the tile later
// sets off row 40 or 41 at the tile's centre (0x46C00C, 0x46C0E3).
//
// A dummy stands with far more points than a grunt has, as on the lob bench: what is on
// trial is what a blast takes off, not who survives it.
//
// Run with `npm run e2e:locked -- e2e/000/proving-bench-mines.spec.ts`: it needs the
// installed game and no window.

import { expect, test } from '@playwright/test'

import { OFF_THE_LINE_Z, benchInstalled, inHand, openBench, pressFire, standAt, standOff, stepUntil } from '../bench'
import type { Bench } from '../bench'
import { GAME_DIR } from '../launch'
import { originY } from '../../src/lib/game/body'
import { FRAME_SECONDS, fromExeSpeed } from '../../src/lib/game/ballistics'
import { STEP_SECONDS } from '../../src/lib/game/engine'
import type { BattleEvent } from '../../src/lib/game/events'
import type { Pig } from '../../src/lib/game/game'
import type { Point } from '../../src/lib/game/pose'

const MINE = 35
const AP_MINE = 36
const TNT = 37
const SUPER_TNT = 38

/** The points a dummy stands with, far past anything laid here. */
const STOUT = 1000
/** The sweep's edge along an axis, the row's +0x04 and a pig's 80
 * (movement/box-sphere.md, 0x404200): 1024 for all four mine rows
 * (weapons/mines.md, 0x4C2624, 0x4C264C, 0x4C2674, 0x4C269C), 2048 for TNT (0x4C287C). */
const MINE_RIM = 1024 + 80
const TNT_RIM = 2048 + 80
/** Far enough behind the head of the strip that the layer stands clear of his own
 * charge: past the 512 a mine's plant asks about, and past TNT's rim. */
const CLEAR_OF_A_MINE = 1000
const CLEAR_OF_TNT = 3000

/** A blast's throw of a body whose centre is `d` from the burst, in exe units a frame:
 * the force falls off from the burst itself, with no core, over a pig's mass of 30.
 * exe: weapons/fire/phantom-sweep.md, 0x40A500; weapons/fire/blast-push-projectile.md,
 * 0x40A726..0x40A7D5: M = F − 3·F·d / 4R, R the row's +0x04. */
const throwAt = (force: number, radius: number, d: number): number =>
  (force / 30) * (1 - (3 * d) / (4 * radius))

/** One throw of a dummy as the bus says it: its climb and its run, in exe units a
 * frame. */
interface Throw {
  up: number
  across: number
}

/** Where the burst that threw a dummy stood against the body's centre: the distance,
 * and the flat part of it. */
interface FromBurst {
  d: number
  flat: number
}

/** The throw is the exe's for a blast of `force` and `radius` from where it burst: up a
 * flat twice `throwAt` whatever the bearing, across `throwAt` along the bearing.
 * exe: weapons/fire/blast-push-projectile.md, 0x40A500, 0x40A82A..0x40A83A. */
function expectThrow(thrown: Throw | undefined, from: FromBurst | undefined, force: number, radius: number): void {
  if (thrown === undefined || from === undefined) throw new Error('no throw to measure')
  const strength = throwAt(force, radius, from.d)
  expect(thrown.up).toBeCloseTo(2 * strength, 3)
  expect(thrown.across).toBeCloseTo(from.d === 0 ? 0 : (strength * from.flat) / from.d, 3)
}

/** A skill, as a pig holds it. */
type Skill = NonNullable<Pig['holding']>
type Kind = BattleEvent['kind']

/** What a dummy went through. */
interface Struck {
  /** For each throw, how far the burst was from the body's centre as it was thrown. */
  from: FromBurst[]
  /** Each blow's points off it, in order. */
  damage: number[]
  /** Each throw: its climb and its run, in exe units a frame. */
  throws: Throw[]
  health: number
}

/** The three it is stood beside a charge with, and the one put out of the way. */
interface Line {
  target: Pig
  inside: Pig
  outside: Pig
}

const heardOf = ({ heard }: Bench, kind: Kind): number => heard.filter((event) => event.kind === kind).length

/** Steps on until the bus says `kind` once more than it has: how many steps that took,
 * as exe frames, the step it came on counted. */
function framesTo(bench: Bench, kind: Kind, what: string): number {
  const before = heardOf(bench, kind)
  let steps = 0
  stepUntil(bench, () => heardOf(bench, kind) > before, what, () => (steps += 1))
  return (steps * STEP_SECONDS) / FRAME_SECONDS
}

/** …and from a step something was born on, where it came on that step. */
function framesFrom(bench: Bench, kind: Kind, what: string): number {
  return framesTo(bench, kind, what) + STEP_SECONDS / FRAME_SECONDS
}

/** For each throw of this dummy, how far the burst before it was from the body's
 * centre as it was thrown. */
function throwsFrom(heard: Bench['heard'], dummy: Pig): FromBurst[] {
  const from: FromBurst[] = []
  let last: Point | null = null
  for (const event of heard) {
    if (event.kind === 'blasted') last = event.at
    if (event.kind !== 'flung' || event.pig !== dummy.id || last === null) continue
    const centre = originY(event.at.y, dummy.body)
    from.push({
      d: Math.hypot(event.at.x - last.x, centre - last.y, event.at.z - last.z),
      flat: Math.hypot(event.at.x - last.x, event.at.z - last.z)
    })
  }
  return from
}

/** What the bus says this dummy went through. */
function reportOn({ heard }: Bench, dummy: Pig): Struck {
  return {
    from: throwsFrom(heard, dummy),
    damage: heard.flatMap((event) =>
      event.kind === 'damaged' && event.pig === dummy.id && event.blow === true ? [event.amount] : []
    ),
    throws: heard.flatMap((event) =>
      event.kind === 'flung' && event.pig === dummy.id ? [{ up: -event.vy / fromExeSpeed(1), across: Math.hypot(event.vx, event.vz) / fromExeSpeed(1) }] : []
    ),
    health: dummy.health
  }
}

/** One dummy on `core`, one a unit inside `rim` and one past it, the last out of the
 * way, every one of them stout. */
function lineUp(bench: Bench, core: Point, rim: number): Line {
  const [target, inside, outside, ...rest] = bench.dummies
  for (const dummy of rest) standAt(bench, dummy, dummy.position.x, OFF_THE_LINE_Z)
  standAt(bench, target, core.x, core.z)
  standOff(bench, inside, [core], core, 1, rim - 1)
  standOff(bench, outside, [core], core, -1, rim + 2)
  for (const dummy of [target, inside, outside]) dummy.health = STOUT
  return { target, inside, outside }
}

/** A mine in hand and the fire key pressed, on until the laying clip has let it go and
 * it lies armed: the battle, the mine, and how long from its birth it took to click,
 * the fall in it (exe: weapons/mines.md, 0x436961: state 0 counts from the birth). */
async function layMine(skill: Skill): Promise<{ bench: Bench; mine: Point; armed: number }> {
  const bench = await openBench()
  const { engine } = bench
  inHand(bench, skill)
  pressFire(bench)
  stepUntil(bench, () => engine.grenades.live() > 0, `skill ${skill} leaves the hand`)
  const armed = framesFrom(bench, 'mineArmed', `skill ${skill} clicks`)
  expect(engine.mines.laid(), `skill ${skill} has come to rest`).toHaveLength(1)
  const [laid] = engine.mines.laid()
  const mine = { x: laid.x, y: laid.y, z: laid.z }
  return { bench, mine, armed }
}

/** Laid with the layer standing over it, the dummies lined up on it: the turn's end
 * refuses it, and it blows where it lies. */
async function refused(skill: Skill): Promise<{ armed: number; fuse: number; line: Record<keyof Line, Struck> }> {
  const { bench, mine, armed } = await layMine(skill)
  const { engine, pig } = bench
  const line = lineUp(bench, mine, MINE_RIM)
  // The layer stays where he laid it, a hand's reach behind, which is what refuses it.
  pig.health = STOUT
  stepUntil(bench, () => heardOf(bench, 'mineTripped') > 0, `the turn ends on skill ${skill}`)
  expect(engine.mines.laid(), 'the turn end took the mine').toHaveLength(0)
  expect(engine.mines.buried(mine.x, mine.z), 'a refused mine is not in the ground').toBe(false)
  const fuse = framesFrom(bench, 'blasted', `the refused skill ${skill} goes off`)
  return {
    armed,
    fuse,
    line: { target: reportOn(bench, line.target), inside: reportOn(bench, line.inside), outside: reportOn(bench, line.outside) }
  }
}

/** Laid with nobody near at the turn's end, so it becomes the ground; then a dummy
 * stands on its tile. */
async function trodden(skill: Skill): Promise<{ fuse: number; line: Record<keyof Line, Struck> }> {
  const { bench, mine } = await layMine(skill)
  const { engine, pig } = bench
  for (const dummy of bench.dummies) standAt(bench, dummy, dummy.position.x, OFF_THE_LINE_Z)
  standAt(bench, pig, pig.position.x - CLEAR_OF_A_MINE, pig.position.z)
  stepUntil(bench, () => engine.mines.laid().length === 0, `the turn ends on skill ${skill}`)
  expect(heardOf(bench, 'mineTripped'), 'nobody was near: it planted').toBe(0)
  expect(engine.mines.buried(mine.x, mine.z), 'it is the ground now').toBe(true)

  // exe: weapons/mines.md, 0x46C048: the blast is at the tile's centre, and
  // weapons/tripped-mine.md, 0x437FC0: 32 over the ground there.
  const tile = engine.query.tileCentre(mine.x, mine.z)
  if (tile === null) throw new Error(`skill ${skill} was laid off the map`)
  const centre = { x: tile.x, y: engine.query.height(tile.x, tile.z), z: tile.z }
  const line = lineUp(bench, centre, MINE_RIM)
  stepUntil(bench, () => heardOf(bench, 'mineTripped') > 0, `a dummy treads on skill ${skill}`)
  const fuse = framesFrom(bench, 'blasted', `the trodden skill ${skill} goes off`)
  const blasts = bench.heard.flatMap((event) => (event.kind === 'blasted' ? [event.at] : []))
  expect(blasts).toHaveLength(1)
  expect(blasts[0].x).toBeCloseTo(centre.x, 6)
  expect(blasts[0].z).toBeCloseTo(centre.z, 6)
  return {
    fuse,
    line: { target: reportOn(bench, line.target), inside: reportOn(bench, line.inside), outside: reportOn(bench, line.outside) }
  }
}

test.beforeEach(() => {
  test.skip(!benchInstalled(), `no game install at ${GAME_DIR}`)
})

test('35 MINE refused: clicks in 25 frames, blows 27 frames after the turn, 20 points over a 1024 field', async () => {
  const { armed, fuse, line } = await refused(MINE)
  // exe: weapons/mines.md, 0x4C2634: row 38's arming 25, then arm 1's click (0x43699d).
  expect(armed).toBeCloseTo(25, 0)
  // exe: weapons/mines.md, 0x43759d: refused, it runs row 38's fuse, 0x4C2638 = 25,
  // and `rand & 7` on top.
  // …and two updates past it (weapons/tripped-mine.md, 0x436A6E, 0x43614C).
  expect(fuse).toBeGreaterThanOrEqual(27 - 1e-9)
  expect(fuse).toBeLessThan(27 + 8)

  // exe: weapons/mines.md, 0x4C262C: row 38's 2560 is 20 points, whole inside 512 units
  // (weapons/fire/damage.md, 0x48CC33).
  expect(line.target.damage).toEqual([20])
  expect(STOUT - line.target.health).toBe(20)
  // exe: weapons/mines.md, 0x4C2628: force 3900; weapons/fire/phantom-sweep.md,
  // 0x40A500: 1 - 3d/4R with R 1024 (`throwAt`), so 117.3 from the 133.5 to the body's
  // centre, short of the whole 3900 / 30.
  expect(line.target.throws).toHaveLength(1)
  expectThrow(line.target.throws[0], line.target.from[0], 3900, 1024)
  expect(line.target.throws[0].up / 2).toBeLessThan(3900 / 30 - 5)

  // exe: weapons/fire/blast-range-and-rim.md, 0x466F19, 0x4056E2, 0x48CC4F: a pig's
  // term is 195.96, so the divisor is 707; 0x477C4A: the points are cut, 7.36 to 7.
  expect(line.inside.damage).toEqual([7])
  // exe: weapons/fire/phantom-sweep.md, 0x40A500: the same falloff from the burst,
  // about 24.5 at this distance.
  expect(line.inside.throws).toHaveLength(1)
  expectThrow(line.inside.throws[0], line.inside.from[0], 3900, 1024)
  // exe: movement/box-sphere.md, 0x404200: the sweep's square, the row's radius and the
  // pig's 80 past it.
  expect(line.outside.damage).toEqual([])
  expect(line.outside.throws).toEqual([])
})

test('35 MINE trodden: it plants at the turn end, and a foot on its tile sets off 20 points in 13 frames', async () => {
  const { fuse, line } = await trodden(MINE)
  // exe: weapons/mines.md, 0x4C2684: row 40's arming 0 sends it straight to the fuse,
  // 0x4C2688 = 12, and `rand & 7` on top.
  // …and two updates past it, the first one of all in the frame of the trip:
  // 13 to 21 frames after it (weapons/tripped-mine.md).
  expect(fuse).toBeGreaterThanOrEqual(13 - 1e-9)
  expect(fuse).toBeLessThan(13 + 8)

  // exe: weapons/mines.md, 0x4C267C: row 40's 2560 is 20 points.
  expect(line.target.damage).toEqual([20])
  expect(STOUT - line.target.health).toBe(20)
  // exe: weapons/mines.md, 0x4C2678: row 40's force 3900; weapons/fire/phantom-sweep.md,
  // 0x40A500: 117.3 from the 133.5 to the body's centre.
  expect(line.target.throws).toHaveLength(1)
  expectThrow(line.target.throws[0], line.target.from[0], 3900, 1024)

  // exe: weapons/fire/blast-range-and-rim.md, 0x48CC4F, 0x477C4A: as the refused one, 7.
  expect(line.inside.damage).toEqual([7])
  expect(line.outside.damage).toEqual([])
  expect(line.outside.throws).toEqual([])
})

test('36 ANTI-PERSONNEL refused: the same clicks, 25 points where a trodden tile is 20', async () => {
  const { armed, fuse, line } = await refused(AP_MINE)
  // exe: weapons/mines.md, 0x4C265C: row 39's arming 25, then the click (0x43699d).
  expect(armed).toBeCloseTo(25, 0)
  // exe: weapons/mines.md, 0x43759d: row 39's fuse, 0x4C2660 = 25, and `rand & 7`.
  // …and two updates past it (weapons/tripped-mine.md, 0x436A6E, 0x43614C).
  expect(fuse).toBeGreaterThanOrEqual(27 - 1e-9)
  expect(fuse).toBeLessThan(27 + 8)

  // exe: weapons/mines.md, 0x4C2654: row 39's 3200 is 25 points; the destructor table
  // sends 39 to 0x433D1F, which reads the row by kind.
  expect(line.target.damage).toEqual([25])
  expect(STOUT - line.target.health).toBe(25)
  // exe: weapons/mines.md, 0x4C2650: row 39's force 3900, as row 38's;
  // weapons/fire/phantom-sweep.md, 0x40A500: 117.3 from the 133.5 to the body's centre.
  expect(line.target.throws).toHaveLength(1)
  expectThrow(line.target.throws[0], line.target.from[0], 3900, 1024)

  // exe: weapons/fire/blast-range-and-rim.md, 0x48CC4F: 707, as 35; 0x477C4A: 9.20 here,
  // cut to 9.
  expect(line.inside.damage).toEqual([9])
  expect(line.outside.damage).toEqual([])
  expect(line.outside.throws).toEqual([])
})

test('36 ANTI-PERSONNEL trodden: its own flavour of tile, 20 points, and a softer throw', async () => {
  const { fuse, line } = await trodden(AP_MINE)
  // exe: weapons/mines.md, 0x46C0E3: the flavour bit sets off row 41; its arming 0
  // (0x4C26AC), its fuse 12 (0x4C26B0), and `rand & 7` on top.
  // …and two updates past it, the first one of all in the frame of the trip:
  // 13 to 21 frames after it (weapons/tripped-mine.md).
  expect(fuse).toBeGreaterThanOrEqual(13 - 1e-9)
  expect(fuse).toBeLessThan(13 + 8)

  // exe: weapons/mines.md, 0x4C26A4: row 41's 2560 is 20 points, as row 40's.
  expect(line.target.damage).toEqual([20])
  expect(STOUT - line.target.health).toBe(20)
  // exe: weapons/mines.md, 0x4C26A0: row 41's force is 2600, read by kind at 0x433D52,
  // so 78.2 from the 133.5 to the body's centre (weapons/fire/phantom-sweep.md,
  // 0x40A500): two-thirds of the plain tile's 117.3.
  expect(line.target.throws).toHaveLength(1)
  expectThrow(line.target.throws[0], line.target.from[0], 2600, 1024)
  expect(line.target.throws[0].up / 2).toBeLessThan(throwAt(3900, 1024, line.target.from[0].d) - 30)

  // exe: weapons/fire/blast-range-and-rim.md, 0x48CC4F, 0x477C4A: as 35, 7.
  expect(line.inside.damage).toEqual([7])
  expect(line.outside.damage).toEqual([])
  expect(line.outside.throws).toEqual([])
})

test('37 TNT: a burst on its 178th update at the soonest, 50 points over a 2048 field', async () => {
  const bench = await openBench()
  const { engine, pig } = bench
  inHand(bench, TNT)
  pressFire(bench)
  stepUntil(bench, () => engine.grenades.all().length > 0, 'the TNT is put down')
  const [charge] = engine.grenades.all()
  // exe: weapons/mines.md, 0x4C288C: arming 50 + fuse 125 (0x4C2890) + `rand & 7`,
  // off on update 178 at the soonest, the first in the step it is put down
  // (weapons/fire/grenade-state-machine.md, 0x436967, 0x436A68, 0x43614C).
  const frames = (charge.fuse + charge.age) / FRAME_SECONDS
  expect(frames).toBeGreaterThanOrEqual(177 - 1e-9)
  expect(frames).toBeLessThanOrEqual(184 + 1e-9)

  const core = { x: charge.x, y: charge.y, z: charge.z }
  const line = lineUp(bench, core, TNT_RIM)
  // The layer runs: out of its reach, the way the four seconds it hands back are for.
  standAt(bench, pig, pig.position.x - CLEAR_OF_TNT, pig.position.z)
  stepUntil(bench, () => heardOf(bench, 'blasted') > 0, 'the TNT goes off')
  // exe: weapons/mines.md, 0x4340c6 — TNT's destructor arm spawns effect 0x59, which
  // reads parameter row 15 (effects/parameters.md, the slot map at 0x489680), not the
  // grenade's 0x54 on row 0.
  expect(bench.heard.filter((event) => event.kind === 'blasted')).toMatchObject([{ effect: 0x59 }])
  const target = reportOn(bench, line.target)
  const inside = reportOn(bench, line.inside)
  const outside = reportOn(bench, line.outside)

  // exe: weapons/mines.md, 0x4C2884: row 53's 6400 is 50 points, whole inside 512 units
  // (weapons/fire/damage.md, 0x48CC33).
  expect(target.damage).toEqual([50])
  expect(STOUT - target.health).toBe(50)
  // exe: weapons/mines.md, 0x4C2880: force 5200 (weapons/fire/phantom-sweep.md's
  // table); 0x40A500: 1 - 3d/4R with R 2048 (`throwAt`), short of the whole 5200 / 30.
  // The dummy is stood in the charge, which stills it where it was born, its centre 77.8
  // over the ground (weapons/laid-charge-rest.md § The point, § It stops dead): 56.5
  // under the body's, 3.6 of the throw.
  expect(target.throws).toHaveLength(1)
  expectThrow(target.throws[0], target.from[0], 5200, 2048)
  expect(target.throws[0].up / 2).toBeLessThan(5200 / 30 - 3)

  // exe: weapons/fire/blast-range-and-rim.md, 0x48CC4F: 2048 + 195.96 - 512 is 1731, cut.
  // 2127 across and 56.5 up is 2127.7 from the burst. weapons/fire/damage.md,
  // 0x48CC5D..0x48CC6F: what 6400 loses there is 3 · 1615 · 6400 / (4 · 1731), cut to
  // 4478, and the 1922 left is 15 points (0x477C4A).
  expect(inside.damage).toEqual([15])
  // exe: weapons/fire/phantom-sweep.md, 0x40A500: 1 - 3d/4R from the burst, 38.3 here.
  expect(inside.throws).toHaveLength(1)
  expectThrow(inside.throws[0], inside.from[0], 5200, 2048)
  expect(outside.damage).toEqual([])
  expect(outside.throws).toEqual([])
})

test('38 SUPER TNT: goes off with TNT\'s own effect, 0x59', async () => {
  const bench = await openBench()
  const { engine, pig } = bench
  inHand(bench, SUPER_TNT)
  pressFire(bench)
  stepUntil(bench, () => engine.grenades.all().length > 0, 'the SUPER TNT is put down')
  // Everybody out of its reach: two hundred points at the core is not on trial here.
  for (const dummy of bench.dummies) standAt(bench, dummy, dummy.position.x, OFF_THE_LINE_Z)
  standAt(bench, pig, pig.position.x - CLEAR_OF_TNT, pig.position.z)
  stepUntil(bench, () => heardOf(bench, 'blasted') > 0, 'the SUPER TNT goes off')
  // exe: weapons/mines.md, 0x4340c6 — rows 53 and 52 share the destructor arm, and it
  // spawns effect 0x59, parameter row 15 (effects/parameters.md, the slot map at
  // 0x489680).
  expect(bench.heard.filter((event) => event.kind === 'blasted')).toMatchObject([{ effect: 0x59 }])
})
