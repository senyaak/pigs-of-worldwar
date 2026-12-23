// What a pig under a canopy comes down on, and what becomes of it —
// senyaak/pigs-of-worldwar#659.
//
// The read is `parachute/object-landing.md`: the gate 0x479AD0 (the body must
// be still, and the face touched must look up by 0.65 or more), the landing
// 0x4717D0, the loss 0x471A10 and 0x470C70, the throw off a pig 0x47762F..
// 0x4776AF, and which pickups are landed on (0x4775E7..0x477616). What the
// turn does with a jetpack's pilot after it is unit/keptTurn.spec.ts.
//
// Each case is one pig dropped in (lib/game/dropIn.ts) over records, pigs and
// crates on flat ground at 0; a side is met by moving the pig into it, which
// only the pad does in play.

import { test, expect } from '@playwright/test'

import { createAirDrops } from '../src/lib/game/airDrop'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { CanopyBodyKind, CanopyTouch, LANDS_ON, touchOf } from '../src/lib/game/canopyContact'
import type { CanopyBody } from '../src/lib/game/canopyContact'
import { Touchdown, descendPig, touchDown } from '../src/lib/game/canopyLanding'
import type { CanopyEnd, CanopyWorld } from '../src/lib/game/canopyLanding'
import { createDropIn } from '../src/lib/game/dropIn'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { MAX_SLOTS, amountOf, give } from '../src/lib/game/inventory'
import { ANIM } from '../src/lib/game/locomotion'
import { obstacleOf, topAt } from '../src/lib/game/obstacles'
import type { Obstacle } from '../src/lib/game/obstacles'
import { DropLift } from '../src/lib/game/parachute'
import type { DropState } from '../src/lib/game/parachute'
import type { Point } from '../src/lib/game/pose'
import { createScenery } from '../src/lib/game/scenery'
import type { Velocity } from '../src/lib/game/tumble'
import type { MapObject } from '../src/lib/formats/pog'
import { collected } from '../src/renderer/src/ui/battle/bar'
import type { UiCore } from '../src/renderer/src/ui/battle/core'
import { bodiesOf, canopyOver, standing } from './canopyFixture'
import type { Standing } from './canopyFixture'
import { terrain } from './fixture'

const AT = { x: 1000, z: 1000 }
/** Where the canopied pig's centre is in a wall 512 wide at `AT` when it is 5
 * into the wall's side: 256 and its own 80 over. */
const BESIDE = { x: AT.x - 256 - 80 + 5, z: AT.z }
const FLAT = terrain(() => 0)

/** The pig that drops, and as many others of the other side as are asked for. */
const fielded = (others: { x: number; z: number; y?: number }[] = []): { pig: Pig; pigs: Pig[] } => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['A1'] },
      ...(others.length > 0 ? [{ name: 'B', pigNames: others.map((_, index) => `B${index}`) }] : [])
    ],
    spawns: [{ ...AT, drop: DropLift.Pass }, ...others]
  })
  const pigs = game.players.flatMap((player) => player.pigs)
  for (const [index, at] of others.entries()) pigs[index + 1].position = { y: 0, ...at }
  return { pig: pigs[0], pigs }
}

interface Heard {
  events: BattleEvent[]
  thrown: { pig: Pig; velocity: Velocity; from: Point }[]
}

const hearing = (on: Standing, over: Partial<CanopyWorld> = {}) => {
  const heard: Heard = { events: [], thrown: [] }
  const world = canopyOver(FLAT, {
    bodies: bodiesOf(on),
    throwOff: (pig, velocity) => heard.thrown.push({ pig, velocity, from: { ...pig.position } }),
    ...over
  })
  return { heard, world, emit: (event: BattleEvent): void => void heard.events.push(event) }
}

/** Drop the pig in from the loader's pass until its canopy has ended. */
const drop = (pig: Pig, on: Standing, over: Partial<CanopyWorld> = {}): Heard => {
  const { heard, world, emit } = hearing(on, over)
  const dropIn = createDropIn([pig], world, emit)
  for (let frame = 0; frame < 25 * 60 && dropIn.running(); frame++) dropIn.update(FRAME_SECONDS, false)
  expect(dropIn.running(), 'the canopy never ended').toBe(false)
  return heard
}

/** The pad puts the pig, its feet `up` over the ground and its canopy open, at
 * `to` from beside it: one frame, and what it came to. */
