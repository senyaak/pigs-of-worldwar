// PHASE 002 (domain) — a blast's two SIGHT LINES: a body hidden from the burst
// twice over is neither hurt nor thrown. Pure.
//
// Read in `weapons/fire/blast-sight-rays.md` (the disasm repo): before the
// sweep 0x409EF0 queues a body's contact and pushes it, it casts a line to the
// body's centre from the burst and one from 128 above it (0x40A125..0x40A274);
// both cut, the body is passed over (0x40A272). What cuts a line is another
// body of the sweep's own list — the ground, a box — and never a pig, a pickup,
// a projectile's box or the props whose `[obj+0x29]` is 0. A gas skips the
// lines (`[ph+0x52]`, 0x40A12B). The worked case below is the note's own, run
// by its script `blast-sight-rays.py`: a burst 20 above flat ground at x = 0
// and a pig 1000 away. Heights in the note are the exe's, doubled against
// ours (`fromExeY`).

import { test, expect } from '@playwright/test'

import { HEAL_EFFECT_ID, LOB_EFFECT_ID, burst, mend } from '../src/lib/game/blast'
import type { BlastWorld } from '../src/lib/game/blast'
import { CLEAR_MODELS, SIGHT_LIFT, hidden, looks, sightWorld } from '../src/lib/game/blastSight'
import type { SightSphere, SightWorld } from '../src/lib/game/blastSight'
import { sightSphere, strike } from '../src/lib/game/blastSweep'
import type { Flying, Sweep } from '../src/lib/game/blastSweep'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { blastReach } from '../src/lib/game/grenade'
import { guidedBody } from '../src/lib/game/guided'
import { homingBody } from '../src/lib/game/homing'
import { packBody } from '../src/lib/game/jetpack'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Obstacle } from '../src/lib/game/obstacles'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { fromExeY } from '../src/lib/game/terrain'
import type { TerrainQuery } from '../src/lib/game/terrain'
import type { Velocity } from '../src/lib/game/tumble'
import type { BattleEvent } from '../src/lib/game/events'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain } from './fixture'

/** Where across the map every line here runs. */
const Z = 100
/** Flat ground at 0. */
const FLAT = terrain(() => 0)
/** A GRENADE's blast: row 24's radius 1024 and force 2600, effect 0x54
 * (`weapons/fire/phantom-sweep.md`, the force column). */
const GRENADE_RADIUS = 1024
const GRENADE_FORCE = 2600
/** The worked case's burst, 20 above the ground at x = 0. */
const BURST = { x: 0, y: -fromExeY(20), z: Z }
/** …and its pig 1000 away, its centre 160 up: the middle of its 320-tall box
 * standing on the ground (`movement/sweep.md`, 0x466F19). */
const PIG_CENTRE = { x: 1000, y: -fromExeY(160), z: Z }

const grenade = (at = BURST, effect = LOB_EFFECT_ID, radius = GRENADE_RADIUS): Sweep => ({
  at,
  effect,
  radius,
  force: GRENADE_FORCE
})

/** A wall across the line, `tall` of the exe's units over the ground, halfway. */
const wall = (tall: number, id = 1, x = 500): Obstacle => ({
  id,
  x,
  z: Z,
  top: -fromExeY(tall),
  bottom: 0,
  halfX: 16,
  halfZ: 256,
  turn: 0,
  sloped: false
})

const world = (boxes: Obstacle[], ground: TerrainQuery = FLAT, spheres: SightSphere[] = []): SightWorld => ({
  ground,
  boxes: () => boxes,
  spheres: () => spheres
})

/** A ridge across the map at x = 512, `high` of the exe's units, falling to the
 * flat a tile either side. */
const ridge = (high: number): TerrainQuery => terrain((x) => (x === 512 ? fromExeY(high) : 0))

/** A .POG record, with only the fields the collision world reads spelled out. */
const record = (over: Partial<MapObject>): MapObject => ({
  name: 'WALL',
  id: 1,
  type: 0,
  x: 500,
  // Its centre's elevation: a box 128 tall standing on the ground.
  y: 64,
  z: Z,
  yaw: -Math.PI / 2,
  pitch: 0,
  roll: 0,
  shape: 0,
  box: { x: 32, y: 128, z: 512 },
  flags: 0x13f,
  contents: null,
  fields: new Int16Array(31),
  ...over
})

