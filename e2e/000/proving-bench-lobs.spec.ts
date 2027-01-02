// PHASE 000 (continued) — THE LOB BENCH: each thrown and lobbed skill of the issue
// thrown on the proving ground through the real attack (e2e/bench.ts), what its burst
// does to a dummy against the numbers read from the exe.
//
// Four things every case asserts, and where each is read:
//
// - **The throw of the thing itself**: the row's speed at a full gauge
//   (weapons/fire/gauge.md, 0x493812: the charge tops out at 0xFFF), and when it goes
//   off (weapons/gas.md, 0x436A62: arming + fuse + `rand & 7` frames, or a contact
//   round, weapons/fire/bazooka.md, 0x437F2C, with nothing counting it down).
// - **Damage at the core**: row +0x0C over 128, whole inside 512 units of the burst
//   (weapons/fire/damage.md, 0x48CC33). The dummy stands where the thing goes off, so
//   the row's figure is what it pays.
// - **Reach**: a dummy just inside the sweep's edge and one just outside it.
// - **The throw of the dummy**: row +0x08 over a pig's mass of 30
//   (weapons/fire/phantom-sweep.md, 0x40A500), falling off from the burst itself as
//   1 − 3d/4R over the row's radius (weapons/fire/blast-push-projectile.md,
//   0x40A726..0x40A7D5), as a speed in exe units a frame: up a flat twice that
//   whatever the bearing, across that along the bearing from the burst
//   (weapons/fire/blast-push-projectile.md, 0x40A82A; `expectThrow`).
//
// A dummy stands with far more points than a grunt has, or a blast that kills it would
// hide the next one: what is on trial is what a blast takes off, not who survives it.
//
// Run with `npm run e2e:locked -- e2e/000/proving-bench-lobs.spec.ts`: it needs the
// installed game and no window.

import { expect, test } from '@playwright/test'

import { OFF_THE_LINE_Z, benchInstalled, inHand, openBench, standAt, standOff, stepUntil } from '../bench'
import type { Bench } from '../bench'
import { GAME_DIR } from '../launch'
import { AIM_LOB } from '../../src/lib/game/aim'
import { GAUGE_FULL, launchSpeed } from '../../src/lib/game/gauge'
import { FRAME_SECONDS, PLAIN_GRAVITY, fromExeSpeed } from '../../src/lib/game/ballistics'
import { originY } from '../../src/lib/game/body'
import { lobBody, pigTouching } from '../../src/lib/game/bodyTouch'
import type { Pig } from '../../src/lib/game/game'
import { lobOf } from '../../src/lib/game/grenade'
import type { Lobbed } from '../../src/lib/game/grenade'
import { framesFlown } from '../../src/lib/game/frameClock'
import { LOB_STEP } from '../../src/lib/game/lobs'
import { maxHealthFor } from '../../src/lib/game/health'
import { restingY } from '../../src/lib/game/locomotion'
import type { Point } from '../../src/lib/game/pose'

/** A skill, as a pig holds it. */
type Skill = NonNullable<Pig['holding']>

const GRENADE = 19
const CLUSTER_GRENADE = 20
const HIGH_EXPLOSIVE = 21
const ROLLER = 22
const POISON = 26
const SUPER_GRENADE = 27
const MORTAR = 28
const BAZOOKA = 29
const MEDICINE_BALL = 33

/** The gauge a burst is measured at: half of it puts every gauge weapon's burst on the
 * flat of the strip, where a full one carries it to the map's edge. What a burst does
 * does not read the charge it was thrown with. */
const HALF_GAUGE = 0.5
/** The gauge a skill is thrown at to be measured: half, except the ROLLER. Its
 * material is 4/4096 on both halves (lib/game/grenade.ts, row 22), so it rolls on
 * at its launch speed until the fuse, and at half a gauge and 25 steps a second
 * that is past the strip's far end, where no dummy can be stood. A quarter keeps
 * its burst on the strip. */
const QUARTER_GAUGE = 0.25
const gaugeFor = (skill: Skill): number => (skill === ROLLER ? QUARTER_GAUGE : HALF_GAUGE)
const FULL_GAUGE = 1
/** Where the mortar is pointed for its burst, 78° up: with no gauge the aim is the
 * whole of its range, and at the 45° it comes up at it lands off the map. */
const MORTAR_AIM = 888
/** 4096 to a turn, the engine's angle (weapons/cluster.md, 0x433A48). */
const TURN = 4096

/** The charge a scattered child is launched at, the row's own 0xFFF: its speed is
 * `row × charge >> 12` like any lob's (weapons/cluster.md, 0x432159..0x432173). */
const CHILD_CHARGE = 0xfff

/** The points a dummy stands with, far past anything thrown here. */
const STOUT = 1000

/** A blast's throw of a body whose centre is `d` from the burst, in exe units a frame:
 * the force falls off from the burst itself, with no core, over a pig's mass of 30.
 * exe: weapons/fire/phantom-sweep.md, 0x40A500; weapons/fire/blast-push-projectile.md,
 * 0x40A726..0x40A7D5: M = F − 3·F·d / 4R, R the row's +0x04. */
const throwAt = (force: number, radius: number, d: number): number =>
  (force / 30) * (1 - (3 * d) / (4 * radius))

/** The whole points a blast of `points` and `radius` takes off a pig whose centre is `d`
 * from the burst: whole inside 512, then down to a quarter at 512 and the divisor, the
 * row's radius + 195.96 − 512 cut to a whole number, and cut.
 * exe: weapons/fire/blast-range-and-rim.md, 0x466F19, 0x4056E2, 0x48CC4F, 0x477C4A. */