const driftInto = (pig: Pig, to: { x: number; z: number }, up: number, on: Standing, over: Partial<CanopyWorld> = {}) => {
  const { heard, world, emit } = hearing(on, over)
  const fall: DropState = { y: -up, vy: 120, chute: true, landed: false }
  pig.position = { x: to.x, y: -up, z: to.z }
  const end: CanopyEnd | null = descendPig(fall, world, pig, FRAME_SECONDS)
  if (end !== null) touchDown(pig, end, true, world, emit)
  return { end, heard, vy: fall.vy }
}

const kinds = ({ events }: Heard): BattleEvent['kind'][] => events.map((event) => event.kind)

const LOOKS = [
  { what: 'a building', name: 'SHELTER' },
  { what: 'a prop', name: 'TREE1' },
  { what: 'a vehicle', name: 'TANK' }
]

for (const { what, name } of LOOKS) {
  test(`R1 the top of ${what} that stands still is a landing`, { tag: '@nodata' }, () => {
    const { pig } = fielded()
    const one = standing(7, AT, { across: 512, tall: 352 }, { name })
    const box = obstacleOf(one)
    if (box === null) throw new Error(`${name} has no box`)
    const heard = drop(pig, { objects: [one] })
    // exe: parachute/object-landing.md § Landed, 0x4717D0 — the canopy gone,
    // clip 10 once, and the landing's own noise; on the top, the lift having
    // nothing to clear (0x4718B1).
    expect(pig.position).toEqual({ ...AT, y: box.top })
    expect(heard.events).toContainEqual({ kind: 'dropCut', pig: pig.id })
    expect(heard.events).toContainEqual({ kind: 'clip', pig: pig.id, index: ANIM.LAND, once: true })
    expect(heard.events).toContainEqual(expect.objectContaining({ kind: 'dropLanded', pig: pig.id, wet: false }))
    expect(heard.thrown).toEqual([])
  })
}

test('R1 R2 the face is asked how far up it looks: 0.65 of it, a 45° ramp passing', { tag: '@nodata' }, () => {
  // exe: parachute/object-landing.md § The gate, the float at 0x4BD344.
  expect(LANDS_ON).toBe(0.65)
  /** BRID2_S's plank, 512 along its slope, 16 thick and 724 across it (exe:
   * 0x4AAED8..0x4AAF3E), its middle 256 up, turned `units` of 4096 about its z. */
  const plank = (units: number): Obstacle => ({
    id: 1,
    ...AT,
    top: -264,
    bottom: -248,
    halfX: 256,
    halfZ: 362,
    turn: 0,
    sloped: true,
    tilt: { pitch: -units, roll: 0 }
  })
  const ramp = (units: number): CanopyBody => ({ kind: CanopyBodyKind.Object, box: plank(units), moving: false, pickup: false })
  /** The pig down onto the middle of it, 4 into it. */
  const onto = (units: number): CanopyTouch | null =>
    touchOf(ramp(units), { ...AT, y: topAt(plank(units), AT.x, AT.z) + 4 })
  // The 45° pieces, 512 of 4096, look up by cos 45° = 0.707; one of 50.2° by
  // 0.64.
  expect(onto(512)).toBe(CanopyTouch.Landed)
  expect(onto(571)).toBe(CanopyTouch.Lost)
  // …and over its foot, a pig that comes down in front of the plank and drifts
  // up against its underside meets no face that looks up.
  expect(touchOf(ramp(512), { x: AT.x + 100, y: 0, z: AT.z })).toBe(CanopyTouch.Lost)
})

test('R2 WHEN it meets a side THEN the canopy is lost and it falls on as a thrown pig, at the speed it had', { tag: '@nodata' }, () => {
  const { pig } = fielded()
  const { end, heard } = driftInto(pig, BESIDE, 200, { objects: [standing(7, AT, { across: 512, tall: 352 })] })
  expect(end).toMatchObject({ touchdown: Touchdown.Lost })
  // exe: parachute/object-landing.md § Not landed — 0x471A10 takes the canopy
  // and plays a landing's dust, I_PICKUP at 40/150 and the footstep at 60
  // (0x471B35, 0x471B58, 0x471B65), which is `Pig::Land`'s set; never the
  // landing's clip. Then 0x470C70: FLYING, clip 38 (0x470CF5).
  expect(kinds(heard)).toEqual(['dropCut', 'landed', 'clip'])
  expect(heard.events).toContainEqual({ kind: 'clip', pig: pig.id, index: ANIM.EJECTED, once: false })
  // exe: weapons/jetpack-airborne-pig.md § 3 — neither routine writes a
  // velocity: it goes on down, no faster and no slower.
  if (end === null || end.touchdown !== Touchdown.Lost) throw new Error('not lost')
  expect(end.vy).toBeGreaterThan(0)
  expect(heard.thrown).toEqual([{ pig, velocity: { vx: 0, vy: end.vy, vz: 0 }, from: pig.position }])
})