test('R1 the worked case: hit in the open and over a fence, spared behind a wall or a tall ridge', { tag: '@nodata' }, () => {
  // exe: weapons/fire/blast-sight-rays.md § What the player sees, the worked
  // case run by blast-sight-rays.py — in the open the pig is hit.
  expect(hidden(grenade(), PIG_CENTRE, world([]))).toBe(false)
  // …behind a fence 96 tall it is hit: the fence cuts the line from the burst
  // but not the one from 128 above it (0x40A1E0 → 0x40A1FA).
  expect(hidden(grenade(), PIG_CENTRE, world([wall(96)]))).toBe(false)
  // …behind a wall 256 tall it is spared: both lines pass through it (0x40A272).
  expect(hidden(grenade(), PIG_CENTRE, world([wall(256)]))).toBe(true)
  // …behind a ridge 120 high halfway it is hit, the upper line passing over
  // the crest; behind one 200 high it is spared — the landscape's slot
  // 0x40C010 → 0x40B980, no tile flag read.
  expect(hidden(grenade(), PIG_CENTRE, world([], ridge(120)))).toBe(false)
  expect(hidden(grenade(), PIG_CENTRE, world([], ridge(200)))).toBe(true)
  // exe: 0x409F7E..0x409FA8 — the second line starts at the centre's y less
  // [0x4BC130], −128.0: 128 above the burst.
  expect(SIGHT_LIFT).toBe(128)
})

/** A pig standing at x = 1000, and what one grenade at the worked case's burst
 * did to it: the points it took and the throw it was given. */
function blasted(sight: SightWorld): { damage: number; thrown: Velocity | null } {
  const game = new Game({
    players: [{ name: 'Tommy', pigNames: ['Nobby'] }],
    spawns: [{ x: 1000, z: Z, y: 0, body: { footOffset: 80 } }]
  })
  const pig = game.currentPig
  const events: BattleEvent[] = []
  let thrown: Velocity | null = null
  const blastWorld: BlastWorld = {
    pigs: () => [pig],
    targets: [],
    present: () => true,
    training: false,
    fling: (_pig, velocity) => {
      thrown = velocity
    },
    sight
  }
  burst(
    BURST,
    { damage: 30 * DAMAGE_UNIT, reach: blastReach(GRENADE_RADIUS), force: GRENADE_FORCE },
    blastWorld,
    (event) => events.push(event)
  )
  const damage = events.reduce((sum, event) => (event.kind === 'damaged' ? sum + event.amount : sum), 0)
  return { damage, thrown }
}

test('R1 a pig hidden from both lines takes no damage and no push; one line clear, it is hurt and pushed as in the open', { tag: '@nodata' }, () => {
  const open = blasted(world([]))
  expect(open.damage).toBeGreaterThan(0)
  expect(open.thrown).not.toBeNull()
  // exe: weapons/fire/blast-sight-rays.md, 0x40A272 — both lines cut: the next
  // record, no contact (0x409C20 is not called) and no push.
  const behindWall = blasted(world([wall(256)]))
  expect(behindWall.damage).toBe(0)
  expect(behindWall.thrown).toBeNull()
  // exe: 0x40A1E0 → 0x40A27A — the line from the burst cut, the upper one
  // clear: the contact and the push as if nothing stood there.
  const behindFence = blasted(world([wall(96)]))
  expect(behindFence.damage).toBe(open.damage)
  expect(behindFence.thrown).toEqual(open.thrown)
})

test('R1 a flying jetpack, guided or homing missile hidden from both lines is neither pushed nor set off', { tag: '@nodata' }, () => {
  // exe: weapons/fire/phantom-sweep.md, 0x409EF0 — the sweep takes a flying
  // projectile like any body, so the same lines gate it (0x40A125..0x40A274).
  const still = { vx: 0, vy: 0, vz: 0, mx: 0, my: 0, mz: 0 }
  for (const body of [
    packBody(PIG_CENTRE, { x: 0, y: 0, z: 0 }),
    guidedBody({ ...PIG_CENTRE, ...still }),
    homingBody({ ...PIG_CENTRE, ...still })
  ]) {
    const flying = (): Flying => ({ ...PIG_CENTRE, vx: 0, vy: 0, vz: 0 })
    const hiddenOne = flying()
    expect(strike(grenade(), hiddenOne, body, world([wall(256)]))).toBe(false)
    expect(hiddenOne).toEqual(flying())
    const overFence = flying()
    expect(strike(grenade(), overFence, body, world([wall(96)]))).toBe(true)
    expect(overFence.vx).toBeGreaterThan(0)
  }
})