const pointsAt = (points: number, radius: number, d: number): number =>
  Math.floor(points * (1 - (0.75 * Math.max(0, Math.floor(d) - 512)) / Math.floor(radius + 195.96 - 512)))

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

/** One burst of a throw. */
interface Burst {
  at: Point
  effect: number
  /** The engine step it came on, counted from the throw: two on one step cannot be
   * stood on one at a time. */
  step: number
}

/** A throw with nobody in the way: where everything it let go went off. */
interface Flight {
  bursts: Burst[]
  /** A gas canister's clouds, in the order they were let go. */
  clouds: Point[]
  /** Where the last of it ended: the burst, or a canister's pop. */
  end: Point
  /** What the first burst threw out, the step it was born. */
  children: Lobbed[]
  /** Where the throw, coming down, passes the height of a pig's centre. */
  comeDown: Point
}

/** What a dummy went through. */
interface Struck {
  /** Each blow's points off it, in order. */
  damage: number[]
  /** Each heal's points. */
  healed: number[]
  /** Each throw: its climb and its run, in exe units a frame. */
  throws: Throw[]
  /** For each throw, how far the burst that threw it was from the body's centre. */
  from: FromBurst[]
  health: number
  poisoned: boolean
  /** Clips it was put in by something thrown: the sneeze, here. */
  clips: number[]
}

/** The rest of the second side off the strip. */
function clearTheStrip(bench: Bench, except: Pig[] = []): void {
  for (const dummy of bench.dummies) {
    if (!except.includes(dummy)) standAt(bench, dummy, dummy.position.x, OFF_THE_LINE_Z)
  }
}

/** The skill in hand and pointed: everything comes up where it comes up, the mortar
 * raised to where its burst lands on the map. */
function takeUp(bench: Bench, skill: Skill, raise: boolean): void {
  const { engine } = bench
  inHand(bench, skill)
  if (skill !== MORTAR || !raise) return
  engine.battle.setAim(1)
  stepUntil(bench, () => (engine.battle.aim() ?? 0) >= MORTAR_AIM, 'the mortar is raised')
  engine.battle.setAim(0)
}

/** The fire key held to this much of the gauge and let go, and on until the thing has
 * left the hand. A weapon with no gauge goes on the press. */
function throwIt(bench: Bench, gauge: number): void {
  const { engine, heard } = bench
  engine.battle.setFiring(true, true)
  stepUntil(
    bench,
    () => heard.some((event) => event.kind === 'fired'),
    'the throw leaves the hand',
    () => engine.battle.setFiring((engine.battle.charging() ?? 1) < gauge, false)
  )
  engine.battle.setFiring(false, false)
}

/** The frames from the throw's to a grenade's burst on a roll of 0: arming 3 and a
 * fuse of 150 + `rand & 7` go off on update 156, the first of them the throw's own.
 * exe: weapons/fire/grenade-state-machine.md, 0x436967, 0x436A68, 0x43614C. */
const SHORTEST_FUSE = 155

/** The throw a bench measures. 26 and 27 are measured by what their fuse comes to —
 * how many clouds it streams, and which half of the hop it ends on — so theirs is set
 * to a roll of 0: the battle's one stream is rolled by everything in it, the ambient
 * airship's gate every frame of it (#668). The rolled one is `launchOf`'s to check. */
function throwMeasured(bench: Bench, skill: Skill): void {
  throwIt(bench, gaugeFor(skill))
  if (skill !== POISON && skill !== SUPER_GRENADE) return
  const [shot] = bench.engine.grenades.all()
  shot.fuse = SHORTEST_FUSE * FRAME_SECONDS - shot.age
}

const blastsHeard = ({ heard }: Bench): Burst[] =>
  heard.flatMap((event) =>
    event.kind === 'blasted' ? [{ at: event.at, effect: event.effect, step: 0 }] : []
  )

const popped = ({ heard }: Bench): boolean => heard.some((event) => event.kind === 'gasPopped')

const allDown = ({ engine }: Bench): boolean => engine.grenades.live() === 0 && engine.tumbles.live() === 0

/** A throw at a full gauge, read the step it leaves: its speed and pitch less the
 * gravity of its own age, and how long it has to burn. */
async function launchOf(skill: Skill): Promise<{ speed: number; pitch: number; frames: number }> {
  const bench = await openBench()
  clearTheStrip(bench)
  takeUp(bench, skill, false)
  throwIt(bench, FULL_GAUGE)
  const [shot] = bench.engine.grenades.all()
  // A lob keeps its velocity through a frame and takes the frame's gravity at
  // its end (lib/game/lobFlight.ts, 0x410F12), so the launch is the velocity
  // with the ENDED frames' gravity taken back out, not `g · age`.
  const vy = shot.vy - PLAIN_GRAVITY * FRAME_SECONDS * framesFlown(shot.age)
  return {
    speed: Math.hypot(shot.vx, vy, shot.vz) / fromExeSpeed(1),
    pitch: Math.atan2(-vy, Math.hypot(shot.vx, shot.vz)),
    // The fuse is whole frames; the sum only drifts off one by the float.
    frames: Math.round((shot.fuse + shot.age) / FRAME_SECONDS)
  }
}