test('R2 WHEN the body under it is moving THEN even its top is no landing', { tag: '@nodata' }, () => {
  // exe: parachute/object-landing.md § The gate, 0x479AD4..0x479B01 — one of
  // the moving class on the awake list: a hull in the air, a pig in the air.
  const hull = standing(7, AT, { across: 512, tall: 352 }, { name: 'TANK' })
  const one = fielded()
  const onHull = drop(one.pig, { objects: [hull], tossed: [hull.id] })
  expect(kinds(onHull)).not.toContain('dropLanded')
  expect(onHull.thrown).toHaveLength(1)
  expect(onHull.thrown[0].velocity).toMatchObject({ vx: 0, vz: 0 })

  const two = fielded([{ ...AT, y: -600 }])
  const onPig = drop(two.pig, { pigs: two.pigs, inTheAir: [two.pigs[1]] })
  expect(kinds(onPig)).not.toContain('dropLanded')
  expect(onPig.thrown).toHaveLength(1)
  expect(kinds(onPig)).not.toContain('damaged')
})

test('R3 WHEN it comes down on a pig THEN that one loses a point and it is thrown off, 64 at 45° any way at all', { tag: '@nodata' }, () => {
  for (const roll of [0, 0.25, 0.6]) {
    const { pig, pigs } = fielded([AT])
    const under = pigs[1]
    const health = under.health
    const heard = drop(pig, { pigs }, { random: () => roll })
    // exe: 0x4717D0 first, as on anything that is landed on…
    expect(heard.events).toContainEqual(expect.objectContaining({ kind: 'dropLanded', pig: pig.id, wet: false }))
    // exe: parachute/object-landing.md § Landed on a pig, 0x477695 —
    // `0x4A9100(64, 0x200, rand & 0xFFF, 0)`: 64 a frame, 0x200 of 4096 up, a
    // whole random turn.
    expect(heard.thrown).toHaveLength(1)
    const { velocity, from } = heard.thrown[0]
    const speed = fromExeSpeed(64)
    expect(Math.hypot(velocity.vx, velocity.vy, velocity.vz)).toBeCloseTo(speed, 6)
    expect(-velocity.vy).toBeCloseTo(speed * Math.SQRT1_2, 6)
    const turn = roll * 2 * Math.PI
    expect(velocity.vx).toBeCloseTo(speed * Math.SQRT1_2 * Math.sin(turn), 6)
    expect(velocity.vz).toBeCloseTo(speed * Math.SQRT1_2 * Math.cos(turn), 6)
    // …from off its head (its box 320 tall, 0x466F19).
    expect(from).toEqual({ ...AT, y: -320 })
    // exe: 0x4776AC — `TakeDamage(0x80, 0)`, one point of a blow's cause, which
    // is what credits the acting pig (0x467C17) and ends only the turn of the
    // pig under (0x467C56).
    expect(under.health).toBe(health - 1)
    expect(heard.events).toContainEqual(
      expect.objectContaining({ kind: 'damaged', pig: under.id, amount: 1, blow: true })
    )
  }
})

test('R3 a dead pig still lying throws it off all the same, and takes nothing', { tag: '@nodata' }, () => {
  const { pig, pigs } = fielded([AT])
  pigs[1].health = 0
  pigs[1].dead = true
  const heard = drop(pig, { pigs })
  // exe: 0x467AC9..0x467AE4 — TakeDamage returns for states 6, 7 and 8.
  expect(heard.thrown).toHaveLength(1)
  expect(kinds(heard)).not.toContain('damaged')
  expect(pigs[1].health).toBe(0)
})

test('R4 WHEN it comes down on a drum THEN it lands on it, and past its side the canopy holds', { tag: '@nodata' }, () => {
  for (const name of ['DRUM', 'DRUM2']) {
    const drum = standing(7, AT, { across: 256, tall: 384 }, { name })
    const { pig } = fielded()
    // exe: parachute/object-landing.md § A pickup, 0x477608..0x477611.
    const heard = drop(pig, { objects: [drum] })
    expect(pig.position).toEqual({ ...AT, y: -384 })
    expect(kinds(heard)).toContain('dropLanded')

    // exe: 0x4776B4 → 0x477898 — a pickup the gate refuses ends nothing.
    const beside = fielded()
    const side = driftInto(beside.pig, { x: AT.x - 128 - 80 + 5, z: AT.z }, 200, { objects: [drum] })
    expect(side.end).toBeNull()
    expect(side.heard.events).toEqual([])
  }
})