test('R1 what never cuts a line: the props whose [obj+0x29] is 0, a box out of the blast\'s reach, the target\'s own box', { tag: '@nodata' }, () => {
  // exe: weapons/fire/blast-sight-rays.md § [obj+0x29] — written 0 by the
  // breakable's constructor for WIN_SH, WIN_SV, WIND2H, WIND2V, PIST, SWILL1,
  // SWILL2 (0x48D251) and RADAR1 (0x48D25D), and by the vehicle's for AIRSHIP1
  // and PP1 (0x499AD4); a box whose owner carries 0 is passed over (0x40A188).
  expect([...CLEAR_MODELS].sort()).toEqual(
    ['AIRSHIP1', 'PIST', 'PP1', 'RADAR1', 'SWILL1', 'SWILL2', 'WIND2H', 'WIND2V', 'WIN_SH', 'WIN_SV'].sort()
  )
  // A wall 128 tall of the collision world cuts both lines…
  const solid = [record({})]
  expect(hidden(grenade(), PIG_CENTRE, sightWorld(FLAT, new ObstacleField(solid), solid, () => []))).toBe(true)
  // …and the same box as a windmill's sail cuts neither.
  for (const name of ['WIN_SH', 'WIN_SV', 'WIND2H', 'WIND2V', 'PIST', 'SWILL1', 'SWILL2', 'RADAR1']) {
    const clear = [record({ name })]
    expect(hidden(grenade(), PIG_CENTRE, sightWorld(FLAT, new ObstacleField(clear), clear, () => [])), name).toBe(false)
  }
  // exe: 0x406AD0 at 0x40A0DD — the list is the bodies the blast's sphere
  // touches; a wall beyond a sphere of 100 is not in it.
  expect(hidden(grenade(BURST, LOB_EFFECT_ID, 100), PIG_CENTRE, world([wall(256)]))).toBe(false)
  // exe: 0x40A16E, 0x40A203 — the target's own record is never asked: a box
  // round the target's centre cuts its lines…
  const round = { ...wall(512, 7, 1000), halfX: 64 }
  expect(hidden(grenade(), PIG_CENTRE, world([round]))).toBe(true)
  // …unless it is the target's own.
  expect(hidden(grenade(), PIG_CENTRE, world([round]), 7)).toBe(false)
  // …and a burst inside a box is not hidden by it (the box's point slot,
  // 0x403ED0 → 0x405F00: a line starting inside is not cut).
  const around = { ...wall(512, 8, 0), halfX: 64 }
  expect(hidden(grenade(), PIG_CENTRE, world([around]))).toBe(false)
})

test('R1 the ground cuts a line only when the blast\'s sphere reaches it', { tag: '@nodata' }, () => {
  // A burst 300 above the flat and a ridge 400 high halfway to the pig: both
  // lines run under its crest.
  const high = { x: 0, y: -fromExeY(300), z: Z }
  const ground = ridge(400)
  expect(hidden(grenade(high), PIG_CENTRE, world([], ground))).toBe(true)
  // exe: weapons/fire/blast-sight-rays.md § What is in the list — the
  // landscape enters only when the sphere touches the ground (0x4076D7..
  // 0x4076E6 → 0x40785D): a sphere of 200 at 300 up, 236 from the slope, does
  // not.
  expect(hidden(grenade(high, LOB_EFFECT_ID, 200), PIG_CENTRE, world([], ground))).toBe(false)
})