/** The throw with nobody near it: where it all goes off. */
async function flightOf(skill: Skill): Promise<Flight> {
  const bench = await openBench()
  const { engine, heard } = bench
  clearTheStrip(bench)
  takeUp(bench, skill, true)
  throwMeasured(bench, skill)
  const bursts: Burst[] = []
  let children: Lobbed[] = []
  let comeDown: Point | null = null
  let step = 0
  stepUntil(
    bench,
    () => allDown(bench),
    `skill ${skill} goes off and everything it let go comes down`,
    () => {
      step += 1
      const all = blastsHeard(bench)
      const [shot] = engine.grenades.all()
      if (comeDown === null && shot !== undefined && shot.vy > 0) {
        const centre = originY(restingY(engine.query, shot.x, shot.z), bench.pig.body)
        if (shot.y >= centre) comeDown = { x: shot.x, y: shot.y, z: shot.z }
      }
      if (bursts.length === 0 && (all.length > 0 || popped(bench))) {
        children = engine.grenades.all().map((one) => ({ ...one }))
      }
      for (const burst of all.slice(bursts.length)) bursts.push({ ...burst, step })
    }
  )
  const pops = heard.flatMap((event) => (event.kind === 'gasPopped' ? [event.at] : []))
  const ends = [...bursts.map(({ at }) => at), ...pops]
  if (comeDown === null) throw new Error(`skill ${skill} never came down past a pig's height`)
  return {
    bursts,
    clouds: heard.flatMap((event) => (event.kind === 'gasPuffed' ? [event.at] : [])),
    end: ends[ends.length - 1],
    children,
    comeDown
  }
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
function reportOn({ engine, heard }: Bench, dummy: Pig): Struck {
  return {
    from: throwsFrom(heard, dummy),
    damage: heard.flatMap((event) =>
      event.kind === 'damaged' && event.pig === dummy.id && event.blow === true ? [event.amount] : []
    ),
    healed: heard.flatMap((event) => (event.kind === 'healed' && event.pig === dummy.id ? [event.amount] : [])),
    throws: heard.flatMap((event) =>
      event.kind === 'flung' && event.pig === dummy.id
        ? [{ up: -event.vy / fromExeSpeed(1), across: Math.hypot(event.vx, event.vz) / fromExeSpeed(1) }]
        : []
    ),
    health: dummy.health,
    poisoned: engine.poison.poisoned(dummy),
    clips: heard.flatMap((event) => (event.kind === 'clip' && event.pig === dummy.id ? [event.index] : []))
  }
}

/** The bursts that come on one step, together: they are stood on at once. */
function byStep(bursts: Burst[]): Burst[][] {
  const groups: Burst[][] = []
  for (const burst of bursts) {
    const last = groups[groups.length - 1]
    if (last !== undefined && last[0].step === burst.step) last.push(burst)
    else groups.push([burst])
  }
  return groups
}

/** The dummy stood where the throw goes off. When it lets children go, the flight of the
 * blast before is called off and the dummy stood where the next one comes down, so each
 * burst is measured at its own core. A lob on a fuse comes off a pig
 * (exe: weapons/fire/lob-pig-touch.md, 0x4139B0), so for one the dummy is off the strip
 * until the step before the burst; a contact round is waited for on the spot.
 * `groups` are the bursts to stand on, in turn; two on one step are stood between. */
async function atTheCore(
  skill: Skill,
  flight: Flight,
  health: number = STOUT,
  groups: Burst[][] = byStep(flight.bursts)
): Promise<Struck> {
  const bench = await openBench()
  const { engine, dummies } = bench
  const [target] = dummies
  clearTheStrip(bench, [target])
  const standOn = (group: Burst[]): void => {
    const x = group.reduce((sum, { at }) => sum + at.x, 0) / group.length
    const z = group.reduce((sum, { at }) => sum + at.z, 0) / group.length
    standAt(bench, target, x, z)
  }
  const row = lobOf(skill)
  if (row === null) throw new Error(`skill ${skill} is no lob`)
  const wait = (): void => standAt(bench, target, target.position.x, OFF_THE_LINE_Z)
  if (groups.length === 0) standAt(bench, target, flight.end.x, flight.end.z)
  else if (row.contact) standOn(groups[0])
  else wait()
  target.health = health
  takeUp(bench, skill, true)
  throwMeasured(bench, skill)
  let next = 1
  let heardSoFar = 0
  let step = 0
  stepUntil(
    bench,
    () => allDown(bench),
    `skill ${skill} goes off on the dummy and it comes down`,
    () => {
      step += 1
      if (!row.contact) {
        const due = groups.find((group) => group[0].step === step + 1)
        if (due !== undefined) standOn(due)
      }
      const count = blastsHeard(bench).length
      if (count === heardSoFar) return
      heardSoFar = count
      if (next >= groups.length) return
      engine.tumbles.clear()
      if (row.contact) standOn(groups[next])
      else wait()
      next += 1
    }
  )
  return reportOn(bench, target)
}

/** One dummy at each of two spots off the first burst, across the ground. */
async function offTheBurst(
  skill: Skill,
  flight: Flight,
  spots: readonly [{ x: number; z: number }, { x: number; z: number }]
): Promise<[Struck, Struck]> {
  const bench = await openBench()
  const [one, other] = bench.dummies
  clearTheStrip(bench, [one, other])
  const { at } = flight.bursts[0]
  standAt(bench, one, at.x + spots[0].x, at.z + spots[0].z)
  standAt(bench, other, at.x + spots[1].x, at.z + spots[1].z)
  one.health = STOUT
  other.health = STOUT
  takeUp(bench, skill, true)
  throwMeasured(bench, skill)
  stepUntil(bench, () => blastsHeard(bench).length > 0, `skill ${skill} goes off`)
  return [reportOn(bench, one), reportOn(bench, other)]
}

/** One dummy a unit inside this rim, and one a unit outside it, at the first burst. */
async function atTheRim(
  skill: Skill,
  flight: Flight,
  rim: number,
  health: number = STOUT
): Promise<{ inside: Struck; outside: Struck }> {
  const bench = await openBench()
  const [inside, outside] = bench.dummies
  clearTheStrip(bench, [inside, outside])
  const gas = flight.clouds.length > 0
  const from = gas ? flight.clouds : [flight.bursts[0].at]
  const end = gas ? flight.end : flight.bursts[0].at
  standOff(bench, inside, from, end, 1, rim - 1)
  standOff(bench, outside, from, end, -1, rim + 2)
  inside.health = health
  outside.health = health
  takeUp(bench, skill, true)
  throwMeasured(bench, skill)
  stepUntil(
    bench,
    () => blastsHeard(bench).length > 0 || popped(bench),
    `skill ${skill} goes off`
  )
  return { inside: reportOn(bench, inside), outside: reportOn(bench, outside) }
}

test.beforeEach(() => {
  test.skip(!benchInstalled(), `no game install at ${GAME_DIR}`)
})

test('19 GRENADE: 300 a frame, a burst on its 156th update at the soonest, 30 points at the core', async () => {
  const { speed, frames } = await launchOf(GRENADE)
  // exe: weapons/gas.md, 0x4C2030: kind 24 runs at 300 a frame at a full charge.
  expect(speed).toBeCloseTo(launchSpeed(300, GAUGE_FULL), 6)
  // exe: 0x436A62: arming 3 + fuse 150 + `rand & 7` (`SHORTEST_FUSE`).
  expect(frames).toBeGreaterThanOrEqual(SHORTEST_FUSE)
  expect(frames).toBeLessThanOrEqual(SHORTEST_FUSE + 7)

  const flight = await flightOf(GRENADE)
  // exe: weapons/fire/phantom-sweep.md, 0x432E51: effect 0x54, and one burst.
  expect(flight.bursts.map(({ effect }) => effect)).toEqual([0x54])

  const core = await atTheCore(GRENADE, flight)
  // exe: weapons/fire/damage.md, 0x48CC33: 3840 is 30 points inside 512 units.
  expect(core.damage).toEqual([30])
  expect(STOUT - core.health).toBe(30)
  // exe: weapons/fire/phantom-sweep.md, 0x40A500: the throw runs from the burst,
  // 1 - 3d/4R with R the row's 1024 (`throwAt`), so about 82 from the 75-odd between
  // the grenade's centre, where it bursts (weapons/fire/blast-push-projectile.md
  // § Where the blast is centred), and the body's: short of the whole 2600 / 30.
  expect(core.throws).toHaveLength(1)
  expectThrow(core.throws[0], core.from[0], 2600, 1024)
  expect(core.throws[0].up / 2).toBeLessThan(2600 / 30)

  const { inside, outside } = await atTheRim(GRENADE, flight, 1104)
  // exe: weapons/fire/blast-range-and-rim.md, 0x48CC4F (`pointsAt`).
  expect(inside.damage).toEqual([pointsAt(30, 1024, inside.from[0].d)])
  expect(inside.damage[0]).toBeGreaterThan(0)
  // exe: weapons/fire/phantom-sweep.md, 0x40A500: the same falloff from the burst,
  // about 16.3 at this distance, where the whole force would be 86.7.
  expect(inside.throws).toHaveLength(1)
  expectThrow(inside.throws[0], inside.from[0], 2600, 1024)
  expect(inside.throws[0].up / 2).toBeLessThan(20)
  // exe: movement/box-sphere.md, 0x404200: the sweep's square, the row's radius and the
  // pig's 80 past it.
  expect(outside.damage).toEqual([])
  expect(outside.throws).toEqual([])
})

test('#677 19 GRENADE: a pig at the corner of the square is hurt and thrown, one as far off along an axis is not', async () => {
  const flight = await flightOf(GRENADE)
  // exe: movement/box-sphere.md § What the player sees, 0x404200: inside the square of
  // 1104 both ways, though 1343 off; along an axis 1343 is past it.
  const [corner, along] = await offTheBurst(GRENADE, flight, [
    { x: -950, z: -950 },
    { x: Math.hypot(950, 950), z: 0 }
  ])
  expect(corner.throws).toHaveLength(1)
  expect(corner.from[0].flat).toBeGreaterThan(1340)
  expect(corner.damage).toEqual([pointsAt(30, 1024, corner.from[0].d)])
  expect(corner.damage[0]).toBeGreaterThan(0)
  // exe: weapons/fire/blast-push-projectile.md, 0x40A726..0x40A7D5: 1 − 3d/4R is below
  // nothing past 4R/3, 1365, and this one is short of it.
  expectThrow(corner.throws[0], corner.from[0], 2600, 1024)
  expect(along.damage).toEqual([])
  expect(along.throws).toEqual([])
})

test('20 CLUSTER GRENADE: the grenade, then five bomblets of 15 points at 250 a frame', async () => {
  const { speed, frames } = await launchOf(CLUSTER_GRENADE)
  // exe: weapons/gas.md, 0x4C2030: kind 25 is kind 24's row.
  expect(speed).toBeCloseTo(launchSpeed(300, GAUGE_FULL), 6)
  expect(frames).toBeGreaterThanOrEqual(SHORTEST_FUSE)
  expect(frames).toBeLessThanOrEqual(SHORTEST_FUSE + 7)

  const flight = await flightOf(CLUSTER_GRENADE)
  // exe: weapons/cluster.md, 0x43290E: effect 0x46, then five that go off with 0x47
  // (0x433038).
  expect(flight.bursts.map(({ effect }) => effect)).toEqual([0x46, 0x47, 0x47, 0x47, 0x47, 0x47])
  // exe: weapons/cluster.md, 0x432C04: the five leave at the row's 250 at a full charge,
  // each on its own fuse (0x4C2030 + 33 × 40: arming 3, fuse 150, `rand & 7`).
  expect(flight.children).toHaveLength(5)
  for (const child of flight.children) {
    expect(Math.hypot(child.vx, child.vy, child.vz) / fromExeSpeed(1)).toBeCloseTo(launchSpeed(250, CHILD_CHARGE), 6)
    expect(child.fuse / FRAME_SECONDS).toBeGreaterThanOrEqual(SHORTEST_FUSE)
    expect(child.fuse / FRAME_SECONDS).toBeLessThanOrEqual(SHORTEST_FUSE + 7)
  }
  const pitches = flight.children.map((child) => Math.atan2(-child.vy, Math.hypot(child.vx, child.vz)))
  // exe: weapons/cluster.md, 0x432AAE: one dead vertical at 0x400; 0x4329C1: four at 0x3E8.
  expect(pitches[0]).toBeCloseTo((0x400 / TURN) * 2 * Math.PI, 6)
  for (const pitch of pitches.slice(1)) expect(pitch).toBeCloseTo((0x3e8 / TURN) * 2 * Math.PI, 6)
  // exe: weapons/cluster.md, 0x4329C1: the four a quarter turn apart. Measured between
  // themselves: the note has their first yaw two ways, and this strip runs along an axis.
  const ring = flight.children.slice(1).map((child) => Math.atan2(child.vx, child.vz))
  for (let i = 1; i < ring.length; i++) {
    const apart = Math.abs(Math.atan2(Math.sin(ring[i] - ring[i - 1]), Math.cos(ring[i] - ring[i - 1])))
    expect(apart).toBeCloseTo(Math.PI / 2, 6)
  }
  // exe: weapons/cluster.md, 0x432C04: heights stepped 40, the vertical last and highest,
  // measured from the lowest, born where the grenade was.
  const lowest = Math.max(...flight.children.map((child) => child.y))
  const heights = flight.children.map((child) => lowest - child.y).map(Math.round)
  expect(heights).toEqual([160, 0, 40, 80, 120])

  // Two of the five come down on one step a field apart, so no one spot is
  // at the core of both: each is stood on in a battle of its own, as 28's sub-shells are.
  const [grenade, ...bomblets] = flight.bursts
  for (const bomblet of bomblets) {
    const core = await atTheCore(CLUSTER_GRENADE, flight, STOUT, [[grenade], [bomblet]])
    // exe: weapons/cluster.md, 0x43290E: the grenade's 30; 0x433038: 15 for each of five,
    // "worst case on one body: 30 + 5×15".
    expect(core.damage[0]).toBe(30)
    // …and a neighbour coming down at its field's rim may add its own few.
    expect(core.damage.slice(1), 'the bomblet it stands on').toContain(15)
    // exe: weapons/fire/phantom-sweep.md, 0x40A500: 1 - 3d/4R from the burst. Force and
    // radius: weapons/cluster.md, 0x43290E 2600 over 1024; the bomblet's row
    // (0x4C2030 + 33 × 40) 1300 over 1024.
    expect(core.throws.length).toBeGreaterThanOrEqual(2)
    expectThrow(core.throws[0], core.from[0], 2600, 1024)
    core.throws.slice(1).forEach((thrown, i) => {
      expectThrow(thrown, core.from[i + 1], 1300, 1024)
    })
  }

  const { inside, outside } = await atTheRim(CLUSTER_GRENADE, flight, 1104)
  // exe: weapons/fire/blast-range-and-rim.md, 0x48CC4F: as 19.
  expect(inside.damage).toEqual([pointsAt(30, 1024, inside.from[0].d)])
  expect(outside.damage).toEqual([])
})

test('21 HIGH EXPLOSIVE: 300 a frame, 60 points at the core over a 1536 field', async () => {
  const { speed, frames } = await launchOf(HIGH_EXPLOSIVE)
  // exe: weapons/gas.md, 0x4C2030: kind 29 runs at 300 a frame.
  expect(speed).toBeCloseTo(launchSpeed(300, GAUGE_FULL), 6)
  // exe: 0x436A62: arming 3 + fuse 150 + `rand & 7` (`SHORTEST_FUSE`).
  expect(frames).toBeGreaterThanOrEqual(SHORTEST_FUSE)
  expect(frames).toBeLessThanOrEqual(SHORTEST_FUSE + 7)

  const flight = await flightOf(HIGH_EXPLOSIVE)
  expect(flight.bursts).toHaveLength(1)

  const core = await atTheCore(HIGH_EXPLOSIVE, flight)
  // exe: weapons/fire/damage.md, 0x48CC33: 7680 is 60 points inside 512 units.
  expect(core.damage).toEqual([60])
  expect(STOUT - core.health).toBe(60)
  // exe: weapons/fire/phantom-sweep.md, 0x40A500: 1 - 3d/4R with R 1536, so about 121.5
  // from the 130-odd to the body's centre.
  expect(core.throws).toHaveLength(1)
  expectThrow(core.throws[0], core.from[0], 3900, 1536)

  const { inside, outside } = await atTheRim(HIGH_EXPLOSIVE, flight, 1616)
  // exe: weapons/fire/blast-range-and-rim.md, 0x48CC4F: 1536 + 195.96 - 512 is 1219, cut;
  // 0x477C4A: 19.10 here, cut to 19.
  expect(inside.damage).toEqual([19])
  expect(outside.damage).toEqual([])
  expect(outside.throws).toEqual([])
})

test('22 ROLLER: 300 a frame, 40 points at the core over a 1024 field', async () => {
  const { speed, frames } = await launchOf(ROLLER)
  // exe: weapons/gas.md, 0x4C2030: kind 31 runs at 300 a frame.
  expect(speed).toBeCloseTo(launchSpeed(300, GAUGE_FULL), 6)
  // exe: 0x436A62: arming 3 + fuse 150 + `rand & 7` (`SHORTEST_FUSE`).
  expect(frames).toBeGreaterThanOrEqual(SHORTEST_FUSE)
  expect(frames).toBeLessThanOrEqual(SHORTEST_FUSE + 7)

  const flight = await flightOf(ROLLER)
  expect(flight.bursts).toHaveLength(1)

  const core = await atTheCore(ROLLER, flight)
  // exe: weapons/fire/damage.md, 0x48CC33: 5120 is 40 points inside 512 units.
  expect(core.damage).toEqual([40])
  expect(STOUT - core.health).toBe(40)
  // exe: weapons/fire/phantom-sweep.md, 0x40A500: 1 - 3d/4R with R 1024, so about 78
  // from the 130-odd to the body's centre.
  expect(core.throws).toHaveLength(1)
  expectThrow(core.throws[0], core.from[0], 2600, 1024)

  const { inside, outside } = await atTheRim(ROLLER, flight, 1104)
  // exe: weapons/fire/blast-range-and-rim.md, 0x48CC4F: 707, as 19; 0x477C4A: 14.71 here,
  // cut to 14.
  expect(inside.damage).toEqual([14])
  expect(outside.damage).toEqual([])
  expect(outside.throws).toEqual([])
})

test('26 POISON: 300 a frame, a stream of clouds, 15 flat once a throw and the bit, nobody thrown', async () => {
  const { speed, frames } = await launchOf(POISON)
  // exe: weapons/gas.md, 0x4C2030: kind 28 runs at 300 a frame.
  expect(speed).toBeCloseTo(launchSpeed(300, GAUGE_FULL), 6)
  // exe: 0x436A62: arming 3 + fuse 150 + `rand & 7` (`SHORTEST_FUSE`).
  expect(frames).toBeGreaterThanOrEqual(SHORTEST_FUSE)
  expect(frames).toBeLessThanOrEqual(SHORTEST_FUSE + 7)

  const flight = await flightOf(POISON)
  // exe: weapons/gas.md, 0x432D2C: "no 0x54 blast on the gas family".
  expect(flight.bursts).toEqual([])
  // exe: weapons/gas.md, 0x4365A2: a cloud every 5th frame from frame 15, and 0x432D2C one
  // last at the pop: 15 to 155 is 29, of the 156 updates it lives (`SHORTEST_FUSE`).
  expect(flight.clouds).toHaveLength(30)

  const core = await atTheCore(POISON, flight)
  // exe: weapons/gas.md, 0x477B25: 1920 is 15 points flat, once a throw however many
  // clouds wash over it; `[pig+0x3B1]`, cleared at 0x46965E.
  expect(core.damage).toEqual([15])
  expect(STOUT - core.health).toBe(15)
  expect(core.poisoned).toBe(true)
  // exe: weapons/gas.md, 0x477B25: clip 0x25, "Sneeze".
  expect(core.clips).toContain(37)
  // exe: weapons/gas.md, 0x4C2030: force 0, and the phantom's flags let it push nobody.
  expect(core.throws).toEqual([])

  const { inside, outside } = await atTheRim(POISON, flight, 592)
  // exe: weapons/gas.md, 0x477B25: flat, whatever the distance: the falloff is the gate.
  expect(inside.damage).toEqual([15])
  expect(inside.poisoned).toBe(true)
  // exe: movement/box-sphere.md, 0x404200: the sweep's edge, as in 19.
  expect(outside.damage).toEqual([])
  expect(outside.poisoned).toBe(false)
})

test('27 SUPER GRENADE: 300 a frame, 30 points at the core over a 1024 field', async () => {
  const { speed, frames } = await launchOf(SUPER_GRENADE)
  // exe: weapons/gas.md, 0x4C2030: kind 32 runs at 300 a frame.
  expect(speed).toBeCloseTo(launchSpeed(300, GAUGE_FULL), 6)
  // exe: 0x436A62: arming 3 + fuse 150 + `rand & 7` (`SHORTEST_FUSE`).
  expect(frames).toBeGreaterThanOrEqual(SHORTEST_FUSE)
  expect(frames).toBeLessThanOrEqual(SHORTEST_FUSE + 7)

  const flight = await flightOf(SUPER_GRENADE)
  expect(flight.bursts).toHaveLength(1)

  const core = await atTheCore(SUPER_GRENADE, flight)
  // exe: weapons/fire/damage.md, 0x48CC33: 3840 is 30 points inside 512 units. The ten
  // rounds of 6 PISTOL's row it lets go from its own place (0x432E7C,
  // lib/game/bulletFan.ts) take nothing: each is born in the body stood on it and is out
  // of it a frame later, 299 on, and such a round meets nothing
  // (weapons/fire/muzzle-in-box.md, 0x41688B; movement/sweep-point-mover.md, 0x403ED0).
  // And by the time the ten are first tested the exe's pig has been thrown some 161 up
  // and its box is over them: the blast pushes in the step of the burst (0x48A587), and
  // the next step moves every body (0x4167E8) before it sweeps any.
  expect(core.damage).toEqual([30])
  expect(STOUT - core.health).toBe(30)
  // exe: weapons/fire/phantom-sweep.md, 0x40A500: as 19, the row's 2600 over 1024, and
  // no round knocks it again.
  expect(core.throws).toHaveLength(1)
  expectThrow(core.throws[0], core.from[0], 2600, 1024)

  const { inside, outside } = await atTheRim(SUPER_GRENADE, flight, 1104)
  // exe: weapons/fire/blast-range-and-rim.md, 0x48CC4F: as 19.
  expect(inside.damage).toEqual([pointsAt(30, 1024, inside.from[0].d)])
  expect(outside.damage).toEqual([])
  expect(outside.throws).toEqual([])
})

test('28 MORTAR: no gauge, 45° at its floor, 50 points at the core, then three sub-shells of 20', async () => {
  const { speed, pitch, frames } = await launchOf(MORTAR)
  // `[play]`, docs/facts/weapons/mortar.md: the no-gauge lob flies at the row's own speed.
  // exe: weapons/cluster.md, 0x4C26C0: 500 a frame. That the charge becomes the full one is
  // the hole that note names: the press writes a 1 (0x493A98).
  expect(speed).toBeCloseTo(launchSpeed(500, GAUGE_FULL), 6)
  // exe: weapons/cluster.md, 0x46A86D: 0x200 is its floor.
  expect(pitch).toBeCloseTo((AIM_LOB / TURN) * 2 * Math.PI, 6)
  // exe: weapons/cluster.md, 0x43200C: arming 0 and a2 0 is state 2, nothing counts it.
  expect(frames).toBe(Number.POSITIVE_INFINITY)

  const flight = await flightOf(MORTAR)
  // exe: weapons/cluster.md, 0x4339A6: effect 0x58; 0x433249: its children's 0x4A.
  expect(flight.bursts.map(({ effect }) => effect)).toEqual([0x58, 0x4a, 0x4a, 0x4a])
  // exe: weapons/cluster.md, 0x4339A6: three at the row's 250 and aim 0x3B6, a third of a
  // turn apart off the shell's own yaw, heights stepped 40, the camera's third first.
  expect(flight.children).toHaveLength(3)
  for (const child of flight.children) {
    expect(Math.hypot(child.vx, child.vy, child.vz) / fromExeSpeed(1)).toBeCloseTo(launchSpeed(250, CHILD_CHARGE), 6)
    expect(Math.atan2(-child.vy, Math.hypot(child.vx, child.vz))).toBeCloseTo((0x3b6 / TURN) * 2 * Math.PI, 6)
  }
  const [third, first, second] = flight.children
  const apart = (0x555 / TURN) * 2 * Math.PI
  expect(second.heading - first.heading).toBeCloseTo(apart, 6)
  expect(third.heading - second.heading).toBeCloseTo(apart, 6)
  const heights = flight.children.map((child) => flight.bursts[0].at.y - child.y).map(Math.round)
  expect(heights).toEqual([80, 0, 40])

  // The three come down far apart at this aim, and two of them on one step, so each is
  // stood on in a battle of its own.
  const [shell, ...subShells] = flight.bursts
  for (const subShell of subShells) {
    const core = await atTheCore(MORTAR, flight, STOUT, [[shell], [subShell]])
    // exe: weapons/cluster.md, 0x4339A6: 6400 is 50 points; 0x433249: 2560 is 20.
    expect(core.damage).toEqual([50, 20])
    expect(STOUT - core.health).toBe(70)
    // exe: weapons/fire/phantom-sweep.md, 0x40A500: 1 - 3d/4R from the burst. Force and
    // radius: weapons/cluster.md, 0x4C26C0 3900 over 2048; 0x4C21E8 1300 over 1024.
    expect(core.throws).toHaveLength(2)
    expectThrow(core.throws[0], core.from[0], 3900, 2048)
    expectThrow(core.throws[1], core.from[1], 1300, 1024)
  }

  const { inside, outside } = await atTheRim(MORTAR, flight, 2128)
  // exe: weapons/fire/blast-range-and-rim.md, 0x48CC4F: 2048 + 195.96 - 512 is 1731, cut;
  // 0x477C4A: 14.91 here, cut to 14.
  expect(inside.damage).toEqual([14])
  expect(outside.damage).toEqual([])
  expect(outside.throws).toEqual([])
})

test('28 MORTAR and 29 BAZOOKA go off on a dummy in the way', async () => {
  for (const skill of [MORTAR, BAZOOKA]) {
    const flight = await flightOf(skill)
    const landed = flight.bursts[0].at

    const bench = await openBench()
    const [target] = bench.dummies
    clearTheStrip(bench, [target])
    // Where the round, coming down, is at the height of the body's centre.
    standAt(bench, target, flight.comeDown.x, flight.comeDown.z)
    target.health = STOUT
    // Where it stands until the round comes: the blast throws it in the same step.
    const standing: Pig = { ...target, position: { ...target.position } }
    takeUp(bench, skill, true)
    throwMeasured(bench, skill)
    // The round as the step that set it off found it: what its body is turned by.
    let flying: Lobbed | null = null
    stepUntil(bench, () => blastsHeard(bench).length > 0, `skill ${skill} goes off`, () => {
      // Only before it goes off: after, the list holds what it scattered.
      const [shot] = bench.engine.grenades.all()
      if (shot !== undefined && blastsHeard(bench).length === 0) flying = { ...shot }
    })
    const [burst] = blastsHeard(bench)
    const row = lobOf(skill)
    if (flying === null || row === null) throw new Error(`skill ${skill} never flew`)
    const last: Lobbed = flying
    // exe: weapons/cluster.md, 0x438462: state 2 goes to 6 on touching a body that is
    // not a projectile or an effect. The touch is the round's own kind's collider
    // against the pig's box (weapons/fire/collider-by-kind.md; lib/game/bodyTouch.ts),
    // and the remake tests a round at most every `LOB_STEP` along its flight: so it
    // goes off touching the dummy, and one step back it did not.
    const touches = (at: Point): boolean =>
      pigTouching(lobBody({ ...last, ...at }, row), [standing]) !== null
    expect(touches(burst.at), `skill ${skill}: it goes off touching the dummy`).toBe(true)
    const speed = Math.hypot(last.vx, last.vy, last.vz)
    const stepBack = {
      x: burst.at.x - (last.vx / speed) * LOB_STEP,
      y: burst.at.y - (last.vy / speed) * LOB_STEP,
      z: burst.at.z - (last.vz / speed) * LOB_STEP
    }
    expect(touches(stepBack), `skill ${skill}: the touch found within one LOB_STEP`).toBe(false)
    // …short of where it lands with nobody there.
    const comeFrom = bench.pig.position
    const along = (at: Point): number => Math.hypot(at.x - comeFrom.x, at.z - comeFrom.z)
    expect(along(burst.at)).toBeLessThan(along(landed))
  }
})

test('29 BAZOOKA: 500 a frame, no fuse, 40 points at the core over a 2048 field', async () => {
  const { speed, frames } = await launchOf(BAZOOKA)
  // exe: weapons/fire/bazooka.md, 0x4C2030 + 10 × 40: 500 a frame at a full charge.
  expect(speed).toBeCloseTo(launchSpeed(500, GAUGE_FULL), 6)
  // exe: weapons/fire/bazooka.md, 0x43200C: arming 0 and low byte 0 is state 2, and
  // 0x436150 counts nothing down.
  expect(frames).toBe(Number.POSITIVE_INFINITY)

  const flight = await flightOf(BAZOOKA)
  expect(flight.bursts).toHaveLength(1)

  const core = await atTheCore(BAZOOKA, flight)
  // exe: weapons/fire/bazooka.md, 0x4C2030 + 10 × 40: 5120 is 40 points;
  // weapons/fire/damage.md, 0x48CC33: whole inside 512 units.
  expect(core.damage).toEqual([40])
  expect(STOUT - core.health).toBe(40)
  // exe: weapons/fire/phantom-sweep.md, 0x40A500: 1 - 3d/4R with R 2048, so about 124
  // from the 130-odd to the body's centre.
  expect(core.throws).toHaveLength(1)
  expectThrow(core.throws[0], core.from[0], 3900, 2048)

  const { inside, outside } = await atTheRim(BAZOOKA, flight, 2128)
  // exe: weapons/fire/blast-range-and-rim.md, 0x48CC4F: 1731, as 28. The round goes off
  // 66 or 67 over the ground (weapons/fire/box-burst-height.md, its table at 45°), 2128
  // from the body's centre. weapons/fire/damage.md, 0x48CC5D..0x48CC6F: what 5120 loses
  // there is 3 · 1616 · 5120 / (4 · 1731), cut to 3584, and the 1536 left is 12 points.
  expect(inside.damage).toEqual([12])
  expect(outside.damage).toEqual([])
  expect(outside.throws).toEqual([])
})

test('33 MEDICINE BALL: 300 a frame, a burst on its 155th update at the soonest, 40 points put back and nobody thrown', async () => {
  const { speed, frames } = await launchOf(MEDICINE_BALL)
  // exe: weapons/medic.md, 0x4C25F8: 300 a frame at a full charge.
  expect(speed).toBeCloseTo(launchSpeed(300, GAUGE_FULL), 6)
  // exe: weapons/medic.md, 0x4C25F8: arming 2 + fuse 150 + `rand & 7`: a frame
  // less than a grenade.
  expect(frames).toBeGreaterThanOrEqual(154)
  expect(frames).toBeLessThanOrEqual(161)

  const flight = await flightOf(MEDICINE_BALL)
  // exe: weapons/medic.md, 0x4331D1: effect 0x60.
  expect(flight.bursts.map(({ effect }) => effect)).toEqual([0x60])

  // A grunt on its last point, with all of the forty missing.
  const core = await atTheCore(MEDICINE_BALL, flight, 1)
  // exe: weapons/medic.md, 0x4778C6: min(missing, falloff), forty at the centre.
  expect(core.healed).toEqual([40])
  expect(core.health).toBe(41)
  expect(core.damage).toEqual([])
  // exe: weapons/medic.md, 0x4C25F8: force 0; Init 0x489A00: no push.
  expect(core.throws).toEqual([])

  // Five points short: the clamp to what is missing.
  const bench = await openBench()
  const ceiling = maxHealthFor(bench.dummies[0].record)
  const nearlyWhole = await atTheCore(MEDICINE_BALL, flight, ceiling - 5)
  // exe: weapons/medic.md, 0x4778C6: min(missing, falloff).
  expect(nearlyWhole.healed).toEqual([5])
  expect(nearlyWhole.health).toBe(ceiling)

  // Twenty short, not on its last point: with the dummies on one point the same throw
  // went off 160 farther along than the flight's (measured), so the two were stood off
  // the wrong spot; twenty short, it goes off where the flight's did.
  const { inside, outside } = await atTheRim(MEDICINE_BALL, flight, 2128, ceiling - 20)
  // exe: weapons/fire/blast-range-and-rim.md, 0x48CC4F: 1731, as 28; weapons/medic.md,
  // 0x4778C6: the falloff, cut to whole points at 0x47790A. The ball bursts on its own
  // centre (weapons/fire/blast-push-projectile.md § Where the blast is centred,
  // 0x432862..0x4328A8), 68 over the body's here: 2128 off, 12.0, 12.
  expect(inside.healed).toEqual([12])
  expect(outside.healed).toEqual([])
})