const CRATE1 = 67
const PROPOINT = 395
const GRENADES = { weapon: 1, amount: 3 }

/** A crate at `AT` on a map of its own, and the pig that drops over it. */
const crateUnder = (record: MapObject, slots: number) => {
  const { pig } = fielded()
  for (let skill = 100; pig.carrying.length < slots; skill++) give(pig.carrying, skill, 1)
  pig.carrying.length = slots
  const events: BattleEvent[] = []
  const scenery = createScenery([record], false, false, () => pig, () => {}, () => 0, () => 0, (event) => events.push(event), () => false)
  return { pig, events, scenery, on: { pickups: () => scenery.remaining() } }
}

const crate = (over: Partial<Pick<MapObject, 'name' | 'type' | 'contents'>> = {}): MapObject =>
  standing(7, AT, { across: 192, tall: 192 }, { name: 'CRATE1', type: CRATE1, contents: GRENADES, ...over })

const passing = (one: ReturnType<typeof crateUnder>, computer = false): Partial<CanopyWorld> => ({
  passed: (pig, id) => void one.scenery.metInPassing(pig, id, { descending: false, computer })
})

test('R4 WHEN it meets a weapon crate with a slot free THEN it takes it in passing and comes down on the ground', { tag: '@nodata' }, () => {
  for (const [name, type] of [['CRATE1', 67], ['CRATE4', 388]] as const) {
    const one = crateUnder(crate({ name, type }), MAX_SLOTS - 1)
    const held = one.pig.carrying.length
    const heard = drop(one.pig, one.on, passing(one))
    // exe: parachute/object-landing.md § A pickup, 0x4775EF..0x477606 — under
    // fifteen slots it is not landed on, and the canopy is left as it was; the
    // crate's own slot hands it over (objects/vehicle-touch.md, 0x4668AD).
    expect(one.pig.carrying).toHaveLength(held + 1)
    expect(one.scenery.remaining()).toEqual([])
    expect(one.events).toContainEqual(expect.objectContaining({ kind: 'collected', pig: one.pig.id }))
    expect(one.pig.position.y).toBeCloseTo(0)
    expect(kinds(heard).filter((kind) => kind === 'dropCut')).toHaveLength(1)
    expect(kinds(heard)).toContain('dropLanded')
  }
})

test('R4 WHEN its fifteen slots are full THEN it lands on the weapon crate, which stays', { tag: '@nodata' }, () => {
  const one = crateUnder(crate(), MAX_SLOTS)
  const heard = drop(one.pig, one.on, passing(one))
  // exe: 0x4775EF..0x477606 — `[pig+0x2E8]` 15 or more.
  expect(one.pig.position).toEqual({ ...AT, y: -192 })
  expect(kinds(heard)).toContain('dropLanded')
  expect(one.scenery.remaining()).toHaveLength(1)
  expect(one.events).toEqual([])
})

test('R4 a full kit at a weapon crate\'s SIDE takes nothing and loses nothing, a skill it holds included', { tag: '@nodata' }, () => {
  const one = crateUnder(crate(), MAX_SLOTS)
  // Skill 1's slot among the fifteen, so the crate would stack.
  one.pig.carrying[0] = { skill: one.scenery.remaining()[0].skill ?? 0, amount: 1 }
  const side = driftInto(one.pig, { x: AT.x - 96 - 80 + 5, z: AT.z }, 100, one.on, passing(one))
  // exe: 0x4776B4 → 0x477898 — the canopy as it was; and the crate's own slot
  // gives a full kit nothing, whatever it holds (0x466851..0x466880).
  expect(side.end).toBeNull()
  expect(side.heard.events).toEqual([])
  expect(one.events).toEqual([])
  expect(amountOf(one.pig.carrying, one.pig.carrying[0].skill)).toBe(1)
  expect(one.scenery.remaining()).toHaveLength(1)
})