test('R1 a burst on the ground is hidden by it from a target over its own tile; the upper line decides', { tag: '@nodata' }, () => {
  // exe: weapons/fire/blast-sight-rays.md § What each shape answers — the
  // landscape's slot 0x40C010 → 0x40B980 counts a line from a start on or
  // under the surface to a point over the same 512 tile as cut
  // (movement/heightfield-segment.md, the two-sided triangle test 0x40AEF0).
  // An overhang 45 to 60 over the ground (ours, Y-down) cuts the upper line
  // only.
  const overhang = (x: number): Obstacle => ({ ...wall(200, 3, x), top: -60, bottom: -45, halfX: 20 })
  const target = { x: 400, y: -40, z: Z }
  // On the ground at x = 100, the target over the same tile: the lower line is
  // cut by the ground, the upper one by the overhang.
  expect(hidden(grenade({ x: 100, y: 0, z: Z }), target, world([overhang(250)]))).toBe(true)
  // …with nothing over it, the upper line decides: hit.
  expect(hidden(grenade({ x: 100, y: 0, z: Z }), target, world([]))).toBe(false)
  // From the tile before, the line from under the surface is not cut across
  // a tile's edge: hit, the overhang notwithstanding.
  expect(hidden(grenade({ x: -100, y: 0, z: Z }), target, world([overhang(250)]))).toBe(false)
})

test('R1 a burst on the ground is hidden by a ridge its lines meet after being seen above the ground', { tag: '@nodata' }, () => {
  // measured: movement/heightfield-segment.py C (the disasm repo) — a ridge
  // 200 high across x = 512 and a burst on the flat at x = −100: the line from
  // the burst is above the ground at the edge x = 0, under it at x = 512, and
  // the cell 0..512 cuts it (0x40B980: 0x40BD34, then 0x40BCA5..0x40BD28); the
  // line from 128 above is cut there too. Both cut: spared.
  expect(hidden(grenade({ x: -100, y: 0, z: Z }), PIG_CENTRE, world([], ridge(200)))).toBe(true)
  // From x = 100 the line from the burst is under the ground at the one edge
  // it crosses and never seen above it: not cut (0x40BED5), and the pig is hit.
  expect(hidden(grenade({ x: 100, y: 0, z: Z }), PIG_CENTRE, world([], ridge(200)))).toBe(false)
})

/** A grenade lying about, a ball of 64 (kind 24, the plain grenade; 0x4322AE),
 * its centre `high` of the exe's units over the ground at `x`, `off` across
 * the lines. */
const lying = (x: number, high: number, off = 0): SightSphere => {
  const ball = sightSphere(24, { x, y: -fromExeY(high), z: Z + off }, {})
  if (ball === null) throw new Error('kind 24 is a ball')
  return ball
}
/** The worked case's two lines at `x`, in the exe's heights: from the burst,
 * 20 up, and from 128 above it, both to the pig's centre 160 up at 1000. */
const lower = (x: number): number => 20 + ((160 - 20) * x) / 1000
const upper = (x: number): number => 148 + ((160 - 148) * x) / 1000

test('R1 a grenade lying across a line cuts it; across both, the pig is spared', { tag: '@nodata' }, () => {
  // exe: weapons/fire/blast-sight-rays.md § What each shape answers — a
  // sphere is asked through its slot 0x408FC0 whatever its owner's [+0x29]
  // (0x40A19C, 0x40A231 jump past it); movement/sphere-point.md § What the
  // player sees — close to the burst a grenade hides almost its own disc.
  const onLower = lying(100, lower(100), 30)
  const onUpper = lying(100, upper(100), 30)
  // One across the line from the burst: the upper line decides, and the pig is hit.
  expect(hidden(grenade(), PIG_CENTRE, world([], FLAT, [onLower]))).toBe(false)
  expect(hidden(grenade(), PIG_CENTRE, world([], FLAT, [onUpper]))).toBe(false)
  // One across each: both cut, spared (0x40A272).
  expect(hidden(grenade(), PIG_CENTRE, world([], FLAT, [onLower, onUpper]))).toBe(true)
  // …and the pig takes no damage and no push.
  const spared = blasted(world([], FLAT, [onLower, onUpper]))
  expect(spared.damage).toBe(0)
  expect(spared.thrown).toBeNull()
  // exe: 0x406AD0 at 0x40A0DD — only what the blast's sphere reaches is in
  // the list: a sphere of 30, 105 from these balls, does not reach them
  // (the sphere's slot +8 0x408D60: nearer than the two radii, strictly;
  // weapons/fire/blast-push-projectile.md § 5).
  expect(hidden(grenade(BURST, LOB_EFFECT_ID, 30), PIG_CENTRE, world([], FLAT, [onLower, onUpper]))).toBe(false)
})

test('R1 a line straight through a grenade\'s centre, more than its radius along, is not cut', { tag: '@nodata' }, () => {
  // exe: movement/sphere-point.md § The defect, number for number — near the
  // centre the ball is blind: the table root 0x417E90 leaves the offset W a
  // sliver along the line, and d comes out near ±u, 300 here (0x40921E,
  // 0x4094FD..0x409645). A true sphere would cut it.
  // An overhang across the upper line only, 140 to 175 up at x = 700.
  const overhang: Obstacle = { ...wall(0, 4, 700), top: -fromExeY(175), bottom: -fromExeY(140) }
  expect(hidden(grenade(), PIG_CENTRE, world([overhang]))).toBe(false)
  // A grenade whose centre lies on the lower line, 300 along: not cut, hit.
  expect(hidden(grenade(), PIG_CENTRE, world([overhang], FLAT, [lying(300, lower(300))]))).toBe(false)
  // …the same grenade 20 off the line: cut, spared.
  expect(hidden(grenade(), PIG_CENTRE, world([overhang], FLAT, [lying(300, lower(300), 20)]))).toBe(true)
})

test('R1 which balls can cut a line, and never the target\'s own', { tag: '@nodata' }, () => {
  // exe: weapons/fire/blast-sight-rays.md § [obj+0x29], the projectile rows —
  // the sphere kinds 23..32, 37 and 45 are balls of 64 (0x4322AE, 0x432278);
  // the droplet 21, the bomblet 33 and kind 22, which the exe never builds
  // (0x431F00), carry [body+0x44] & 2 and are in no sweep's list (0x406A44,
  // 0x40A182); a box's owner, a projectile, carries [+0x29] 0 (0x4321EA).
  for (const kind of [23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 37, 45]) {
    expect(sightSphere(kind, PIG_CENTRE, {}), `kind ${kind}`).toMatchObject({ radius: 64 })
  }
  for (const kind of [21, 22, 33, 46, 15, 38, 52]) expect(sightSphere(kind, PIG_CENTRE, {}), `kind ${kind}`).toBeNull()
  // exe: 0x40A16E, 0x40A203 — the target's own record is never asked: a ball
  // whose centre lies 20 off a target 200 from the burst cuts both its lines
  // (a line ending inside the ball, movement/sphere-point.md § What the
  // player sees)…
  const near = { x: 200, y: -fromExeY(100), z: Z }
  const round = lying(200, 100, 20)
  expect(hidden(grenade(), near, world([], FLAT, [round]))).toBe(true)
  // …unless it is the target's own.
  expect(hidden(grenade(), near, world([], FLAT, [round]), round.key)).toBe(false)
})

test('R2 a gas or healing cloud reaches a pig behind a blocker', { tag: '@nodata' }, () => {
  // exe: weapons/fire/phantom-sweep.md, 0x489AAA..0x489AB3 — ids 0x5D..0x60
  // get the phantom flags (0, 0, 1), and `[ph+0x52]` skips the lines
  // (0x40A12B).
  for (const effect of [0x5d, 0x5e, 0x5f, HEAL_EFFECT_ID]) {
    expect(looks(effect)).toBe(false)
    expect(hidden(grenade(BURST, effect), PIG_CENTRE, world([wall(256)])), `0x${effect.toString(16)}`).toBe(false)
  }
  expect(looks(LOB_EFFECT_ID)).toBe(true)
  // The medicine ball's burst heals a hurt pig behind the wall all the same.
  const game = new Game({
    players: [{ name: 'Tommy', pigNames: ['Nobby'] }],
    spawns: [{ x: 1000, z: Z, y: 0, body: { footOffset: 80 } }]
  })
  const pig: Pig = game.currentPig
  pig.health -= 20
  const healed: BattleEvent[] = []
  mend(
    BURST,
    { damage: 40 * DAMAGE_UNIT, reach: blastReach(GRENADE_RADIUS), effect: HEAL_EFFECT_ID },
    { pigs: () => [pig], targets: [], present: () => true, training: false, sight: world([wall(256)]) },
    (event) => {
      if (event.kind === 'healed') healed.push(event)
    }
  )
  expect(healed).toHaveLength(1)
})