test('R4 health and the medal are never landed on, full kit or not', { tag: '@nodata' }, () => {
  // exe: parachute/object-landing.md § A pickup — kinds 1 and 3 go to
  // 0x4776B4, whatever the kit.
  const health = crateUnder(crate({ name: 'CRATE2', type: 68, contents: { weapon: null, amount: 20 } }), MAX_SLOTS)
  const before = health.pig.health
  drop(health.pig, health.on, passing(health))
  expect(health.pig.position.y).toBeCloseTo(0)
  expect(health.pig.health).toBe(before + 20)

  const medal = (): MapObject => crate({ name: 'PROPOINT', type: PROPOINT })
  const ours = crateUnder(medal(), MAX_SLOTS)
  drop(ours.pig, ours.on, passing(ours))
  expect(ours.pig.position.y).toBeCloseTo(0)
  expect(ours.pig.medals).toBe(1)
  // exe: skills/full-kit-crate.md, 0x466865..0x466878 — the computer's full
  // pig alone leaves it.
  const theirs = crateUnder(medal(), MAX_SLOTS)
  drop(theirs.pig, theirs.on, passing(theirs, true))
  expect(theirs.pig.position.y).toBeCloseTo(0)
  expect(theirs.pig.medals).toBe(0)
  expect(theirs.scenery.remaining()).toHaveLength(1)
})

test('R4 a crate coming down itself is handed over with no look at the kit, and is gone', { tag: '@nodata' }, () => {
  const one = crateUnder(crate(), MAX_SLOTS)
  const lift = -500
  const passed: number[] = []
  const heard = drop(one.pig, { ...one.on, descending: () => lift }, {
    passed: (pig, id) => {
      passed.push(id)
      expect(one.scenery.metInPassing(pig, id, { descending: true, computer: false })).toBe(true)
    }
  })
  // exe: skills/full-kit-crate.md § Which touches reach the hand-over,
  // 0x466690: under its parachute the kit is not asked; and a moving body is
  // landed on by nobody (0x479AD4).
  expect(passed).toEqual([7])
  expect(one.scenery.remaining()).toEqual([])
  expect(one.pig.carrying).toHaveLength(MAX_SLOTS)
  expect(one.pig.position.y).toBeCloseTo(0)
  expect(kinds(heard)).toContain('dropLanded')
})

test('R4 a crate taken out of the air comes down no more', { tag: '@nodata' }, () => {
  const events: BattleEvent[] = []
  const drops = createAirDrops({ groundOf: () => 0, at: () => ({ ...AT, y: 0 }) }, (event) => events.push(event))
  drops.send(7, 0, 3072)
  expect(drops.falling()).toBe(1)
  // exe: skills/full-kit-crate.md § In the hand-over — the crate is gone after
  // every hand-over, so nothing lands.
  drops.taken(7)
  for (let frame = 0; frame < 25 * 60; frame++) drops.update(FRAME_SECONDS)
  expect(drops.falling()).toBe(0)
  expect(events.map((event) => event.kind)).not.toContain('crateLanded')
})

test('R4 the bar speaks of a crate only for the acting pig', { tag: '@nodata' }, () => {
  const acting = fielded().pig
  const lines: string[] = []
  const core = {
    hud: { say: (line: string) => lines.push(line) },
    state: { game: { currentPig: acting }, battleText: Array.from({ length: 200 }, (_, row) => `row ${row}`) }
  } as unknown as UiCore
  const full = { skill: 1, amount: 1, given: 0, result: 'full' as const }
  // exe: skills/full-kit-crate.md § In the hand-over, 0x46544D..0x46545F — the
  // messages are on when the collector is the acting pig.
  collected(core, { ...full, pig: acting.id + 1 })
  expect(lines).toEqual([])
  collected(core, { ...full, pig: acting.id })
  expect(lines).toEqual(['row 171'])
})

test('R4 the same crate with a slot free is in the kit', { tag: '@nodata' }, () => {
  const one = crateUnder(crate(), 2)
  drop(one.pig, { ...one.on, descending: () => -500 }, {
    passed: (pig, id) => void one.scenery.metInPassing(pig, id, { descending: true, computer: false })
  })
  expect(one.pig.carrying).toHaveLength(3)
})

test('UNCHANGED WHEN there is only ground THEN it lands on it', { tag: '@nodata' }, () => {
  const { pig } = fielded()
  const heard = drop(pig, { objects: [standing(7, { x: AT.x + 2000, z: AT.z }, { across: 512, tall: 352 })] })
  // exe: parachute/notes.md § Landing, 0x477186 → 0x4717D0.
  expect(pig.position.y).toBeCloseTo(0)
  expect(kinds(heard)).toContain('dropLanded')
  expect(heard.thrown).toEqual([])
})
